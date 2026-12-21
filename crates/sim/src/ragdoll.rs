//! Active ragdolls. A person's kinematic rig is swapped for 13 rapier bodies joined by limited joints. Each joint is driven by
//! a PD motor (own torque, capped per joint) towards a *behaviour pose*. Behaviours only set targets and strengths:
//!   Stagger  keep balance (capture point), take recovery steps, give up when the stopping distance is too long
//!   Fall     protective: arms reach for the ground in the fall direction, chin tucked, legs slack
//!   Injured strength budgets drive wound reactions, bracing and crawling
//!   Limp     motors almost off
//!   GetUp    crouch, rise, then blend back into the animation
//! Two bounded assists make balance possible with a 60 Hz solver: an anti-gravity/brake acceleration applied evenly to every
//! body (so it never strains a joint) and an upright torque. Both fade out the moment the person starts to fall.
use crate::anim::*;
use crate::contract::event;
use crate::person::*;
use crate::phys::*;
use crate::rig::bone::*;
use crate::rig::*;
use crate::sim::Sim;
use crate::util::*;
use rapier3d::prelude::*;

pub const MAX_RAG: usize = 8;
pub const BODY_BONES: [usize; 13] =
    [PELVIS, TORSO, HEAD, UARM_L, UARM_R, LARM_L, LARM_R, ULEG_L, ULEG_R, LLEG_L, LLEG_R, FOOT_L, FOOT_R];
pub const JOINT_BONES: [usize; 12] =
    [TORSO, HEAD, UARM_L, UARM_R, LARM_L, LARM_R, ULEG_L, ULEG_R, LLEG_L, LLEG_R, FOOT_L, FOOT_R];

const WN0: f32 = 28.0;
const ZETA: f32 = 0.95;
const A_BRAKE: f32 = 5.5;
/// If the body needs more than this to come to a stop (m) it cannot be saved by stepping.
const R_FALL: f32 = 0.6;
pub const NOB: usize = 255;
pub const TAG_RAG: u128 = 0x2_0000;
pub const TAG_PROP: u128 = 0x1_0000;

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum RState {
    Stagger,
    Fall,
    Injured,
    Limp,
    GetUp,
    Dead,
}

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum Cause {
    Shove,
    Shot,
    /// Player key or any other full collapse.
    Collapse,
}

#[derive(Copy, Clone)]
pub struct BodyState {
    pub p: V3,
    pub q: Q,
    pub v: V3,
    pub w: V3,
}
impl BodyState {
    pub const ZERO: BodyState = BodyState { p: V3::ZERO, q: Q::IDENTITY, v: V3::ZERO, w: V3::ZERO };
}

pub struct Ragdoll {
    pub active: bool,
    pub person: usize,
    pub state: RState,
    get_up_clip: usize,
    pub t: f32,
    pub age: f32,
    pub handles: [RigidBodyHandle; NB],
    pub inertia: [f32; NB],
    pub chain_i: [f32; NB],
    pub strength: [f32; NB],
    pub target: [Q; NB],
    pub support: f32,
    pub support_h: f32,
    pub upright: f32,
    pub brake: bool,
    pub assistance: V3,
    pub heading: f32,
    pub fall_dir: V3,
    pub wound: usize,
    pub step_foot: i32,
    pub step_t: f32,
    pub step_from: V3,
    pub step_to: V3,
    pub steps: u32,
    pub stable_t: f32,
    pub rest_t: f32,
    pub air_t: f32,
    pub lie_dur: f32,
    pub ground_y: f32,
    pub asleep: bool,
    pub fell: bool,
    pub prev_vy: f32,
    pub impact_pending: f32,
    pub want_getup: bool,
    pub total_mass: f32,
    pub com: V3,
    pub v_com: V3,
    pub body_i: [f32; NB],
}

impl Ragdoll {
    pub fn empty() -> Ragdoll {
        Ragdoll {
            active: false,
            person: 0,
            state: RState::Limp,
            get_up_clip: crate::contract::clip::GET_UP_FRONT,
            t: 0.0,
            age: 0.0,
            handles: [RigidBodyHandle::invalid(); NB],
            inertia: [0.0; NB],
            chain_i: [0.0; NB],
            strength: [0.0; NB],
            target: [Q::IDENTITY; NB],
            support: 0.0,
            support_h: 0.0,
            upright: 0.0,
            brake: false,
            assistance: V3::ZERO,
            heading: 0.0,
            fall_dir: V3::Z,
            wound: NOB,
            step_foot: -1,
            step_t: 0.0,
            step_from: V3::ZERO,
            step_to: V3::ZERO,
            steps: 0,
            stable_t: 0.0,
            rest_t: 0.0,
            air_t: 0.0,
            lie_dur: 1.5,
            ground_y: 0.0,
            asleep: false,
            fell: false,
            prev_vy: 0.0,
            impact_pending: 0.0,
            want_getup: false,
            total_mass: 70.0,
            com: V3::ZERO,
            v_com: V3::ZERO,
            body_i: [0.0; NB],
        }
    }
}

/// Which body carries the part of bone `b` (hands ride on the forearms).
#[inline]
pub fn carrier(b: usize) -> usize {
    match b {
        HAND_L => LARM_L,
        HAND_R => LARM_R,
        _ => b,
    }
}

fn limits(j: usize) -> ([f32; 2], [f32; 2], [f32; 2]) {
    match j {
        TORSO => ([-0.55, 0.45], [-0.5, 0.5], [-0.4, 0.4]),
        HEAD => ([-0.85, 0.65], [-1.0, 1.0], [-0.5, 0.5]),
        UARM_L => ([-1.2, 2.6], [-1.2, 1.2], [-2.4, 0.4]),
        UARM_R => ([-1.2, 2.6], [-1.2, 1.2], [-0.4, 2.4]),
        ULEG_L => ([-0.7, 1.9], [-0.6, 0.6], [-0.9, 0.25]),
        _ => ([-0.7, 1.9], [-0.6, 0.6], [-0.25, 0.9]),
    }
}
fn hinge_limits(j: usize) -> [f32; 2] {
    match j {
        LARM_L | LARM_R => [0.0, 2.5],
        LLEG_L | LLEG_R => [-2.5, 0.0],
        _ => [-0.8, 0.7],
    }
}
fn max_torque(j: usize) -> f32 {
    match j {
        TORSO => 260.0,
        HEAD => 45.0,
        UARM_L | UARM_R => 85.0,
        LARM_L | LARM_R => 55.0,
        ULEG_L | ULEG_R => 300.0,
        LLEG_L | LLEG_R => 240.0,
        _ => 100.0,
    }
}

fn read_body(bodies: &RigidBodySet, h: RigidBodyHandle) -> BodyState {
    let b = &bodies[h];
    BodyState { p: b.translation(), q: *b.rotation(), v: b.linvel(), w: b.angvel() }
}

/// PD motor of one joint: drives the child towards `target_local` relative to the parent. Capped torque, equal and opposite.
fn drive(
    bodies: &mut RigidBodySet,
    ch: RigidBodyHandle,
    ph: RigidBodyHandle,
    target_local: Q,
    strength: f32,
    max_tau: f32,
    inertia: f32,
    dt: f32,
) {
    if strength < 0.01 {
        return;
    }
    let (qp, wp) = {
        let b = &bodies[ph];
        (*b.rotation(), b.angvel())
    };
    let (qc, wc) = {
        let b = &bodies[ch];
        (*b.rotation(), b.angvel())
    };
    let tw = (qp * target_local).normalize();
    let err = rot_err(qc, tw);
    let wn = WN0 * strength.sqrt();
    let alpha = err * (wn * wn) - (wc - wp) * (2.0 * ZETA * wn);
    let mut tau = alpha * inertia;
    let lim = max_tau * strength;
    let l = tau.length();
    if l > lim {
        tau *= lim / l;
    }
    if !finite3(tau) {
        return;
    }
    let imp = tau * dt;
    if let Some(b) = bodies.get_mut(ch) {
        b.apply_torque_impulse(imp, true);
    }
    if let Some(b) = bodies.get_mut(ph) {
        b.apply_torque_impulse(-imp, true);
    }
}

fn set_arm(t: &mut [Q; NB], side: usize, sx: f32, sy: f32, sz: f32, elbow: f32) {
    t[UARM_L + side] = qxyz(sx, sy, sz);
    t[LARM_L + side] = qx(elbow);
}

/// Leg IK towards world ankle targets, written as local joint targets relative to the pelvis `pq`.
pub(crate) fn leg_targets(d: &Dims, pelvis: &BodyState, ankle: [V3; 2], heading: f32, toe: [f32; 2], out: &mut [Q; NB]) {
    let fwd = fwd_of_yaw(heading);
    for i in 0..2 {
        let hip = pelvis.p + pelvis.q * d.off[ULEG_L + i];
        let (td, sd) = two_bone(hip, ankle[i], d.ul, d.ll, fwd);
        let qt = bone_rot(td, fwd);
        let qs = bone_rot(sd, fwd);
        let qf = (qy(heading) * qx(toe[i])).normalize();
        out[ULEG_L + i] = (pelvis.q.conjugate() * qt).normalize();
        out[LLEG_L + i] = (qt.conjugate() * qs).normalize();
        out[FOOT_L + i] = (qs.conjugate() * qf).normalize();
    }
}

impl Sim {
    pub fn active_ragdolls(&self) -> usize {
        self.rags.iter().filter(|r| r.active).count()
    }

    fn bone_collider(d: &Dims, b: usize) -> ColliderBuilder {
        let r_of = |b: usize| (d.rad[b] / 1.1).max(0.02);
        let capsule = |len: f32, r: f32| ColliderBuilder::capsule_y(((len * 0.5) - r).max(0.004), r);
        match b {
            PELVIS => ColliderBuilder::cuboid(d.pelvis_w * 0.5 * 0.95, d.pelvis_h * 0.5, d.pelvis_d * 0.5 * 0.95),
            TORSO => ColliderBuilder::cuboid(d.torso_w * 0.5 * 0.9, d.torso_len * 0.5, d.torso_d * 0.5 * 0.9),
            HEAD => ColliderBuilder::ball(d.head_h * 0.5),
            UARM_L | UARM_R => capsule(d.ua, r_of(b)),
            LARM_L | LARM_R => capsule(d.la + d.hand * 0.6, r_of(b))
                .position(Pose::from_translation(V3::new(0.0, -d.hand * 0.3, 0.0))),
            ULEG_L | ULEG_R => capsule(d.ul, r_of(b)),
            LLEG_L | LLEG_R => capsule(d.ll, r_of(b)),
            _ => ColliderBuilder::cuboid(d.foot_w * 0.5, d.foot_h * 0.5, d.foot_len * 0.5),
        }
    }

    /// Swaps a person's kinematic rig for physics bodies. Returns the ragdoll slot, or None when nothing could be freed.
    pub fn ragdoll_start(&mut self, pi: usize, cause: Cause) -> Option<usize> {
        if !self.people[pi].active {
            return None;
        }
        if self.people[pi].mode == Mode::Ragdoll {
            return Some(self.people[pi].rag);
        }
        let ri = match self.rags.iter().position(|r| !r.active) {
            Some(i) => i,
            None => {
                let v = self.pick_ragdoll_victim(pi)?;
                self.ragdoll_end(v, false);
                v
            }
        };
        let era = self.people[pi].era as u32;
        let d_scale;
        {
            let p = &self.people[pi];
            let d = &p.dims;
            d_scale = d.h;
            let mut inertia = [0.0f32; NB];
            for b in 0..NB {
                let m = d.mass[b];
                inertia[b] = match b {
                    PELVIS => m * (d.pelvis_w * d.pelvis_w + d.pelvis_d * d.pelvis_d) / 12.0,
                    TORSO => m * (d.torso_w * d.torso_w + d.torso_len * d.torso_len) / 12.0,
                    HEAD => 0.4 * m * (d.head_h * 0.5).powi(2),
                    FOOT_L | FOOT_R => m * (d.foot_len * d.foot_len + d.foot_w * d.foot_w) / 12.0,
                    _ => {
                        let len = (d.seg_b[b] - d.seg_a[b]).length().max(0.05);
                        m * (len * len / 12.0 + (d.rad[b] / 1.1).powi(2) * 0.25)
                    }
                }
                .max(0.004);
            }
            // subtree inertia (children added with the parallel axis term): what the motor really has to swing
            let mut msub = d.mass;
            let mut chain = inertia;
            for b in (1..NB).rev() {
                let pa = PARENT[b];
                msub[pa] += msub[b];
                chain[pa] += chain[b] + msub[b] * d.off[b].length_squared();
            }
            self.rags[ri].inertia = inertia;
            self.rags[ri].chain_i = chain;
            self.rags[ri].total_mass = d.total_mass;
        }
        let _ = d_scale;
        let dt = DT;
        // bodies
        let mut handles = [RigidBodyHandle::invalid(); NB];
        for &b in BODY_BONES.iter() {
            let (xf, prev, m, bone_d) = {
                let p = &self.people[pi];
                (p.parts[b], p.prev_parts[b], p.dims.mass[b] + if b == LARM_L || b == LARM_R { p.dims.mass[HAND_L] } else { 0.0 }, 0)
            };
            let _ = bone_d;
            let lin = ((xf.p - prev.p) / dt).clamp_length_max(8.0);
            let ang = (rot_err(prev.q, xf.q) / dt).clamp_length_max(14.0);
            let rb = RigidBodyBuilder::dynamic()
                .pose(Pose::from_parts(xf.p, xf.q))
                .linvel(if finite3(lin) { lin } else { V3::ZERO })
                .angvel(if finite3(ang) { ang } else { V3::ZERO })
                .linear_damping(0.06)
                .angular_damping(1.4)
                .can_sleep(true)
                .build();
            let h = self.phys.bodies.insert(rb);
            let col = Sim::bone_collider(&self.people[pi].dims, b)
                .mass(m)
                .friction(if b == FOOT_L || b == FOOT_R { 1.0 } else { 0.7 })
                .restitution(0.0)
                .collision_groups(rag_groups(ri, era))
                .user_data(TAG_RAG | ((ri as u128) << 8) | b as u128)
                .build();
            self.phys.colliders.insert_with_parent(col, h, &mut self.phys.bodies);
            handles[b] = h;
        }
        // joints
        {
            let d = &self.people[pi].dims;
            for &j in JOINT_BONES.iter() {
                let pb = PARENT[j];
                let a1 = d.off[j] - d.cen[pb];
                let a2 = -d.cen[j];
                // the forearm body is centred on the forearm pivot line, hand mass sits on the same axis
                let joint: GenericJoint = match j {
                    LARM_L | LARM_R | LLEG_L | LLEG_R | FOOT_L | FOOT_R => RevoluteJointBuilder::new(V3::X)
                        .local_anchor1(a1)
                        .local_anchor2(a2)
                        .limits(hinge_limits(j))
                        .contacts_enabled(false)
                        .build()
                        .into(),
                    _ => {
                        let (lx, ly, lz) = limits(j);
                        SphericalJointBuilder::new()
                            .local_anchor1(a1)
                            .local_anchor2(a2)
                            .limits(JointAxis::AngX, lx)
                            .limits(JointAxis::AngY, ly)
                            .limits(JointAxis::AngZ, lz)
                            .contacts_enabled(false)
                            .build()
                            .into()
                    }
                };
                self.phys.joints.insert(handles[pb], handles[j], joint, true);
            }
        }
        // first forearm body origin is the forearm *part* centre; the hand collider offset is baked into the shape above.
        let (heading, fdir) = {
            let p = &self.people[pi];
            (p.yaw, fwd_of_yaw(p.yaw))
        };
        let r = &mut self.rags[ri];
        r.active = true;
        r.person = pi;
        r.handles = handles;
        r.t = 0.0;
        r.age = 0.0;
        r.asleep = false;
        r.fell = false;
        r.wound = NOB;
        r.step_foot = -1;
        r.steps = 0;
        r.stable_t = 0.0;
        r.rest_t = 0.0;
        r.air_t = 0.0;
        r.want_getup = false;
        r.heading = heading;
        r.fall_dir = fdir;
        r.prev_vy = 0.0;
        r.impact_pending = 0.0;
        r.support = 0.0;
        r.upright = 0.0;
        r.brake = false;
        r.lie_dur = 1.0 + self.rng.f() * 1.6;
        r.assistance = V3::ZERO;
        r.state = match cause {
            Cause::Shove => RState::Stagger,
            Cause::Shot => RState::Injured,
            Cause::Collapse => RState::Limp,
        };
        if cause == Cause::Shove {
            r.support = 1.0;
            r.upright = 1.0;
            r.brake = true;
        }
        r.strength = [0.0; NB];
        r.target = [Q::IDENTITY; NB];
        let p = &mut self.people[pi];
        if cause == Cause::Shove { p.life.mark_victim(self.time); }
        p.mode = Mode::Ragdoll;
        p.rag = ri;
        p.outcome = Outcome::None;
        p.blend_t = 0.0;
        // initial planted feet for stepping
        let ground = p.pos.y;
        self.rags[ri].ground_y = ground;
        self.sync_ragdoll_parts(ri);
        Some(ri)
    }

    /// The ragdoll to give up when a ninth is needed: the most settled, else the oldest. Never the player's, never the requester.
    fn pick_ragdoll_victim(&self, keep_person: usize) -> Option<usize> {
        let mut best: Option<(usize, f32)> = None;
        for (i, r) in self.rags.iter().enumerate() {
            if !r.active || r.person == 0 || r.person == keep_person {
                continue;
            }
            let score = r.rest_t * 10.0 + r.age + if r.state == RState::Dead { 40.0 } else { 0.0 };
            if best.map_or(true, |b| score > b.1) {
                best = Some((i, score));
            }
        }
        best.map(|b| b.0)
    }

    /// Removes the bodies. `to_anim`: the person walks on (blended); otherwise the final pose stays as a corpse.
    pub fn ragdoll_end(&mut self, ri: usize, to_anim: bool) {
        if !self.rags[ri].active {
            return;
        }
        self.sync_ragdoll_parts(ri);
        let pi = self.rags[ri].person;
        let handles = self.rags[ri].handles;
        let heading = self.rags[ri].heading;
        let ground = self.rags[ri].ground_y;
        let (pel, fell) = (self.people[pi].parts[PELVIS], self.rags[ri].fell);
        for &b in BODY_BONES.iter() {
            let h = handles[b];
            self.phys.bodies.remove(
                h,
                &mut self.phys.islands,
                &mut self.phys.colliders,
                &mut self.phys.joints,
                &mut self.phys.mb,
                &mut self.phys.soft,
                true,
            );
        }
        self.rags[ri].active = false;
        let p = &mut self.people[pi];
        p.rag = NO_RAG;
        if to_anim {
            p.mode = Mode::Anim;
            p.pos = V3::new(pel.p.x, ground, pel.p.z);
            let fwd = flat(pel.q * V3::new(0.0, 0.0, -1.0));
            p.yaw = if fwd.length_squared() > 0.1 { yaw_of_dir(fwd) } else { heading };
            if p.is_player {
                p.yaw = heading;
            }
            p.blend_from = p.parts;
            p.blend_t = 0.4;
            p.anim = AnimState::new(p.anim.phase);
            if let (Some(a), Some(b)) = (self.world.nodes.get(p.ai.from as usize), self.world.nodes.get(p.ai.to as usize)) {
                let contact = a.pos.lerp(b.pos, (p.ai.s / p.ai.len).clamp(0.0, 1.0));
                p.ai.path_offset = p.pos - contact - crate::crowd::right_of_dir(p.ai.dir) * p.ai.lane;
            }
            p.speed = 0.0;
            p.anim.speed = 0.0;
            p.outcome = if fell { Outcome::GotUp } else { Outcome::Recovered };
            p.ai.speed_cur = 0.0;
            if p.ai.beh == Beh::Stare || p.actor.is_some() {
                p.ai.beh = Beh::Walk;
            }
            p.mocap = crate::mocap::MocapState::new(p.mocap.variant);
        } else {
            p.mode = Mode::Corpse;
            p.ttl = if p.health <= 0.0 { 40.0 } else { 20.0 };
            if p.health <= 0.0 {
                p.outcome = Outcome::Dead;
            }
        }
    }

    /// Copies body transforms into the person's part table (hands follow forearms, accessory follows its bone).
    pub fn sync_ragdoll_parts(&mut self, ri: usize) {
        let r = &self.rags[ri];
        let pi = r.person;
        let handles = r.handles;
        let p = &mut self.people[pi];
        for &b in BODY_BONES.iter() {
            if let Some(body) = self.phys.bodies.get(handles[b]) {
                p.parts[b] = Xf { p: body.translation(), q: *body.rotation() };
            }
        }
        let d = &p.dims;
        for (hb, ab) in [(HAND_L, LARM_L), (HAND_R, LARM_R)] {
            let f = p.parts[ab];
            p.parts[hb] = Xf { p: f.p + f.q * (d.off[hb] - d.cen[ab] + d.cen[hb]), q: f.q };
        }
    }

    pub fn read_bodies(&self, ri: usize, out: &mut [BodyState; NB]) {
        let h = self.rags[ri].handles;
        for &b in BODY_BONES.iter() {
            out[b] = read_body(&self.phys.bodies, h[b]);
        }
    }

    /// Whole-body shove: every body gets the same velocity change (so nothing is stretched), the chest a little extra.
    pub fn ragdoll_shove(&mut self, ri: usize, dv: V3) {
        let h = self.rags[ri].handles;
        for &b in BODY_BONES.iter() {
            if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                let m = body.mass();
                let extra = if b == TORSO { 1.0 } else { 0.0 };
                body.apply_impulse(dv * m * (1.0 + 0.3 * extra), true);
            }
        }
        let r = &mut self.rags[ri];
        r.asleep = false;
        r.rest_t = 0.0;
    }

    /// Impulse at a world point on one bone's body (shots).
    pub fn ragdoll_impulse_at(&mut self, ri: usize, bone: usize, point: V3, impulse: V3) {
        let h = self.rags[ri].handles[carrier(bone)];
        if let Some(body) = self.phys.bodies.get_mut(h) {
            let m = body.mass();
            let cap = 6.5 * m;
            let l = impulse.length();
            let imp = if l > cap { impulse * (cap / l) } else { impulse };
            body.apply_impulse_at_point(imp, point, true);
        }
        let r = &mut self.rags[ri];
        r.asleep = false;
        r.rest_t = 0.0;
    }

    /// Per-tick behaviour: decides targets, strengths and assists from the body state. Runs once before the substeps.
    pub fn ragdoll_think(&mut self, ri: usize, dt: f32) {
        let pi = self.rags[ri].person;
        let mut bs = [BodyState::ZERO; NB];
        self.read_bodies(ri, &mut bs);
        let (era, foot_h, leg_len, stand_y, stand_top) = {
            let d = &self.people[pi].dims;
            (self.people[pi].era as u32, d.foot_h, d.leg_len, d.stand_pelvis_y(), d.stand_top())
        };
        // non-finite state means the solver blew up: drop the physics and keep the last good pose
        for &b in BODY_BONES.iter() {
            if !finite3(bs[b].p) || !finite3(bs[b].v) || !finite3(bs[b].w) || !finiteq(bs[b].q) {
                self.ragdoll_end(ri, false);
                return;
            }
        }
        // centre of mass and ground
        let mut com = V3::ZERO;
        let mut vcom = V3::ZERO;
        let mut mt = 0.0;
        {
            let d = &self.people[pi].dims;
            for &b in BODY_BONES.iter() {
                let m = d.mass[b];
                com += bs[b].p * m;
                vcom += bs[b].v * m;
                mt += m;
            }
        }
        com /= mt;
        vcom /= mt;
        let gy = self
            .phys
            .ground_below(bs[PELVIS].p + V3::new(0.0, 0.8, 0.0), 8.0, query_groups(static_bit(era)))
            .unwrap_or(self.rags[ri].ground_y);
        let sole = |s: &BodyState| s.p.y - foot_h * 0.5 - gy;
        let grounded = [sole(&bs[FOOT_L]) < 0.07, sole(&bs[FOOT_R]) < 0.07];
        let n_grounded = grounded[0] as usize + grounded[1] as usize;
        let up_t = bs[TORSO].q * V3::Y;
        let tilt = up_t.dot(V3::Y).clamp(-1.0, 1.0).acos();
        let pel_h = bs[PELVIS].p.y - gy;
        let vh = flat(vcom);
        let speed_h = vh.length();
        let speed_all = {
            let mut s = 0.0f32;
            for &b in BODY_BONES.iter() {
                s = s.max(bs[b].v.length());
            }
            s
        };
        let pq = bs[PELVIS];
        let heading;
        let t_state;
        let state;
        {
            let r = &mut self.rags[ri];
            r.ground_y = gy;
            r.com = com;
            r.v_com = vcom;
            r.t += dt;
            r.age += dt;
            t_state = r.t;
            state = r.state;
            heading = r.heading;
            if speed_all < 0.12 && matches!(r.state, RState::Limp | RState::Dead | RState::Injured) {
                r.rest_t += dt;
            } else if speed_all > 0.4 {
                r.rest_t = 0.0;
            }
            // contact detection for impact events: a hard vertical deceleration
            let vy = vcom.y;
            if r.prev_vy < -1.8 && vy > r.prev_vy + 1.4 {
                r.impact_pending = -r.prev_vy;
            }
            r.prev_vy = vy;
        }
        let health = self.people[pi].health;
        let _ = health;

        // default: everything slack
        let mut strength = [0.0f32; NB];
        let mut target = [Q::IDENTITY; NB];
        let (mut support, mut upright, mut brake) = (0.0f32, 0.0f32, false);
        let mut support_h = gy + stand_y * 0.97;
        let mut next: Option<RState> = None;
        let mut assistance = V3::ZERO;
        let wound = self.rags[ri].wound;
        let ph = (ri as f32) * 1.7;

        match state {
            RState::Stagger => {
                let h = (com.y - gy).max(0.5);
                let w0 = (G / h).sqrt();
                let cp = flat(com) + vh / w0;
                let mut c_s = flat(pq.p);
                if n_grounded == 2 {
                    c_s = flat(bs[FOOT_L].p + bs[FOOT_R].p) * 0.5;
                } else if grounded[0] {
                    c_s = flat(bs[FOOT_L].p);
                } else if grounded[1] {
                    c_s = flat(bs[FOOT_R].p);
                }
                let d_cp = (cp - c_s).length();
                let d_stop = speed_h * speed_h / (2.0 * A_BRAKE);
                let r = &mut self.rags[ri];
                if n_grounded == 0 {
                    r.air_t += dt;
                } else {
                    r.air_t = 0.0;
                }
                support = 1.0;
                upright = 1.0;
                brake = true;
                // start a recovery step with the foot that is further from the capture point
                if r.step_foot < 0 && d_cp > 0.16 && r.steps < 3 && n_grounded > 0 && t_state > 0.05 {
                    let dl = (flat(bs[FOOT_L].p) - cp).length();
                    let dr = (flat(bs[FOOT_R].p) - cp).length();
                    let foot = if dl > dr { 0 } else { 1 };
                    let from = bs[FOOT_L + foot].p;
                    let mut to = flat(cp);
                    let reach = 0.75 * leg_len;
                    let off = to - flat(pq.p);
                    if off.length() > reach {
                        to = flat(pq.p) + off.normalize_or_zero() * reach;
                    }
                    r.step_foot = foot as i32;
                    r.step_t = 0.0;
                    r.step_from = from;
                    r.step_to = V3::new(to.x, gy + foot_h * 0.5, to.z);
                    r.steps += 1;
                }
                let mut ankle = [
                    V3::new(bs[FOOT_L].p.x, gy + foot_h, bs[FOOT_L].p.z),
                    V3::new(bs[FOOT_R].p.x, gy + foot_h, bs[FOOT_R].p.z),
                ];
                let mut toe = [0.0f32; 2];
                if r.step_foot >= 0 {
                    r.step_t += dt / 0.32;
                    let s = r.step_t.min(1.0);
                    let e = s * s * (3.0 - 2.0 * s);
                    let f = r.step_foot as usize;
                    let pos = r.step_from.lerp(r.step_to, e);
                    ankle[f] = V3::new(pos.x, gy + foot_h + 0.12 * (PI * s).sin(), pos.z);
                    toe[f] = 0.25 * (PI * s).sin();
                    if r.step_t >= 1.0 {
                        r.step_foot = -1;
                    }
                }
                leg_targets(&self.people[pi].dims, &pq, ankle, heading, toe, &mut target);
                // One arm reaches toward the side that needs support.
                let side = (qy(heading).conjugate() * vh).x.clamp(-1.0, 1.0);
                let effort = smoothstep(0.02, 0.30, d_cp);
                let wob = (t_state * 8.0 + ph).sin() * 0.18 * effort;
                set_arm(&mut target, 0, 0.35 + 0.55 * effort + wob, 0.0,
                    -0.25 - 0.55 * effort + 0.18 * side, 0.9 + 0.2 * side);
                set_arm(&mut target, 1, 0.48 + 0.50 * effort - wob, 0.0,
                    0.25 + 0.55 * effort + 0.18 * side, 0.75 - 0.2 * side);
                target[TORSO] = qx(-0.04) * qz(-side * 0.14);
                target[HEAD] = qy(-side * 0.18) * qx(0.10 * effort);
                strength[TORSO] = 0.7;
                strength[HEAD] = 0.5;
                for &b in &[UARM_L, UARM_R, LARM_L, LARM_R] {
                    strength[b] = 0.45;
                }
                for &b in &[ULEG_L, ULEG_R, LLEG_L, LLEG_R, FOOT_L, FOOT_R] {
                    strength[b] = 0.95;
                }
                // verdicts
                if d_stop > R_FALL || tilt > 1.0 || pel_h < stand_y * 0.55 || (r.air_t > 0.35 && pel_h < stand_y * 0.78) || t_state > 3.5 {
                    next = Some(RState::Fall);
                    let dir = if speed_h > 0.4 { vh / speed_h } else { flat(com - c_s).normalize_or_zero() };
                    r.fall_dir = if dir.length_squared() > 0.1 { dir } else { fwd_of_yaw(heading) };
                } else if speed_h < 0.35 && tilt < 0.45 && d_cp < 0.36 && r.step_foot < 0 {
                    r.stable_t += dt;
                    if r.stable_t > 0.24 {
                        self.people[pi].outcome = Outcome::Recovered;
                        self.ragdoll_end(ri, true);
                        return;
                    }
                } else {
                    r.stable_t = 0.0;
                }
            }
            RState::Fall => {
                let r = &mut self.rags[ri];
                r.fell = true;
                let fd = r.fall_dir;
                let local = bs[TORSO].q.conjugate() * fd;
                let fwdness = (-local.z).clamp(-1.0, 1.0);
                let side = local.x.clamp(-1.0, 1.0);
                let reach = (1.0 - (t_state / 1.2).min(1.0) * 0.7).max(0.2);
                let sx = if fwdness > 0.0 { 0.6 + 1.1 * fwdness } else { 0.2 + 0.5 * fwdness };
                set_arm(&mut target, 0, sx, 0.0, -0.3 - 0.9 * (-side).max(0.0), 0.35);
                set_arm(&mut target, 1, sx, 0.0, 0.3 + 0.9 * side.max(0.0), 0.35);
                target[HEAD] = qx(-0.7);
                target[TORSO] = qx(-0.25 * fwdness.max(0.0) - 0.1);
                for i in 0..2 {
                    target[ULEG_L + i] = qx(0.5);
                    target[LLEG_L + i] = qx(-0.6);
                }
                strength[UARM_L] = 0.55 * reach;
                strength[UARM_R] = 0.55 * reach;
                strength[LARM_L] = 0.45 * reach;
                strength[LARM_R] = 0.45 * reach;
                strength[HEAD] = 0.5;
                strength[TORSO] = 0.3;
                for &b in &[ULEG_L, ULEG_R, LLEG_L, LLEG_R] {
                    strength[b] = 0.15;
                }
                strength[FOOT_L] = 0.1;
                strength[FOOT_R] = 0.1;
                let low = pel_h < 0.55 || bs[TORSO].p.y - gy < 0.5;
                if (low && t_state > 0.35) || t_state > 1.8 {
                    next = Some(if self.people[pi].health <= 0.0 {
                        RState::Dead
                    } else if wound != NOB {
                        RState::Injured
                    } else {
                        RState::Limp
                    });
                }
            }
            RState::Injured => {
                let Some(injury) = self.people[pi].wound else {
                    self.rags[ri].state = RState::Limp;
                    return;
                };
                let brace = if matches!(injury.course, crate::wound::Course::Brace | crate::wound::Course::Fade | crate::wound::Course::Curl) {
                    let probe = bs[TORSO].p - V3::Y * 0.14;
                    let mut nearest: Option<crate::wound::Brace> = None;
                    let groups = query_groups(static_bit(era) | prop_bit(era));
                    for dir in [fwd_of_yaw(heading), -fwd_of_yaw(heading), right_of_yaw(heading), -right_of_yaw(heading)] {
                        if let Some((distance, _, normal)) = self.phys.ray(probe, dir, 0.78, groups) {
                            if distance > 0.04 && normal.y.abs() < 0.52 && nearest.is_none_or(|old| distance < old.distance) {
                                nearest = Some(crate::wound::Brace { at: probe + dir * distance + normal * 0.035, normal, distance });
                            }
                        }
                    }
                    nearest
                } else {
                    None
                };
                let plan = crate::wound::plan(&self.people[pi].dims, &bs, injury, gy, heading, brace);
                if plan.release {
                    self.ragdoll_end(ri, true);
                    return;
                }
                strength = plan.strength;
                target = plan.target;
                support = plan.support;
                support_h = plan.height;
                upright = plan.upright;
                brake = plan.brake;
                next = plan.next;
                let grounded_for_drive = n_grounded > 0 || (pel_h < 0.42 && bs[LARM_L].p.y.min(bs[LARM_R].p.y) - gy < 0.27);
                assistance = if grounded_for_drive { plan.translation } else { V3::ZERO };
            }
            RState::Limp => {
                for b in 1..NB {
                    strength[b] = 0.05;
                }
                let r = &self.rags[ri];
                let player = pi == 0;
                let can_rise = self.people[pi].wound.is_none_or(|w| w.walking_speed() > 0.46);
                let ready = can_rise && if player { r.want_getup && t_state > 0.8 } else { t_state > r.lie_dur && speed_all < 0.6 };
                if (ready || (player && t_state > 6.0)) && speed_all < 1.0 {
                    next = Some(RState::GetUp);
                }
            }
            RState::Dead => {
                for b in 1..NB {
                    strength[b] = 0.03;
                }
                if self.rags[ri].rest_t > 8.0 || self.rags[ri].age > 30.0 {
                    self.ragdoll_end(ri, false);
                    return;
                }
            }
            RState::GetUp => {
                let r = &mut self.rags[ri];
                let k = (t_state / 1.5).min(1.0);
                let crouch = 1.0 - smoothstep(0.55, 1.5, t_state);
                let hand_brace = 1.0 - smoothstep(0.68, 1.45, t_state);
                let side = (bs[TORSO].q * V3::X).y.signum();
                set_arm(&mut target, 0, (0.78 + side * 0.12) * hand_brace, 0.0,
                    -0.10 - 0.22 * hand_brace, 0.35 * hand_brace + 0.10);
                set_arm(&mut target, 1, (0.78 - side * 0.12) * hand_brace, 0.0,
                    0.10 + 0.22 * hand_brace, 0.45 * hand_brace + 0.10);
                for i in 0..2 {
                    target[ULEG_L + i] = qx(1.5 * crouch);
                    target[LLEG_L + i] = qx(-2.1 * crouch);
                    target[FOOT_L + i] = qx(0.4 * crouch);
                }
                target[TORSO] = qx(-0.5 * crouch);
                target[HEAD] = qx(0.2);
                for b in 1..NB {
                    strength[b] = 0.75;
                }
                strength[UARM_L] = 0.75 + 0.2 * (1.0 - hand_brace);
                strength[UARM_R] = strength[UARM_L];
                support = smoothstep(0.1, 1.0, t_state);
                support_h = gy + stand_y * (0.35 + 0.62 * k * k * (3.0 - 2.0 * k));
                upright = smoothstep(0.2, 0.9, t_state);
                brake = n_grounded > 0;
                if let Some(clip) = self.clips.get(r.get_up_clip, self.people[pi].mocap.variant) {
                    let frame = clip.sample(k, false);
                    let weight = smoothstep(0.0, 0.3, t_state) * 0.85;
                    for &bone in &JOINT_BONES {
                        target[bone] = target[bone].slerp(frame.local(bone), weight);
                    }
                    let captured_height = stand_y + frame.offset.y * (self.people[pi].dims.h / 1.75);
                    support_h = lerp(support_h, gy + captured_height.clamp(0.32 * stand_y, stand_y), weight);
                }
                r.fell = true;
                if (t_state > 1.2 && tilt < 0.4 && pel_h > stand_y * 0.8) || t_state > 3.5 {
                    self.ragdoll_end(ri, true);
                    return;
                }
            }
        }
        let _ = stand_top;
        if let Some(injury) = self.people[pi].wound {
            for &joint in &JOINT_BONES {
                strength[joint] *= injury.strength(joint);
            }
        }
        let r = &mut self.rags[ri];
        r.strength = strength;
        r.target = target;
        r.support = support;
        r.support_h = support_h;
        r.upright = upright;
        r.brake = brake;
        r.assistance = assistance;
        if let Some(n) = next {
            if n == RState::GetUp {
                r.get_up_clip = if (bs[TORSO].q * -V3::Z).y < 0.0 {
                    crate::contract::clip::GET_UP_FRONT
                } else {
                    crate::contract::clip::GET_UP_BACK
                };
            }
            r.state = n;
            r.t = 0.0;
            r.stable_t = 0.0;
            if n == RState::Fall {
                self.rags[ri].fell = true;
            }
        }
        // sleeping: motors off and nothing moving
        let r = &mut self.rags[ri];
        let settled = matches!(r.state, RState::Limp | RState::Dead) && r.rest_t > 0.8;
        if settled && !r.asleep {
            r.asleep = true;
            let h = r.handles;
            for &b in BODY_BONES.iter() {
                if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                    body.sleep();
                }
            }
        } else if !settled {
            r.asleep = false;
        }
        // events
        let r = &mut self.rags[ri];
        if r.impact_pending > 0.0 {
            let s = r.impact_pending;
            r.impact_pending = 0.0;
            let at = bs[PELVIS].p;
            self.emit(event::IMPACT as u32, at, (s / 8.0).min(1.5));
            if s > 3.0 {
                self.street_signal(at, 14.0, (s / 8.0).clamp(0.4, 1.0), crate::street::SignalKind::Fall);
            }
        }
    }

    /// Per substep motor and assist forces (not run for sleeping bodies).
    pub fn ragdoll_control(&mut self, ri: usize, dt: f32) {
        let r = &self.rags[ri];
        if !r.active || r.asleep {
            return;
        }
        let pi = r.person;
        let h = r.handles;
        let (strength, target, inertia) = (r.strength, r.target, r.chain_i);
        let (support, support_h, upright, brake, heading) = (r.support, r.support_h, r.upright, r.brake, r.heading);
        let (vcom, total) = (r.v_com, r.total_mass);
        let _ = total;
        // motors
        for &j in JOINT_BONES.iter() {
            let pb = PARENT[j];
            drive(&mut self.phys.bodies, h[j], h[pb], target[j], strength[j], max_torque(j), inertia[j], dt);
        }
        // assist acceleration, identical for every body
        let pel = read_body(&self.phys.bodies, h[PELVIS]);
        let mut acc = V3::ZERO;
        if support > 0.001 {
            let ay = G + 55.0 * (support_h - pel.p.y) - 11.0 * pel.v.y;
            acc.y = support * ay.clamp(0.0, 1.9 * G);
        }
        if brake && support > 0.5 {
            let vh = flat(vcom);
            let a = (-vh * 9.0).clamp_length_max(A_BRAKE);
            acc += a * support;
        }
        if r.assistance.length_squared() > 1e-7 {
            let requested = (r.assistance - flat(vcom)) * 3.0;
            acc += requested.clamp_length_max(1.6);
        }
        if acc.length_squared() > 1e-8 && finite3(acc) {
            for &b in BODY_BONES.iter() {
                if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                    let m = body.mass();
                    body.apply_impulse(acc * (m * dt), true);
                }
            }
        }
        // upright torque on the chest and pelvis, plus a yaw hold
        if upright > 0.01 {
            let wn = 10.0 * upright.sqrt();
            for (b, k) in [(TORSO, 1.0f32), (PELVIS, 0.8)] {
                let (qb, wb, ib) = {
                    let body = &self.phys.bodies[h[b]];
                    (*body.rotation(), body.angvel(), self.rags[ri].chain_i[b].max(self.rags[ri].inertia[b]))
                };
                let up = qb * V3::Y;
                let axis = up.cross(V3::Y);
                let al = axis.length();
                let ang = up.dot(V3::Y).clamp(-1.0, 1.0).acos();
                let e = if al > 1e-5 { axis / al * ang } else if up.y < 0.0 { V3::X * PI } else { V3::ZERO };
                let w_perp = wb - V3::Y * wb.y;
                let alpha = e * (wn * wn) - w_perp * (2.0 * ZETA * wn);
                let mut tau = alpha * (ib * k);
                tau = tau.clamp_length_max(420.0 * upright);
                if b == PELVIS {
                    let f = flat(qb * V3::new(0.0, 0.0, -1.0));
                    if f.length_squared() > 0.1 && ang < 0.7 {
                        let yaw = yaw_of_dir(f);
                        let ey = wrap_pi(heading - yaw);
                        let ay = ey * 25.0 - wb.y * 8.0;
                        tau += V3::Y * (ay * ib).clamp(-120.0, 120.0);
                    }
                }
                if finite3(tau) {
                    if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                        body.apply_torque_impulse(tau * dt, true);
                    }
                }
            }
        }
        let _ = pi;
    }

    /// After the physics step: keep velocities sane and refresh the person's parts.
    pub fn ragdoll_post(&mut self, ri: usize) {
        let h = self.rags[ri].handles;
        for &b in BODY_BONES.iter() {
            if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                let v = body.linvel();
                let w = body.angvel();
                if v.length_squared() > 14.0 * 14.0 {
                    body.set_linvel(v.clamp_length_max(14.0), false);
                }
                if w.length_squared() > 32.0 * 32.0 {
                    body.set_angvel(w.clamp_length_max(32.0), false);
                }
            }
        }
        self.sync_ragdoll_parts(ri);
    }

    /// Largest distance between the two anchors of any joint of this ragdoll (should stay in the millimetres).
    pub fn ragdoll_separation(&self, ri: usize) -> f32 {
        let r = &self.rags[ri];
        if !r.active {
            return 0.0;
        }
        let d = &self.people[r.person].dims;
        let mut worst = 0.0f32;
        for &j in JOINT_BONES.iter() {
            let pb = PARENT[j];
            let a = read_body(&self.phys.bodies, r.handles[pb]);
            let c = read_body(&self.phys.bodies, r.handles[j]);
            let pa = a.p + a.q * (d.off[j] - d.cen[pb]);
            let pc = c.p + c.q * (-d.cen[j]);
            worst = worst.max((pa - pc).length());
        }
        worst
    }

    /// Largest body speed and angular speed (for stability tests).
    pub fn ragdoll_max_speeds(&self, ri: usize) -> (f32, f32, bool) {
        let r = &self.rags[ri];
        let (mut v, mut w, mut ok) = (0.0f32, 0.0f32, true);
        for &b in BODY_BONES.iter() {
            let s = read_body(&self.phys.bodies, r.handles[b]);
            ok &= finite3(s.p) && finite3(s.v) && finite3(s.w) && finiteq(s.q);
            v = v.max(s.v.length());
            w = w.max(s.w.length());
        }
        (v, w, ok)
    }

    /// Hinge angles (elbow L, elbow R, knee L, knee R) for limit tests.
    pub fn ragdoll_hinges(&self, ri: usize) -> [f32; 4] {
        let r = &self.rags[ri];
        let mut out = [0.0; 4];
        for (k, j) in [LARM_L, LARM_R, LLEG_L, LLEG_R].iter().enumerate() {
            let a = read_body(&self.phys.bodies, r.handles[PARENT[*j]]);
            let c = read_body(&self.phys.bodies, r.handles[*j]);
            let rel = a.q.conjugate() * c.q;
            out[k] = quat_log(rel).x;
        }
        out
    }
}
