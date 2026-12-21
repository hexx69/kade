//! Procedural locomotion. World-space contacts hold stance feet against acceleration and turns.
//! Two-bone IK solves the legs while the pelvis follows the reach of the supporting leg.
use crate::rig::*;
use crate::util::*;

#[derive(Clone)]
pub struct AnimState {
    pub phase: f32,
    pub speed: f32,
    pub crouch: f32,
    pub air: f32,
    pub look_yaw: f32,
    pub look_pitch: f32,
    pub hip_y: f32,
    pub lean: f32,
    pub idle_t: f32,
    /// Stance entered this tick for foot 0 (left) / 1 (right).
    pub planted: [bool; 2],
    prev_u: [f32; 2],
    contact: [V3; 2],
    last_target: [V3; 2],
    contact_yaw: [f32; 2],
    was_stance: [bool; 2],
    last_pos: V3,
    initialized: bool,
    cadence: f32,
    was_moving: bool,
    was_turning: bool,
    pub arm_wave: f32,
}

impl AnimState {
    pub fn new(phase: f32) -> Self {
        AnimState {
            phase,
            speed: 0.0,
            crouch: 0.0,
            air: 0.0,
            look_yaw: 0.0,
            look_pitch: 0.0,
            hip_y: -1.0,
            lean: 0.0,
            idle_t: phase * 10.0,
            planted: [false; 2],
            prev_u: [0.0; 2],
            contact: [V3::ZERO; 2],
            last_target: [V3::ZERO; 2],
            contact_yaw: [0.0; 2],
            was_stance: [false; 2],
            last_pos: V3::ZERO,
            initialized: false,
            cadence: 0.94 + phase * 0.12,
            was_moving: false,
            was_turning: false,
            arm_wave: 0.0,
        }
    }
}

pub struct AnimIn {
    /// Feet position (ground below the pelvis).
    pub pos: V3,
    pub yaw: f32,
    pub speed: f32,
    pub crouch: f32,
    pub air: f32,
    /// World point to look at, if any.
    pub look_at: Option<V3>,
    pub yaw_rate: f32,
    /// Raised arms (surprise / panic) 0..1.
    pub alarm: f32,
}

pub struct PoseOut {
    pub root_pos: V3,
    pub root_rot: Q,
    pub local: [Q; NB],
    /// World position of the ankle pivots.
    pub ankle: [V3; 2],
}

impl PoseOut {
    pub fn new() -> Self {
        PoseOut { root_pos: V3::ZERO, root_rot: Q::IDENTITY, local: [Q::IDENTITY; NB], ankle: [V3::ZERO; 2] }
    }
}

/// Rotation whose local -Y points along `down` and whose local -Z points as close to `fwd` as the bone allows.
pub fn bone_rot(down: V3, fwd: V3) -> Q {
    let y = -down.normalize_or_zero();
    let y = if y.length_squared() < 0.5 { V3::Y } else { y };
    let mut z = -(fwd - y * fwd.dot(y));
    if z.length_squared() < 1e-6 {
        z = V3::Z - y * V3::Z.dot(y);
    }
    let z = z.normalize_or_zero();
    let x = y.cross(z);
    basis_quat(x, y, z)
}

/// Two bone IK. Returns the unit directions (hip->knee, knee->ankle). The knee is pushed towards `fwd`.
pub fn two_bone(hip: V3, target: V3, a: f32, b: f32, fwd: V3) -> (V3, V3) {
    let to = target - hip;
    let len = to.length();
    let u = if len > 1e-5 { to / len } else { -V3::Y };
    let d = len.clamp((a - b).abs() + 0.02, (a + b) * 0.9995);
    let cos_a = ((a * a + d * d - b * b) / (2.0 * a * d)).clamp(-1.0, 1.0);
    let sin_a = (1.0 - cos_a * cos_a).max(0.0).sqrt();
    let mut pole = fwd - u * fwd.dot(u);
    if pole.length_squared() < 1e-6 {
        pole = V3::new(0.0, 0.0, -1.0) - u * u.z * -1.0;
    }
    let pole = pole.normalize_or_zero();
    let knee = hip + u * (a * cos_a) + pole * (a * sin_a);
    let ankle = hip + u * d;
    ((knee - hip).normalize_or_zero(), (ankle - knee).normalize_or_zero())
}

/// Stance/swing excursion of a foot along the walking direction, `u` in 0..1 is the foot's own phase.
fn foot_curve(u: f32, duty: f32, l: f32, lift: f32) -> (f32, f32, f32) {
    if u < duty {
        let s = u / duty;
        (0.5 * l - l * s, 0.0, s)
    } else {
        let s = (u - duty) / (1.0 - duty);
        let e = s * s * (3.0 - 2.0 * s);
        (-0.5 * l + l * e, lift * (PI * s).sin().powf(0.8), 1.0 + s)
    }
}

/// Toe pitch of the foot over the cycle: heel strike, flat, heel off, swing.
fn foot_pitch(code: f32) -> f32 {
    // code 0..1 = stance progress, 1..2 = swing progress
    if code < 1.0 {
        let s = code;
        if s < 0.12 {
            lerp(0.30, 0.0, s / 0.12)
        } else if s < 0.7 {
            0.0
        } else {
            lerp(0.0, -0.55, (s - 0.7) / 0.3)
        }
    } else {
        let s = code - 1.0;
        if s < 0.5 {
            lerp(-0.55, 0.05, s / 0.5)
        } else {
            lerp(0.05, 0.30, (s - 0.5) / 0.5)
        }
    }
}

pub fn animate(d: &Dims, st: &mut AnimState, inp: &AnimIn, dt: f32, out: &mut PoseOut) {
    let sp_prev = st.speed;
    st.speed = damp(st.speed, inp.speed.max(0.0), 12.0, dt);
    st.crouch = damp(st.crouch, inp.crouch, 10.0, dt);
    st.air = damp(st.air, inp.air, 14.0, dt);
    st.arm_wave = damp(st.arm_wave, inp.alarm, 8.0, dt);
    st.idle_t += dt;
    let sp = st.speed;
    let moving = smoothstep(0.08, 0.55, sp);
    let run_t = smoothstep(2.5, 4.8, sp);
    let ds = d.leg_len / 0.89;
    let duty = lerp(0.54, 0.28, run_t);
    let cadence = lerp(0.90, 1.40, run_t) / st.cadence;
    let walk_rate = cadence * smoothstep(0.03, 1.3, sp);
    let l = (sp * duty / cadence).clamp(0.12, 1.15);
    let yaw = inp.yaw;
    let fwd = fwd_of_yaw(yaw);
    let right = right_of_yaw(yaw);
    let ry = qy(yaw);
    let ground = inp.pos.y;
    let lat = d.hip_x * 1.05;
    let delta = inp.pos - st.last_pos;
    let reset = !st.initialized || delta.length_squared() > 0.8 * 0.8;
    let travel = if !reset && flat(delta).length_squared() > 0.000_001 {
        flat(delta).normalize_or_zero()
    } else {
        fwd
    };
    let wants_move = inp.speed > 0.08;
    let turning = inp.yaw_rate.abs() > 0.7 || (!reset && (0..2).any(|i| {
        let sgn = 2.0 * i as f32 - 1.0;
        let neutral = inp.pos + right * (sgn * lat);
        wrap_pi(yaw - st.contact_yaw[i]).abs() > 0.25 ||
            flat(neutral - st.contact[i]).length_squared() > 0.23 * 0.23
    }));
    let reset_step = wants_move && !st.was_moving && st.speed < 0.45;
    let pivot_step = turning && !wants_move;
    if reset_step {
        // Both feet began under the hips. Give the first supporting foot
        // a partial stance before its next swing.
        st.phase = duty + 0.20;
    } else if pivot_step && !st.was_turning {
        let left = flat(st.contact[0] - (inp.pos - right * lat)).length_squared();
        let right = flat(st.contact[1] - (inp.pos + right * lat)).length_squared();
        let lead = if left >= right { 0.0 } else { 0.5 };
        st.phase = (duty + 0.10 + lead).fract();
    }
    st.was_moving = wants_move;
    st.was_turning = pivot_step;
    let turn = if pivot_step { 1.12 } else { 0.0 };
    let rate = walk_rate.max(turn);
    st.phase = (st.phase + rate * dt).fract();
    st.last_pos = inp.pos;
    st.initialized = true;
    let lift = (0.070 + 0.08 * run_t) * ds;
    let stepping = moving.max(turn.min(1.0));
    let air = st.air;

    // feet
    let mut f = [0.0f32; 2];
    let mut ly = [0.0f32; 2];
    let mut code = [0.0f32; 2];
    let mut w = [0.0f32; 2];
    for i in 0..2 {
        let u = (st.phase + 0.5 * i as f32).fract();
        let (fx, fy, c) = foot_curve(u, duty, l, lift);
        f[i] = fx * moving;
        ly[i] = fy * stepping;
        code[i] = c;
        w[i] = if u < duty { (PI * u / duty).sin() } else { 0.0 };
        st.planted[i] = st.prev_u[i] > u + 0.5;
        st.prev_u[i] = u;
        if stepping < 0.3 {
            st.planted[i] = false;
        }
    }

    // Start a walk with bent knees so maximum reach can follow the stance
    // foot without a large drop in the silhouette at every toe-off.
    let r_full = d.leg_len * 0.997;
    let crouch_drop = st.crouch * 0.34 * d.leg_len;
    let y_hip = lerp(d.leg_len * 0.98, d.leg_len * 0.846, moving)
        - crouch_drop - 0.016 * moving * (PI * 4.0 * st.phase).cos();
    if st.hip_y < 0.0 {
        st.hip_y = y_hip;
    }
    st.hip_y = damp(st.hip_y, y_hip, 35.0, dt);
    let hip_h = st.hip_y;

    // pelvis orientation and sway
    let yaw_swing = 0.10 * (0.4 + 0.6 * run_t) * (f[1] - f[0]) / l.max(0.3) * moving;
    let roll = 0.05 * (w[1] - w[0]) * moving * (1.0 - 0.4 * run_t);
    let sway = 0.022 * (w[1] - w[0]) * moving;
    let idle_sway = 0.006 * (st.idle_t * 0.9).sin() * (1.0 - moving);
    let turn_roll = (inp.yaw_rate * sp * 0.012).clamp(-0.12, 0.12);
    let accel = (inp.speed - sp_prev).clamp(-3.0, 3.0);
    let lean_t = (0.015 + 0.03 * (sp / 1.8).min(1.0) + 0.20 * run_t) * moving + accel * 0.03 + st.crouch * 0.28;
    st.lean = damp(st.lean, lean_t, 9.0, dt);
    let pelvis_rot = (ry * qx(-0.02 * run_t) * qy(yaw_swing) * qz(roll)).normalize();
    let mut pelvis_pos = V3::new(
        inp.pos.x + right.x * (sway + idle_sway),
        ground + d.foot_h + hip_h + d.pelvis_h * 0.3,
        inp.pos.z + right.z * (sway + idle_sway),
    );

    // head look-at
    let (mut ty, mut tp) = (0.0, 0.0);
    if let Some(p) = inp.look_at {
        let to = p - (inp.pos + V3::new(0.0, d.h * 0.9, 0.0));
        let hd = (to.x * to.x + to.z * to.z).sqrt();
        ty = wrap_pi(yaw_of_dir(to) - yaw).clamp(-1.25, 1.25);
        tp = to.y.atan2(hd.max(0.1)).clamp(-0.55, 0.55);
    }
    st.look_yaw = damp(st.look_yaw, ty, 7.0, dt);
    st.look_pitch = damp(st.look_pitch, tp, 7.0, dt);

    // spine, head
    let twist = -yaw_swing * 1.6 + 0.3 * st.look_yaw - (inp.yaw_rate * 0.025).clamp(-0.18, 0.18);
    let torso_l = (qx(-st.lean) * qy(twist) * qz(turn_roll - roll * 0.6)).normalize();
    out.local[bone::PELVIS] = Q::IDENTITY;
    out.local[bone::TORSO] = torso_l;
    out.local[bone::HEAD] = (qy(st.look_yaw * 0.7) * qx(st.look_pitch + st.lean * 0.85)).normalize();

    // arms: counter swing against the opposite leg
    let swing_a = (0.28 + 0.55 * run_t) * (l / (0.9 * ds)).min(1.4);
    let alarm = st.arm_wave;
    for side in 0..2 {
        let opp = 1 - side;
        let fnorm = (f[opp] / (0.5 * l)).clamp(-1.0, 1.0);
        let swing = swing_a * fnorm * moving;
        let sgn = if side == 0 { -1.0 } else { 1.0 };
        let abduct = sgn * (0.07 + 0.10 * run_t + 0.5 * alarm + 0.35 * air);
        let breathe = 0.02 * (st.idle_t * 1.7 + side as f32).sin();
        let sh_x = swing + 0.9 * alarm + 0.6 * air + breathe;
        let elbow = (0.10 + 0.30 * moving + 1.0 * run_t * moving + 0.6 * swing.max(0.0) + 0.5 * alarm).min(2.3);
        out.local[bone::UARM_L + side] = (qx(sh_x) * qz(abduct)).normalize();
        out.local[bone::LARM_L + side] = qx(elbow);
        out.local[bone::HAND_L + side] = qx(0.05 + 0.1 * moving);
    }

    let mut ankles = [V3::ZERO; 2];
    let mut feet = [Q::IDENTITY; 2];
    for i in 0..2 {
        let sgn = if i == 0 { -1.0 } else { 1.0 };
        let neutral = inp.pos + right * (sgn * lat) + travel * f[i];
        let stance = (code[i] < 1.0 || stepping < 0.01) && inp.air == 0.0;
        if reset || (stance && !st.was_stance[i]) {
            // Swing ends at the new contact and the following stance holds this world point.
            st.contact[i] = if reset { neutral } else { V3::new(st.last_target[i].x, ground, st.last_target[i].z) };
            st.contact_yaw[i] = yaw;
        }
        let mut target = neutral + V3::Y * ly[i];
        let mut foot_yaw = yaw;
        if stance {
            target = st.contact[i];
            foot_yaw = st.contact_yaw[i];
        } else if inp.air == 0.0 && !reset {
            let u = (code[i] - 1.0).clamp(0.0, 1.0);
            let swing = smoothstep(0.0, 1.0, u);
            let flight_left = (1.0 - duty) * (1.0 - u) / cadence;
            let step_ahead = (0.5 * l + sp * flight_left) * moving;
            let landing = inp.pos + right * (sgn * lat) + travel * step_ahead;
            target = st.contact[i].lerp(landing, swing) + V3::Y * ly[i];
            foot_yaw = st.contact_yaw[i] + wrap_pi(yaw - st.contact_yaw[i]) * swing;
        }
        st.was_stance[i] = stance;
        st.last_target[i] = target;
        let pitch = foot_pitch(code[i]) * moving - air * 0.5;
        feet[i] = qy(foot_yaw) * qx(pitch);
        // Roll around the edge of the sole that touches the ground.
        let edge = if pitch >= 0.0 { d.foot_len * 0.25 } else { -d.foot_len * 0.75 };
        let sole = V3::new(0.0, -d.foot_h, edge);
        let roll_offset = qy(foot_yaw) * sole - feet[i] * sole;
        ankles[i] = target + V3::Y * (d.foot_h + air * (0.16 + 0.10 * i as f32))
            + fwd * (air * 0.10 * -sgn) + roll_offset;
        if stance {
            let hip = pelvis_pos + pelvis_rot * d.off[bone::ULEG_L + i];
            let horizontal = flat(hip - ankles[i]).length_squared();
            let vertical = (r_full * r_full - horizontal).max(0.04).sqrt();
            pelvis_pos.y -= (hip.y - ankles[i].y - vertical).max(0.0);
        }
    }

    out.root_pos = pelvis_pos;
    out.root_rot = pelvis_rot;
    for i in 0..2 {
        let hip = pelvis_pos + pelvis_rot * d.off[bone::ULEG_L + i];
        let (td, sd) = two_bone(hip, ankles[i], d.ul, d.ll, fwd);
        let qt = bone_rot(td, fwd);
        let qs = bone_rot(sd, fwd);
        out.ankle[i] = hip + td * d.ul + sd * d.ll;
        out.local[bone::ULEG_L + i] = (pelvis_rot.conjugate() * qt).normalize();
        out.local[bone::LLEG_L + i] = (qt.conjugate() * qs).normalize();
        out.local[bone::FOOT_L + i] = (qs.conjugate() * feet[i]).normalize();
    }
}
