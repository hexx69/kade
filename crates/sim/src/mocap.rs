//! Load-time clip validation and allocation-free sampling of character-space mocap.
use crate::anim::{two_bone, AnimIn, PoseOut};
use crate::contract::{clip, CLIP_FRAME_WORDS, CLIP_HEADER_WORDS};
use crate::rig::{bone::*, fk, Dims, Xf, NB, PARENT};
use crate::util::*;

const MAX_CLIPS: usize = 512;
const MAX_FRAMES: usize = 3600;
const REST_HEIGHT: f32 = 1.75;

#[derive(Clone, Copy)]
pub struct Frame {
    pub offset: V3,
    pub rotations: [Q; NB],
}

impl Frame {
    const REST: Self = Self {
        offset: V3::ZERO,
        rotations: [Q::IDENTITY; NB],
    };

    fn mix(self, other: Self, blend: f32) -> Self {
        let mut frame = Self {
            offset: self.offset.lerp(other.offset, blend),
            ..Self::REST
        };
        for b in 0..NB {
            frame.rotations[b] = self.rotations[b].slerp(other.rotations[b], blend);
        }
        frame
    }

    pub fn local(&self, bone: usize) -> Q {
        self.rotations[PARENT[bone]].conjugate() * self.rotations[bone]
    }
}

pub struct Clip {
    frames: Vec<Frame>,
    pub seconds: f32,
    pub metres: f32,
    cycles: bool,
    strike: [f32; 2],
}

impl Clip {
    pub fn sample(&self, phase: f32, align_foot: bool) -> Frame {
        let mut phase = phase + if align_foot { self.strike[0] } else { 0.0 };
        phase = if self.cycles {
            phase.rem_euclid(1.0)
        } else {
            phase.clamp(0.0, 1.0)
        };
        let frame_count = self.frames.len();
        let frame = phase
            * (if self.cycles {
                frame_count
            } else {
                frame_count - 1
            }) as f32;
        let index = (frame as usize).min(frame_count - 1);
        let next = if self.cycles {
            (index + 1) % frame_count
        } else {
            (index + 1).min(frame_count - 1)
        };
        self.frames[index].mix(self.frames[next], frame.fract())
    }

    fn find_strikes(&mut self) {
        let dims = Dims::new(REST_HEIGHT, 1.0);
        let mut points = [Xf::ID; NB];
        let mut local = [Q::IDENTITY; NB];
        let mut best = [f32::INFINITY; 2];
        for (i, frame) in self.frames.iter().enumerate() {
            for b in 1..NB {
                local[b] = frame.local(b);
            }
            fk(
                &dims,
                frame.offset,
                frame.rotations[PELVIS],
                &local,
                &mut points,
            );
            for side in 0..2 {
                let foot = points[FOOT_L + side].p;
                // At strike the contact foot is low and in front of the moving pelvis.
                let score = foot.y + foot.z * 0.30;
                if score < best[side] {
                    best[side] = score;
                    self.strike[side] = i as f32 / self.frames.len() as f32;
                }
            }
        }
        let right = (self.strike[1] - self.strike[0]).rem_euclid(1.0);
        if !(0.25..=0.75).contains(&right) {
            self.strike[1] = (self.strike[0] + 0.5).fract();
        }
    }
}

pub struct ClipBank {
    clips: [Vec<Clip>; clip::COUNT],
}

impl ClipBank {
    pub fn empty() -> Self {
        Self {
            clips: std::array::from_fn(|_| Vec::new()),
        }
    }

    pub fn parse(words: &[u32]) -> Option<Self> {
        let [magic, count, ..] = words else {
            return None;
        };
        let count = *count as usize;
        if *magic != u32::from_le_bytes(*b"KAN1") || count == 0 || count > MAX_CLIPS {
            return None;
        }
        let data_start = 2 + count * CLIP_HEADER_WORDS;
        let headers = words.get(2..data_start)?;
        let mut bank = Self::empty();
        let mut ranges = Vec::with_capacity(count);
        for header in headers.chunks_exact(CLIP_HEADER_WORDS) {
            let [id, count, fps, loops, metres, offset, ..] = header else {
                return None;
            };
            let (id, count, offset) = (*id as usize, *count as usize, *offset as usize);
            let (fps, metres) = (f32::from_bits(*fps), f32::from_bits(*metres));
            if id >= clip::COUNT
                || !(1..=MAX_FRAMES).contains(&count)
                || !(1.0..=240.0).contains(&fps)
                || *loops > 1
                || !(0.0..=100.0).contains(&metres)
                || offset < data_start
            {
                return None;
            }
            let end = offset.checked_add(count * CLIP_FRAME_WORDS)?;
            let frames_data = words.get(offset..end)?;
            ranges.push((offset, end));
            let mut frames = Vec::with_capacity(count);
            for row in frames_data.chunks_exact(CLIP_FRAME_WORDS) {
                let [x, y, z, rotations @ ..] = row else {
                    return None;
                };
                let offset = V3::new(f32::from_bits(*x), f32::from_bits(*y), f32::from_bits(*z));
                if !offset.is_finite() || offset.abs().max_element() > 5.0 {
                    return None;
                }
                let mut frame = Frame {
                    offset,
                    ..Frame::REST
                };
                for (b, xyzw) in rotations.chunks_exact(4).enumerate() {
                    let q = Q::from_xyzw(
                        f32::from_bits(xyzw[0]),
                        f32::from_bits(xyzw[1]),
                        f32::from_bits(xyzw[2]),
                        f32::from_bits(xyzw[3]),
                    );
                    if !q.is_finite() || !(0.1..=4.0).contains(&q.length_squared()) {
                        return None;
                    }
                    frame.rotations[b] = q.normalize();
                }
                frames.push(frame);
            }
            let mut value = Clip {
                frames,
                seconds: (if *loops == 1 {
                    count
                } else {
                    count.saturating_sub(1).max(1)
                }) as f32
                    / fps,
                metres,
                cycles: *loops == 1,
                strike: [0.0, 0.5],
            };
            if matches!(id, clip::WALK | clip::RUN | clip::SPRINT | clip::FLEE) {
                value.find_strikes();
            }
            bank.clips[id].push(value);
        }
        ranges.sort_unstable();
        if ranges.windows(2).any(|pair| pair[0].1 > pair[1].0) {
            return None;
        }
        Some(bank)
    }

    pub fn get(&self, id: usize, variant: u32) -> Option<&Clip> {
        let list = self.clips.get(id)?;
        if list.is_empty() {
            None
        } else {
            list.get(variant as usize % list.len())
        }
    }

    fn gait(
        &self,
        speed: f32,
        variant: u32,
        alarm: f32,
    ) -> Option<((usize, &Clip), (usize, &Clip), f32)> {
        let choices = [
            (clip::IDLE, 0.0),
            (clip::WALK, 1.8),
            (clip::RUN, 3.6),
            (
                if alarm > 0.5 && self.get(clip::FLEE, variant).is_some() {
                    clip::FLEE
                } else {
                    clip::SPRINT
                },
                5.5,
            ),
        ];
        let mut lower = None;
        let mut upper = None;
        for (id, nominal) in choices {
            let Some(clip) = self.get(id, variant) else {
                continue;
            };
            if id == crate::contract::clip::IDLE && speed > 0.35 && lower.is_none() {
                lower = Some((id, clip, nominal));
                continue;
            }
            if nominal <= speed {
                lower = Some((id, clip, nominal));
            } else {
                upper = Some((id, clip, nominal));
                break;
            }
        }
        let lower = lower.or(upper)?;
        let upper = upper.unwrap_or(lower);
        if lower.0 == upper.0
            && ((lower.0 == clip::IDLE && speed > 0.35) || (lower.0 != clip::IDLE && speed < 0.08))
        {
            return None;
        }
        let blend = if upper.2 > lower.2 {
            smoothstep(lower.2, upper.2, speed)
        } else {
            0.0
        };
        Some(((lower.0, lower.1), (upper.0, upper.1), blend))
    }
}

pub struct MocapState {
    pub variant: u32,
    gait_phase: f32,
    clock: f32,
    prior_speed: f32,
    cue: Option<usize>,
    cue_time: f32,
    procedural_turn_time: f32,
    source: [usize; 2],
    last: Frame,
    previous: Frame,
    shift: V3,
    shift_vel: V3,
    twist: [V3; NB],
    twist_vel: [V3; NB],
    age: f32,
    valid: bool,
    feet: [Option<V3>; 2],
    stance: [bool; 2],
    pub footfalls: Option<[bool; 2]>,
    look_yaw: f32,
    look_pitch: f32,
}

impl MocapState {
    pub fn new(variant: u32) -> Self {
        Self {
            variant,
            gait_phase: (variant % 997) as f32 / 997.0,
            clock: (variant % 113) as f32 / 37.0,
            prior_speed: 0.0,
            cue: None,
            cue_time: 0.0,
            procedural_turn_time: 0.0,
            source: [usize::MAX; 2],
            last: Frame::REST,
            previous: Frame::REST,
            shift: V3::ZERO,
            shift_vel: V3::ZERO,
            twist: [V3::ZERO; NB],
            twist_vel: [V3::ZERO; NB],
            age: 0.0,
            valid: false,
            feet: [None; 2],
            stance: [false; 2],
            footfalls: None,
            look_yaw: 0.0,
            look_pitch: 0.0,
        }
    }

    fn inertialize(
        &mut self,
        source: [usize; 2],
        destination: Frame,
        dt: f32,
        fallback: Frame,
    ) -> Frame {
        if !self.valid || source != self.source {
            let was_valid = self.valid;
            let last = if was_valid { self.last } else { fallback };
            self.shift = last.offset - destination.offset;
            let inv_dt = dt.max(0.001).recip();
            self.shift_vel = if was_valid {
                ((self.last.offset - self.previous.offset) * inv_dt).clamp_length_max(3.0)
            } else {
                V3::ZERO
            };
            for b in 0..NB {
                self.twist[b] = quat_log(destination.rotations[b].conjugate() * last.rotations[b]);
                self.twist_vel[b] = if was_valid {
                    quat_log(self.previous.rotations[b].conjugate() * self.last.rotations[b])
                        * inv_dt
                } else {
                    V3::ZERO
                };
            }
            self.age = 0.0;
            self.source = source;
            self.valid = true;
        }
        let mut result = destination;
        self.age += dt;
        let t = self.age;
        let decay = (-24.0 * t).exp();
        result.offset += (self.shift + (self.shift_vel + self.shift * 24.0) * t) * decay;
        for b in 0..NB {
            let twist = (self.twist[b]
                + (self.twist_vel[b].clamp_length_max(16.0) + self.twist[b] * 24.0) * t)
                * decay;
            result.rotations[b] *= Q::from_scaled_axis(twist);
        }
        self.previous = self.last;
        self.last = result;
        result
    }
}

pub fn pose(
    bank: &ClipBank,
    st: &mut MocapState,
    dims: &Dims,
    inp: &AnimIn,
    dt: f32,
    activity: Option<usize>,
    out: &mut PoseOut,
) {
    st.clock += dt;
    st.footfalls = None;
    let old_speed = st.prior_speed;
    st.prior_speed = inp.speed;
    if inp.air > 0.0 || inp.crouch > 0.0 {
        st.feet = [None; 2];
        st.valid = false;
        st.cue = None;
        return;
    }
    if activity.is_some_and(|id| bank.get(id, st.variant).is_none()) {
        st.feet = [None; 2];
        st.valid = false;
        return;
    }
    let desired_cue = if activity.is_some() {
        None
    } else if old_speed < 0.12 && inp.speed >= 0.12 {
        Some(clip::START)
    } else if old_speed > 0.12 && inp.speed <= 0.12 {
        Some(clip::STOP)
    } else if inp.speed < 0.12 && inp.yaw_rate.abs() > 1.1 {
        Some(if inp.yaw_rate > 0.0 {
            clip::TURN_LEFT
        } else {
            clip::TURN_RIGHT
        })
    } else {
        None
    };
    let missing_turn = desired_cue.is_some_and(|id| {
        matches!(id, clip::TURN_LEFT | clip::TURN_RIGHT) && bank.get(id, st.variant).is_none()
    });
    st.procedural_turn_time = if missing_turn {
        0.60
    } else {
        (st.procedural_turn_time - dt).max(0.0)
    };
    if st.procedural_turn_time > 0.0 && inp.speed < 0.4 && activity.is_none() {
        // An idle clip must not make the character swivel on planted feet.
        st.feet = [None; 2];
        st.stance = [false; 2];
        st.valid = false;
        st.cue = None;
        return;
    }
    if st.cue.is_none() && desired_cue.is_some_and(|id| bank.get(id, st.variant).is_some()) {
        st.cue = desired_cue;
        st.cue_time = 0.0;
    }

    let (mut motion, source, right_strike) = if let Some((id, clip)) =
        activity.and_then(|id| bank.get(id, st.variant).map(|c| (id, c)))
    {
        let phase = st.clock / clip.seconds;
        (clip.sample(phase, false), [id, id], None)
    } else if let Some((id, clip)) = st
        .cue
        .and_then(|id| bank.get(id, st.variant).map(|c| (id, c)))
    {
        st.cue_time += dt;
        let phase = (st.cue_time / clip.seconds).min(1.0);
        if phase >= 1.0 {
            st.cue = None;
        }
        (clip.sample(phase, false), [id, id], None)
    } else if let Some(((lo_id, lo), (hi_id, hi), mix)) =
        bank.gait(inp.speed, st.variant, inp.alarm)
    {
        let speed = inp.speed;
        let gait_rate = |c: &Clip| {
            if c.metres > 0.1 {
                speed / c.metres
            } else {
                c.seconds.recip()
            }
        };
        if speed > 0.08 {
            let variation = 0.96 + (st.variant % 9) as f32 * 0.01;
            st.gait_phase = (st.gait_phase
                + dt * lerp(gait_rate(lo), gait_rate(hi), mix).clamp(0.4, 2.4) * variation)
                .fract();
        }
        let phase = |id: usize, c: &Clip| {
            if id == clip::IDLE {
                st.clock / c.seconds
            } else {
                st.gait_phase
            }
        };
        let mixed = lo
            .sample(phase(lo_id, lo), lo_id != clip::IDLE)
            .mix(hi.sample(phase(hi_id, hi), hi_id != clip::IDLE), mix);
        let strike = |c: &Clip| (c.strike[1] - c.strike[0]).rem_euclid(1.0);
        (
            mixed,
            [lo_id, hi_id],
            if speed > 0.35 {
                Some(lerp(strike(lo), strike(hi), mix))
            } else {
                None
            },
        )
    } else {
        st.feet = [None; 2];
        st.valid = false;
        return;
    };

    let yaw = qy(inp.yaw);
    let scale = dims.h / REST_HEIGHT;
    let stance_root = inp.pos + V3::Y * dims.stand_pelvis_y();
    let mut fallback = Frame {
        offset: yaw.conjugate() * (out.root_pos - stance_root) / scale,
        ..Frame::REST
    };
    fallback.rotations[PELVIS] = yaw.conjugate() * out.root_rot;
    for b in 1..NB {
        fallback.rotations[b] = fallback.rotations[PARENT[b]] * out.local[b];
    }
    motion = st.inertialize(source, motion, dt, fallback);
    out.root_pos = stance_root + yaw * (motion.offset * scale);
    out.root_rot = yaw * motion.rotations[PELVIS];
    for b in 1..NB {
        out.local[b] = motion.local(b);
    }
    if let Some(right_strike) = right_strike {
        lock_feet(st, dims, inp, out, [0.0, right_strike]);
    } else {
        st.feet = [None; 2];
        st.stance = [false; 2];
    }

    let (mut az, mut el) = (0.0, 0.0);
    if let Some(target) = inp.look_at {
        let to = target - out.root_pos - V3::Y * (dims.off[HEAD].y + dims.cen[HEAD].y * 0.5);
        az = (wrap_pi(yaw_of_dir(to) - inp.yaw) * 0.65).clamp(-0.75, 0.75);
        el = (-to.y.atan2(flat(to).length()) * 0.55).clamp(-0.38, 0.38);
    }
    st.look_yaw = damp(st.look_yaw, az, 7.0, dt);
    st.look_pitch = damp(st.look_pitch, el, 7.0, dt);
    out.local[HEAD] *= qy(st.look_yaw) * qx(st.look_pitch);
}

fn lock_feet(st: &mut MocapState, d: &Dims, inp: &AnimIn, pose: &mut PoseOut, phase: [f32; 2]) {
    let mut parts = [Xf::ID; NB];
    fk(d, pose.root_pos, pose.root_rot, &pose.local, &mut parts);
    let duty = lerp(0.56, 0.34, smoothstep(2.5, 5.0, inp.speed));
    let mut footfalls = [false; 2];
    for side in 0..2 {
        let (upper, lower, foot) = (ULEG_L + side, LLEG_L + side, FOOT_L + side);
        let hip = pose.root_pos + pose.root_rot * d.off[upper];
        let raw = parts[foot].p - parts[foot].q * d.cen[foot];
        let u = (st.gait_phase - phase[side]).rem_euclid(1.0);
        let floor = inp.pos.y + d.foot_h;
        let planted = u < duty;
        footfalls[side] = planted && !st.stance[side];
        st.stance[side] = planted;
        let mut target = V3::new(raw.x, raw.y.max(floor), raw.z);
        if planted {
            let anchor = st.feet[side].get_or_insert(V3::new(raw.x, floor, raw.z));
            if flat(*anchor - hip).length_squared() > (0.82 * d.leg_len).powi(2) {
                // An abrupt reversal can invalidate a contact outside the leg's reach.
                st.feet[side] = None;
            } else {
                let strength = smoothstep(0.0, 0.06, u) * (1.0 - smoothstep(duty - 0.10, duty, u));
                target = target.lerp(*anchor, strength);
            }
        } else {
            st.feet[side] = None;
        }
        if (target - raw).length_squared() < 1e-8 {
            continue;
        }
        let forward = fwd_of_yaw(inp.yaw);
        let (thigh, shin) = two_bone(hip, target, d.ul, d.ll, forward);
        let upper_q = Q::from_rotation_arc(parts[upper].q * -V3::Y, thigh) * parts[upper].q;
        let lower_q = Q::from_rotation_arc(parts[lower].q * -V3::Y, shin) * parts[lower].q;
        pose.local[upper] = pose.root_rot.conjugate() * upper_q;
        pose.local[lower] = upper_q.conjugate() * lower_q;
        pose.local[foot] = lower_q.conjugate() * parts[foot].q;
        pose.ankle[side] = hip + thigh * d.ul + shin * d.ll;
    }
    st.footfalls = Some(footfalls);
}

pub fn gesture(
    bank: &ClipBank,
    state: &MocapState,
    id: usize,
    time: f32,
    weight: f32,
    dims: &Dims,
    pose: &mut PoseOut,
) {
    let mut local = pose.local;
    if let Some(clip) = bank.get(id, state.variant) {
        let frame = clip.sample((time + state.clock * 0.2) / clip.seconds, false);
        for b in TORSO..=HAND_R {
            local[b] = frame.local(b);
        }
    } else {
        let mut fallback = PoseOut::new();
        fallback.local = local;
        crate::actors::fallback_activity(id, dims, time + state.clock * 0.2, &mut fallback);
        local = fallback.local;
    }
    for b in TORSO..=HAND_R {
        // Preserve the underlying activity's gaze and lower body.
        let weight = if b == HEAD { weight * 0.5 } else { weight };
        pose.local[b] = pose.local[b].slerp(local[b], weight);
    }
}
