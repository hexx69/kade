//! Durable activities authored in chunks. Actors share the population's rig and ragdoll lifecycle.
use crate::anim::PoseOut;
use crate::contract::{clip, ACTOR_WORDS};
use crate::person::{Beh, Mode, Person};
use crate::phys::{query_groups, static_bit};
use crate::rig::{bone::*, Accessory, Dims};
use crate::sim::{Sim, ACTOR_START, REVIEW_SLOT};
use crate::street::{Action, Stage};
use crate::util::*;

#[derive(Clone, Copy, PartialEq)]
pub struct ActorHome {
    chunk: (i32, i32),
    pos: V3,
    yaw: f32,
    activity: usize,
    pub era_mask: u8,
    look: u8,
    seed: u32,
}

impl ActorHome {
    fn from_record(chunk: (i32, i32), words: &[u32]) -> Option<Self> {
        let [x, y, z, yaw, activity, look, era_mask, seed] = words else {
            return None;
        };
        let pos = V3::new(f32::from_bits(*x), f32::from_bits(*y), f32::from_bits(*z));
        let yaw = f32::from_bits(*yaw);
        if !pos.is_finite()
            || pos.abs().max_element() > 1.0e6
            || !yaw.is_finite()
            || *activity as usize >= clip::COUNT
            || *look > 255
            || !(1..=crate::contract::era::BOTH as u32).contains(era_mask)
        {
            return None;
        }
        Some(Self {
            chunk,
            pos,
            yaw: wrap_pi(yaw),
            activity: *activity as usize,
            look: *look as u8,
            era_mask: *era_mask as u8,
            seed: *seed,
        })
    }

    fn era(self, current: u32) -> u8 {
        if self.era_mask as u32 & current != 0 {
            current as u8
        } else {
            self.era_mask
        }
    }
}

impl Sim {
    pub fn set_actors(&mut self, cx: i32, cz: i32, words: &[u32]) {
        if !self.world.has_chunk(cx, cz)
            || words.len() % ACTOR_WORDS != 0
            || words.len() / ACTOR_WORDS > REVIEW_SLOT - ACTOR_START
        {
            return;
        }
        let mut actors = words
            .chunks_exact(ACTOR_WORDS)
            .filter_map(|record| ActorHome::from_record((cx, cz), record));
        let mut retained = [false; REVIEW_SLOT - ACTOR_START];
        // Preserve the same person, activity phase, and any active ragdoll across a mesh-only chunk refresh.
        for home in actors.clone() {
            if let Some(i) = (ACTOR_START..REVIEW_SLOT)
                .find(|&i| !retained[i - ACTOR_START] && self.people[i].actor == Some(home))
            {
                retained[i - ACTOR_START] = true;
            }
        }
        for i in ACTOR_START..REVIEW_SLOT {
            if self.people[i]
                .actor
                .is_some_and(|home| home.chunk == (cx, cz))
                && !retained[i - ACTOR_START]
            {
                self.deactivate_person(i);
                self.people[i].actor = None;
            }
        }
        for home in &mut actors {
            if (ACTOR_START..REVIEW_SLOT).any(|i| self.people[i].actor == Some(home)) {
                continue;
            }
            let Some(slot) = (ACTOR_START..REVIEW_SLOT).find(|&i| self.people[i].actor.is_none())
            else {
                break;
            };
            let mut rng = Rng::new(home.seed as u64);
            let era = home.era(self.era);
            let mut person = Person::empty();
            person.roll_look(&mut rng, era, false);
            person.actor = Some(home);
            person.era = era;
            if home.look != 0 {
                person.look = home.look;
            }
            person.accessory = Accessory::None;
            person.active = true;
            person.pos = home.pos;
            person.yaw = home.yaw;
            person.ai.beh = Beh::Pause;
            person.no_interp = 1;
            self.people[slot] = person;
        }
        for i in ACTOR_START..REVIEW_SLOT {
            let Some(home) = self.people[i].actor.filter(|actor| actor.chunk == (cx, cz)) else {
                continue;
            };
            let mut nearest = (3.0 * 3.0, None);
            for j in ACTOR_START..REVIEW_SLOT {
                let Some(other) = self.people[j].actor else {
                    continue;
                };
                if i == j || home.chunk != other.chunk || home.era_mask & other.era_mask == 0 {
                    continue;
                }
                // The seed breaks ties within a group so people don't all address the nearest face.
                let distance = (home.pos - other.pos).length_squared();
                let affinity = 0.30 * (home.seed.wrapping_mul(other.seed | 1) % 17) as f32 / 17.0;
                if distance + affinity < nearest.0 {
                    nearest = (distance + affinity, Some(j));
                }
            }
            self.people[i].life.companion = nearest.1;
        }
    }

    pub(crate) fn clear_actors(&mut self, cx: i32, cz: i32) {
        for i in ACTOR_START..REVIEW_SLOT {
            if self.people[i]
                .actor
                .is_some_and(|home| home.chunk == (cx, cz))
            {
                self.deactivate_person(i);
                self.people[i].actor = None;
            }
        }
    }

    pub(crate) fn actors_update(&mut self) {
        let player = self.people[0].pos;
        for i in ACTOR_START..REVIEW_SLOT {
            let companion = self.people[i].life.companion.and_then(|j| {
                let other = &self.people[j];
                (other.active && other.mode == Mode::Anim && other.era as u32 == self.era)
                    .then_some(other.pos)
            });
            let p = &mut self.people[i];
            let Some(home) = p.actor else { continue };
            p.era = home.era(self.era);
            if !p.active || p.mode != Mode::Anim || p.era as u32 != self.era {
                continue;
            }
            let distance = flat(p.pos - player).length();
            p.ai.timer = (p.ai.timer - DT).max(0.0);
            let reacting = p.life.stage != Stage::Rest;
            let offset = flat(home.pos - p.pos);
            let mut heading = home.yaw;
            let mut motion = V3::ZERO;
            let stay_clear =
                p.life.wary(self.time) && flat(home.pos - player).length_squared() < 1.2 * 1.2;
            let moving_home = !reacting && !stay_clear && offset.length_squared() > 0.035 * 0.035;
            if moving_home {
                motion = offset.clamp_length_max(DT * 1.20 * p.wound.map_or(1.0, |w| w.walking_speed()));
                heading = yaw_of_dir(motion);
                p.ai.beh = Beh::Walk;
            } else if reacting {
                let threat = flat(p.life.focus - p.pos);
                if threat.length_squared() > 0.02 && p.life.stage != Stage::Notice {
                    heading = yaw_of_dir(threat);
                }
                if p.life.stage == Stage::Act {
                    let travel = match p.life.action {
                        Action::Back => -0.44,
                        Action::Confront => 0.38,
                        Action::Film => 0.0,
                        Action::Help => 0.59,
                        Action::Flee => -1.50,
                    };
                    if offset.length_squared() < 3.6 * 3.6
                        && (travel <= 0.0 || threat.length_squared() > 0.9 * 0.9)
                    {
                        motion = threat.normalize_or_zero() * (travel * DT);
                        if p.life.action == Action::Flee {
                            heading = yaw_of_dir(motion);
                        }
                    }
                }
            } else {
                p.ai.beh = Beh::Pause;
            }

            if motion.length_squared() > 1.0e-8 {
                let groups = query_groups(static_bit(self.era));
                let center = p.pos + V3::Y * 0.6;
                let free = self.phys.sweep_ball(
                    center,
                    motion.normalize_or_zero(),
                    self.shapes.small_ball.as_ref(),
                    motion.length(),
                    groups,
                );
                p.pos += motion.normalize_or_zero() * free;
                p.speed = free / DT;
                if let Some(floor) = self.phys.ground_below(p.pos + V3::Y * 0.5, 1.0, groups) {
                    p.pos.y = floor;
                }
            } else {
                p.speed = 0.0;
                if !reacting && !stay_clear {
                    p.pos = p.pos.lerp(home.pos, 1.0 - (-11.0 * DT).exp());
                }
            }
            let turn = wrap_pi(heading - p.yaw).clamp(-6.0 * DT, 6.0 * DT);
            p.yaw = wrap_pi(p.yaw + turn);
            p.yaw_rate = turn / DT;
            p.ai.look_active =
                reacting || (distance < 4.5 && fwd_of_yaw(p.yaw).dot(flat(player - p.pos)) > -0.4);
            p.ai.look_pos = (if reacting { p.life.focus } else { player }) + V3::Y * 1.45;
            if !p.ai.look_active
                && matches!(p.life.small, Some(clip::TALK | clip::LISTEN | clip::WAVE))
            {
                if let Some(to) = companion {
                    p.ai.look_pos = to + V3::Y * 1.28;
                    p.ai.look_active = true;
                }
            }
            p.alarm = damp(p.alarm, if reacting { 0.65 } else { 0.0 }, 6.0, DT);
        }
    }
}

impl Person {
    pub fn activity(&self) -> Option<usize> {
        if self.life.stage != Stage::Rest {
            if self.speed > 0.55 && self.life.stage == Stage::Act {
                return None;
            }
            return self
                .life
                .active_clip()
                .or(self.actor.map(|home| home.activity));
        }
        let home = self.actor?;
        match self.ai.beh {
            Beh::Walk => None,
            Beh::Flee => Some(clip::SCARED),
            Beh::Stare => Some(clip::LOOK_AROUND),
            Beh::Pause => Some(home.activity),
        }
    }
}

pub fn fallback_activity(activity: usize, dims: &Dims, age: f32, pose: &mut PoseOut) {
    let beat = (age * 2.2).sin();
    match activity {
        clip::SIT | clip::SIT_TALK => {
            pose.root_pos.y -= dims.ul * 0.90;
            for side in 0..2 {
                pose.local[ULEG_L + side] = qx(1.50);
                pose.local[LLEG_L + side] = qx(-1.50);
                pose.local[FOOT_L + side] = Q::IDENTITY;
                pose.local[UARM_L + side] = qx(if activity == clip::SIT_TALK {
                    0.34 + 0.14 * beat
                } else {
                    0.18
                });
                pose.local[LARM_L + side] = qx(0.92);
            }
        }
        clip::LEAN => {
            pose.root_rot *= qz(0.09);
            pose.local[TORSO] *= qz(0.13);
            pose.local[ULEG_R] = qx(0.17);
        }
        clip::PHONE | clip::SMOKE | clip::DRINK => {
            pose.local[UARM_R] = qx(0.78 + 0.12 * beat) * qz(0.22);
            pose.local[LARM_R] = qx(1.53);
        }
        clip::TALK => {
            pose.local[UARM_R] = qx(0.36 + 0.18 * beat) * qz(0.27);
            pose.local[LARM_R] = qx(1.12 + 0.20 * beat);
        }
        clip::LISTEN => {
            pose.local[HEAD] *= qz(0.12 + beat * 0.045);
        }
        clip::LOOK_AROUND => {
            pose.local[HEAD] *= qy(0.42 * beat);
        }
        clip::WAVE => {
            pose.local[UARM_R] = qz(0.92) * qx(1.22);
            pose.local[LARM_R] = qx(1.32 + 0.40 * (age * 9.0).sin());
        }
        clip::ANGRY => {
            pose.local[TORSO] *= qx(-0.16);
            pose.local[UARM_R] = qx(0.73) * qz(0.30);
            pose.local[LARM_R] = qx(1.18 + 0.25 * beat);
        }
        clip::SCARED | clip::FLEE => {
            pose.local[TORSO] *= qx(0.12);
            pose.local[UARM_L] = qx(0.58) * qz(-0.30);
            pose.local[UARM_R] = qx(0.72) * qz(0.30);
            pose.local[LARM_L] = qx(1.10);
            pose.local[LARM_R] = qx(1.30);
        }
        clip::WORK => {
            pose.root_pos.y -= 0.15 * dims.leg_len;
            pose.local[TORSO] *= qx(-0.45);
            pose.local[UARM_L] = qx(0.86);
            pose.local[UARM_R] = qx(0.91 + 0.17 * beat);
        }
        _ => {}
    }
}
