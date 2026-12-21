//! Injury responses drive a budget for the existing joint motors. The impact
//! impulse is applied separately at the hit point.
use crate::anim::{two_bone, PoseOut};
use crate::person::Person;
use crate::ragdoll::{BodyState, RState};
use crate::rig::{bone::*, Dims, NB};
use crate::util::*;

pub const SHOT_IMPULSE: f32 = 3.0;

const CORE: usize = 0;
const NECK: usize = 1;
const ARM_L: usize = 2;
const ARM_R: usize = 3;
const LEG_L: usize = 4;
const LEG_R: usize = 5;
const GROUPS: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Zone {
    Shoulder,
    Arm,
    Leg,
    Hip,
    Belly,
    Chest,
    Spine,
    Head,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Course {
    Recover,
    Hobble,
    Brace,
    Crawl,
    Fold,
    Curl,
    Fade,
    Slack,
}

#[derive(Clone, Copy)]
struct Profile {
    // Reflex ceiling and subsequent drain by torso, head, arms and legs.
    ceiling: [f32; GROUPS],
    drain: [f32; GROUPS],
    seconds: [f32; 2],
}

const PROFILES: [Profile; 8] = [
    Profile {
        ceiling: [0.97, 0.99, 0.58, 1.0, 1.0, 1.0],
        drain: [0.05, 0.03, 0.07, 0.0, 0.02, 0.02],
        seconds: [18.0, 34.0],
    },
    Profile {
        ceiling: [0.95, 0.99, 0.26, 1.0, 1.0, 1.0],
        drain: [0.07, 0.03, 0.11, 0.0, 0.02, 0.02],
        seconds: [14.0, 28.0],
    },
    Profile {
        ceiling: [0.90, 0.95, 0.95, 0.95, 0.09, 0.92],
        drain: [0.33, 0.24, 0.20, 0.20, 0.08, 0.34],
        seconds: [6.0, 19.0],
    },
    Profile {
        ceiling: [0.70, 0.87, 0.88, 0.88, 0.10, 0.28],
        drain: [0.30, 0.45, 0.34, 0.34, 0.10, 0.25],
        seconds: [4.5, 14.0],
    },
    Profile {
        ceiling: [0.82, 0.86, 0.78, 0.78, 0.62, 0.62],
        drain: [0.60, 0.55, 0.43, 0.45, 0.56, 0.56],
        seconds: [8.0, 24.0],
    },
    Profile {
        ceiling: [0.96, 0.93, 0.90, 0.90, 0.94, 0.94],
        drain: [0.95, 0.90, 0.84, 0.84, 0.90, 0.90],
        seconds: [5.0, 60.0],
    },
    Profile {
        ceiling: [0.0; GROUPS],
        drain: [0.0; GROUPS],
        seconds: [1.0; 2],
    },
    Profile {
        ceiling: [0.0; GROUPS],
        drain: [0.0; GROUPS],
        seconds: [1.0; 2],
    },
];

#[derive(Clone, Copy)]
pub struct Wound {
    pub zone: Zone,
    pub course: Course,
    pub elapsed: f32,
    pub budget: [f32; GROUPS],
    pub side: usize,
    pub duration: f32,
    pub seed: f32,
    start: [f32; GROUPS],
    profile: Profile,
}

impl Wound {
    pub fn hit(person: &Person, bone: usize, at: V3, seed: f32) -> Self {
        let part = person.parts[bone];
        let local = part.q.conjugate() * (at - part.p);
        let side = match bone {
            UARM_L | LARM_L | HAND_L | ULEG_L | LLEG_L | FOOT_L => 0,
            UARM_R | LARM_R | HAND_R | ULEG_R | LLEG_R | FOOT_R => 1,
            _ => usize::from(local.x > 0.0),
        };
        let d = &person.dims;
        let zone = match bone {
            HEAD => Zone::Head,
            TORSO if local.y > d.torso_len * 0.25 && local.z > d.torso_d * 0.24 => Zone::Spine,
            TORSO if local.y < -d.torso_len * 0.16 => Zone::Belly,
            TORSO => Zone::Chest,
            PELVIS => Zone::Hip,
            ULEG_L | ULEG_R | LLEG_L | LLEG_R | FOOT_L | FOOT_R => Zone::Leg,
            UARM_L | UARM_R if local.y > d.ua * 0.21 => Zone::Shoulder,
            _ => Zone::Arm,
        };
        let mut profile = PROFILES[zone as usize];
        if side == 1 {
            profile.ceiling.swap(ARM_L, ARM_R);
            profile.ceiling.swap(LEG_L, LEG_R);
            profile.drain.swap(ARM_L, ARM_R);
            profile.drain.swap(LEG_L, LEG_R);
        }
        let course = match zone {
            Zone::Head | Zone::Spine => Course::Slack,
            Zone::Shoulder | Zone::Arm => Course::Recover,
            Zone::Leg => [Course::Hobble, Course::Brace, Course::Crawl, Course::Fold]
                [(seed * 4.0) as usize % 4],
            Zone::Hip => {
                if person.life.courage > 0.46 {
                    Course::Crawl
                } else {
                    Course::Fold
                }
            }
            Zone::Belly => Course::Curl,
            Zone::Chest => Course::Fade,
        };
        let mut start = person.wound.map_or([1.0; GROUPS], |w| w.budget);
        if person.wound.is_some() {
            for group in 0..GROUPS {
                start[group] *= lerp(0.86, 1.0, profile.ceiling[group]);
            }
        }
        let critical = course == Course::Slack;
        let response =
            (seed * 0.68 + person.life.courage * 0.22 + person.life.hurry * 0.10).clamp(0.0, 1.0);
        Self {
            zone,
            course,
            side,
            seed,
            start,
            profile,
            elapsed: 0.0,
            duration: lerp(profile.seconds[0], profile.seconds[1], response),
            budget: if critical { [0.0; GROUPS] } else { start },
        }
    }

    pub fn step(&mut self, dt: f32) {
        self.elapsed += dt;
        let reflex = smoothstep(0.070, 0.26, self.elapsed);
        let fatigue = smoothstep(0.25, self.duration, self.elapsed);
        for i in 0..GROUPS {
            let limit = (lerp(1.0, self.profile.ceiling[i], reflex)
                - self.profile.drain[i] * fatigue)
                .max(0.0);
            self.budget[i] = if self.course == Course::Slack {
                0.0
            } else {
                self.budget[i].min(self.start[i] * limit)
            };
        }
    }

    pub fn strength(self, b: usize) -> f32 {
        let group = match b {
            HEAD => NECK,
            UARM_L | LARM_L | HAND_L => ARM_L,
            UARM_R | LARM_R | HAND_R => ARM_R,
            ULEG_L | LLEG_L | FOOT_L => LEG_L,
            ULEG_R | LLEG_R | FOOT_R => LEG_R,
            _ => CORE,
        };
        self.budget[group]
    }

    pub fn vitality(self) -> f32 {
        self.budget[CORE] * 100.0
    }

    pub fn walking_speed(self) -> f32 {
        let legs = self.budget[LEG_L].min(self.budget[LEG_R]);
        (0.28 + 0.72 * legs).min(self.budget[CORE].max(0.14))
    }

    pub fn animate(self, pose: &mut PoseOut) {
        let brace = 1.0 - self.budget[ARM_L + self.side];
        let (upper, lower) = (UARM_L + self.side, LARM_L + self.side);
        let cross = if self.side == 0 { 1.0 } else { -1.0 };
        pose.local[upper] = pose.local[upper].slerp(qx(0.42) * qz(cross * 0.19), brace);
        pose.local[lower] = pose.local[lower].slerp(qx(1.26), brace);
        let weakness = 1.0 - self.budget[CORE];
        pose.local[TORSO] *= qx(-0.34 * weakness);
        pose.local[HEAD] *= qx(-0.15 * weakness);
    }
}

#[derive(Clone, Copy)]
pub struct Brace {
    pub at: V3,
    pub normal: V3,
    pub distance: f32,
}

pub struct Plan {
    pub target: [Q; NB],
    pub strength: [f32; NB],
    pub support: f32,
    pub height: f32,
    pub upright: f32,
    pub brake: bool,
    pub translation: V3,
    pub next: Option<RState>,
    pub release: bool,
}

fn reach_arm(
    d: &Dims,
    b: &[BodyState; NB],
    side: usize,
    to: V3,
    pole: V3,
    blend: f32,
    target: &mut [Q; NB],
) {
    let upper = UARM_L + side;
    let lower = LARM_L + side;
    let torso = b[TORSO];
    let socket = torso.p + torso.q * (d.off[upper] - d.cen[TORSO]);
    let (a, c) = two_bone(socket, to, d.ua, d.la, pole);
    let upper_q = crate::anim::bone_rot(a, pole);
    let lower_q = crate::anim::bone_rot(c, pole);
    target[upper] = target[upper].slerp(torso.q.conjugate() * upper_q, blend);
    target[lower] = target[lower].slerp(upper_q.conjugate() * lower_q, blend);
}

pub fn plan(
    d: &Dims,
    b: &[BodyState; NB],
    w: Wound,
    ground: f32,
    heading: f32,
    brace: Option<Brace>,
) -> Plan {
    let t = w.elapsed;
    let vigor = w.budget[CORE];
    let leg = w.budget[LEG_L + w.side];
    let age = smoothstep(0.075, 0.30, t);
    let h = d.stand_pelvis_y();
    let p = b[PELVIS];
    let torso = b[TORSO];
    let fwd = fwd_of_yaw(heading);
    let right = right_of_yaw(heading);
    let sign = if w.side == 0 { -1.0 } else { 1.0 };
    let mut plan = Plan {
        target: [Q::IDENTITY; NB],
        strength: [0.65; NB],
        support: 0.96,
        height: p.p.y.max(ground),
        upright: 0.8,
        brake: true,
        translation: V3::ZERO,
        next: None,
        release: false,
    };
    for j in 1..NB {
        if matches!(j, HAND_L | HAND_R) {
            continue;
        }
        plan.target[j] = b[crate::rig::PARENT[j]].q.conjugate() * b[j].q;
    }
    if t < 0.075 {
        return plan;
    }
    let at = match w.zone {
        Zone::Arm | Zone::Shoulder => b[UARM_L + w.side].p,
        Zone::Leg | Zone::Hip => p.p + right * (0.11 * sign) - V3::Y * 0.16,
        Zone::Belly => torso.p + torso.q * V3::new(0.0, -0.18, -0.14),
        _ => torso.p + torso.q * V3::new(0.0, 0.08, -0.14),
    };
    if w.zone != Zone::Leg || w.course != Course::Hobble {
        let a = 1 - w.side;
        reach_arm(d, b, a, at, fwd, 0.68 * age, &mut plan.target);
        if matches!(w.zone, Zone::Belly | Zone::Chest) {
            reach_arm(
                d,
                b,
                w.side,
                at + right * (sign * 0.08),
                fwd,
                0.68 * age,
                &mut plan.target,
            );
        }
    }
    plan.target[HEAD] = qx(-0.44 * age) * qy(-0.22 * sign * age);

    let mut bend = match w.zone {
        Zone::Shoulder => 0.10,
        Zone::Arm => 0.16,
        Zone::Leg => 0.33,
        Zone::Hip => 0.69,
        Zone::Belly => 0.91,
        Zone::Chest => 0.20 + (1.0 - vigor) * 0.62,
        _ => 0.0,
    } * age;
    let mut low = 0.0;
    match w.course {
        Course::Recover => {
            low = 0.035 * age;
            plan.release =
                t > 0.65 + w.seed * 0.30 && p.p.y - ground > h * 0.66 && (torso.q * V3::Y).y > 0.70;
            if t > 1.8 && !plan.release {
                plan.next = Some(RState::Fall);
            }
        }
        Course::Hobble | Course::Brace => {
            low = (1.0 - leg) * 0.20;
            let support_side = 1 - w.side;
            let feet = b[FOOT_L + support_side].p.y - ground < 0.13;
            if w.course == Course::Hobble {
                plan.translation = fwd * ((0.44 + w.seed) * vigor);
                plan.brake = false;
                let step = ((t - 0.20) * 10.0).sin() * age;
                plan.target[ULEG_L + support_side] = qx(0.32 * step);
                plan.target[LLEG_L + support_side] = qx(-0.50 * step.max(0.0));
            }
            plan.target[ULEG_L + w.side] = qx(0.48 * age) * qz(-sign * 0.28 * age);
            plan.target[LLEG_L + w.side] = qx(-0.98 * age);
            if !feet && t > 0.30 {
                plan.support = 0.68;
            }
        }
        Course::Fold => {
            low = smoothstep(0.13, 0.78, t) * 0.74;
            plan.upright *= 1.0 - 0.70 * low;
            plan.support *= 1.0 - 0.46 * low;
        }
        Course::Curl => {
            low = smoothstep(0.34, 2.6 + w.seed * 0.8, t) * 0.69;
            plan.upright *= 1.0 - 0.60 * low;
            plan.support *= 1.0 - 0.28 * low;
        }
        Course::Fade => {
            low = ((1.0 - vigor) * 0.83).clamp(0.0, 0.89);
            plan.upright *= vigor;
            plan.support *= 0.40 + 0.60 * vigor;
        }
        Course::Crawl => {
            low = smoothstep(0.17, 0.90, t) * 0.77;
            plan.upright *= 1.0 - low;
            bend += low * 0.51;
            if p.p.y - ground < 0.46 && t > 0.60 {
                let pull = (t * (5.0 + w.seed * 3.0)).sin();
                for side in 0..2 {
                    let reach = if side == 0 { pull } else { -pull };
                    let hand =
                        torso.p + fwd * (0.22 + 0.16 * reach) + right * (side as f32 - 0.5) * 0.44
                            - V3::Y * 0.28;
                    reach_arm(d, b, side, hand, fwd, 0.78, &mut plan.target);
                }
                plan.translation = fwd * ((0.16 + 0.31 * w.seed) * vigor);
                plan.brake = false;
                plan.support *= 0.45;
            }
        }
        Course::Slack => plan.next = Some(RState::Dead),
    }
    if matches!(
        w.course,
        Course::Fold | Course::Curl | Course::Fade | Course::Crawl
    ) {
        for side in 0..2 {
            plan.target[ULEG_L + side] = qx(low * (1.05 + side as f32 * 0.24));
            let bend = if w.course == Course::Curl {
                smoothstep(0.13, 0.65, low) * (2.05 - side as f32 * 0.21)
            } else {
                low * (1.42 - side as f32 * 0.33)
            };
            plan.target[LLEG_L + side] = qx(-bend);
        }
    }
    if matches!(
        w.course,
        Course::Curl | Course::Fade | Course::Fold | Course::Recover
    ) {
        let ankles = [FOOT_L, FOOT_R].map(|foot| {
            let ankle = b[foot].p - b[foot].q * d.cen[foot];
            V3::new(ankle.x, ground + d.foot_h, ankle.z)
        });
        let mut feet = plan.target;
        crate::ragdoll::leg_targets(d, &p, ankles, heading, [0.0; 2], &mut feet);
        let hold = age * (1.0 - smoothstep(0.31, 0.67, low)) * 0.72;
        for bone in ULEG_L..NB {
            plan.target[bone] = plan.target[bone].slerp(feet[bone], hold);
        }
    }
    plan.height = ground + h * (0.97 - low);
    plan.target[TORSO] = qx(-bend) * qz(-0.17 * sign * age);
    if let Some(brace) = brace {
        let keep = smoothstep(0.10, 0.40, t) * vigor;
        let side = usize::from(brace.normal.dot(right) < 0.0);
        reach_arm(
            d,
            b,
            side,
            brace.at,
            -brace.normal,
            0.78 * keep,
            &mut plan.target,
        );
        plan.support = (plan.support + 0.08 * keep).min(1.0);
        plan.translation = -brace.normal * ((brace.distance - 0.26).clamp(0.0, 0.22) * keep);
        plan.target[TORSO] *= qz((0.5 - side as f32) * 0.58 * keep);
    }
    if vigor < 0.035 {
        plan.next = Some(RState::Dead);
    } else if t > w.duration + 4.0
        && matches!(w.course, Course::Fold | Course::Crawl | Course::Curl)
    {
        plan.next = Some(RState::Limp);
    }
    plan
}

pub fn recoil(pose: &mut PoseOut, amount: f32) {
    pose.local[UARM_R] *= qx(0.14 * amount) * qz(-0.05 * amount);
    pose.local[LARM_R] *= qx(0.25 * amount);
    pose.local[HAND_R] *= qx(0.42 * amount);
    pose.local[TORSO] *= qy(-0.055 * amount);
}
