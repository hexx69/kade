//! The simulation: owns everything, advances one fixed tick, writes the snapshot.
use crate::anim::*;
use crate::contract as ct;
use crate::person::*;
use crate::phys::*;
use crate::player::*;
use crate::props::*;
use crate::ragdoll::*;
use crate::rig::*;
use crate::util::*;
use crate::world::*;

pub const CROWD_TARGET: usize = 6;
pub(crate) const REVIEW_SLOT: usize = MAX_PEOPLE - 1;
pub(crate) const ACTOR_START: usize = REVIEW_SLOT - 64;

#[derive(Clone, Copy)]
struct Review {
    eye: V3,
    yaw: f32,
    pitch: f32,
    era: u32,
    subject: bool,
}

pub struct Sim {
    pub phys: Phys,
    pub clips: crate::mocap::ClipBank,
    pub street: crate::street::Street,
    pub world: World,
    pub people: Vec<Person>,
    pub rags: Vec<Ragdoll>,
    pub props: Vec<Prop>,
    pub rng: Rng,
    pub tick: u32,
    pub time: f32,
    pub input: Box<[i32; ct::INPUT_WORDS]>,
    pub(crate) seen: [i32; 6],
    /// The era the player is in (ERA.PRESENT = 1 / ERA.FUTURE = 2).
    pub era: u32,
    pub era_prog: f32,
    pub era_goal: f32,
    pub transition_t: f32,
    pub pl: PlayerCtl,
    pub cam: Camera,
    pub shapes: Shapes,
    pub events: [[u32; ct::EVENT_WORDS]; ct::MAX_EVENTS],
    pub nev: usize,
    pub snap: Box<[u32]>,
    pub spawned: bool,
    pub crowd_target: usize,
    pub(crate) tier_clock: u32,
    pub(crate) spawn_budget: u32,
    pub stats: Stats,
    review: Option<Review>,
    review_changed: bool,
    chunks_dirty: bool,
}

#[derive(Default, Clone, Copy)]
pub struct Stats {
    pub spawns: u32,
    pub recycles: u32,
    pub events_dropped: u32,
}

impl Sim {
    pub fn new(seed: u32) -> Box<Sim> {
        let mut people = Vec::with_capacity(MAX_PEOPLE);
        for _ in 0..MAX_PEOPLE {
            people.push(Person::empty());
        }
        let mut rags = Vec::with_capacity(MAX_RAG);
        for _ in 0..MAX_RAG {
            rags.push(Ragdoll::empty());
        }
        let mut props = Vec::with_capacity(MAX_PROPS);
        for _ in 0..MAX_PROPS {
            props.push(Prop::empty());
        }
        let mut phys = Phys::new();
        let mut world = World::new();
        world.add_safety_ground(&mut phys);
        Box::new(Sim {
            phys,
            clips: crate::mocap::ClipBank::empty(),
            street: crate::street::Street::new(),
            world,
            people,
            rags,
            props,
            rng: Rng::new(seed as u64),
            tick: 0,
            time: 0.0,
            input: {
                let mut input = Box::new([0; ct::INPUT_WORDS]);
                input[ct::inp::CROWD] = CROWD_TARGET as i32;
                input
            },
            seen: [0; 6],
            era: ct::era::PRESENT as u32,
            era_prog: 0.0,
            era_goal: 0.0,
            transition_t: 10.0,
            pl: PlayerCtl::new(),
            cam: Camera::new(),
            shapes: Shapes::new(),
            events: [[0; ct::EVENT_WORDS]; ct::MAX_EVENTS],
            nev: 0,
            snap: vec![0u32; ct::SNAP_WORDS].into_boxed_slice(),
            spawned: false,
            crowd_target: CROWD_TARGET,
            tier_clock: 0,
            spawn_budget: 0,
            stats: Stats::default(),
            review: None,
            review_changed: false,
            chunks_dirty: false,
        })
    }

    pub fn add_chunk(&mut self, cx: i32, cz: i32, colliders: &[u32], nodes: &[u32], edges: &[u32]) -> Result<(), ChunkError> {
        self.world.add_chunk(&mut self.phys, cx, cz, colliders, nodes, edges)?;
        self.chunks_dirty = true;
        if self.spawned { self.reattach_walkers(); }
        Ok(())
    }

    pub fn load_clips(&mut self, words: &[u32]) -> bool {
        let Some(bank) = crate::mocap::ClipBank::parse(words) else { return false };
        self.clips = bank;
        for person in &mut self.people {
            person.mocap = crate::mocap::MocapState::new(person.mocap.variant);
        }
        true
    }

    pub fn remove_chunk(&mut self, cx: i32, cz: i32) {
        self.clear_actors(cx, cz);
        self.world.remove_chunk(&mut self.phys, cx, cz);
        self.chunks_dirty = true;
    }

    /// Places the player, fills the crowd. Call once the first chunks are in.
    pub fn spawn(&mut self, x: f32, y: f32, z: f32, yaw: f32) {
        if !(x.is_finite() && y.is_finite() && z.is_finite() && yaw.is_finite()) {
            return;
        }
        // two empty steps so the broad phase knows about everything that was added
        self.phys.step(DT);
        self.phys.step(DT);
        self.chunks_dirty = false;
        for i in 0..MAX_PEOPLE {
            if self.people[i].active && self.people[i].actor.is_none() {
                self.deactivate_person(i);
            }
        }
        self.setup_player(V3::new(x, y, z), yaw);
        self.sync_input_counters();
        self.spawned = true;
        self.read_crowd_target();
        self.fill_crowd(true);
        self.nev = 0;
    }

    pub(crate) fn sync_input_counters(&mut self) {
        use ct::inp as i;
        self.seen = [
            self.input[i::PRESSED_SHOVE],
            self.input[i::PRESSED_SHOOT],
            self.input[i::PRESSED_SWITCH],
            self.input[i::PRESSED_RAGDOLL],
            self.input[i::PRESSED_JUMP],
            self.input[i::PRESSED_FLY],
        ];
        self.pl.look_x_prev = self.input[i::LOOK_X];
        self.pl.look_y_prev = self.input[i::LOOK_Y];
    }

    pub fn emit(&mut self, ty: u32, at: V3, strength: f32) {
        if self.nev >= ct::MAX_EVENTS {
            self.stats.events_dropped += 1;
            return;
        }
        self.events[self.nev] = [ty, at.x.to_bits(), at.y.to_bits(), at.z.to_bits(), strength.to_bits()];
        self.nev += 1;
    }

    pub fn deactivate_person(&mut self, i: usize) {
        if self.people[i].mode == Mode::Ragdoll && self.people[i].rag != NO_RAG {
            let r = self.people[i].rag;
            self.ragdoll_end(r, false);
        }
        let p = &mut self.people[i];
        p.active = false;
        p.mode = Mode::Anim;
        p.rag = NO_RAG;
    }

    pub fn review(&mut self, active: bool, eye: V3, yaw: f32, pitch: f32, era: u32, subject: bool) {
        if active && (!finite3(eye) || !yaw.is_finite() || !pitch.is_finite() ||
            !matches!(era as usize, ct::era::PRESENT | ct::era::FUTURE)) {
            return;
        }
        self.review = active.then_some(Review { eye, yaw, pitch, era, subject });
        self.review_changed = true;
        self.people[REVIEW_SLOT].active = false;
        self.sync_input_counters();
    }

    fn position_review_subject(&mut self, review: Review) {
        let p = &mut self.people[REVIEW_SLOT];
        if !p.active {
            let mut rng = Rng::new(0x4229);
            *p = Person::empty();
            p.roll_look(&mut rng, review.era as u8, false);
            p.active = true;
            p.era = review.era as u8;
        }
        let at = review.eye + fwd_of_yaw(review.yaw) * 1.5;
        let from = at + V3::Y * 0.3;
        let ground = self.phys.ground_below(from, 256.0, query_groups(static_bit(review.era))).unwrap_or(0.0);
        p.pos = V3::new(at.x, ground, at.z);
        p.yaw = wrap_pi(review.yaw + PI);
        Self::animate_person(&self.clips, p, 0.0, 0.0, None, self.time, 0.0);
        self.finish_people();
    }

    pub fn step(&mut self) {
        self.nev = 0;
        self.tick = self.tick.wrapping_add(1);
        if let Some(review) = self.review {
            if self.chunks_dirty {
                self.phys.step(DT);
                self.chunks_dirty = false;
            }
            if review.subject {
                self.position_review_subject(review);
            }
            self.write_snapshot();
            return;
        }
        if self.review_changed {
            self.write_snapshot();
            return;
        }
        self.time += DT;
        let inp = self.read_input();
        if !self.spawned {
            self.write_snapshot();
            return;
        }
        for person in &mut self.people {
            if person.active {
                if let Some(wound) = &mut person.wound {
                    wound.step(DT);
                    person.health = person.health.min(wound.vitality());
                }
            }
        }
        let physics_updated = self.chunks_dirty;
        if physics_updated {
            // Insert replacement colliders into Rapier's queries before moving the capsule.
            self.step_physics();
            self.chunks_dirty = false;
            self.unstick_player();
        }
        if inp.switch {
            self.era_switch();
        }
        self.update_era_blend();
        let previous_target = self.crowd_target;
        self.read_crowd_target();
        self.player_update(&inp);
        self.street_update();
        self.crowd_update(self.crowd_target < previous_target);
        self.actors_update();
        self.animate_people();

        if !physics_updated {
            self.step_physics();
        }
        self.props_update();
        self.after_physics();
        self.camera_update(&inp);
        if inp.shoot && !self.cam.flying && self.people[0].mode == Mode::Anim && self.pl.shoot_cd <= 0.0 {
            self.do_shoot();
        }
        self.finish_people();
        self.write_snapshot();
    }

    fn step_physics(&mut self) {
        // physics: the ragdoll motors run per substep, behaviours once per tick
        let mut any = false;
        for ri in 0..MAX_RAG {
            if self.rags[ri].active {
                any = true;
                self.ragdoll_think(ri, DT);
            }
        }
        let sub = if any { 2 } else { 1 };
        let h = DT / sub as f32;
        for _ in 0..sub {
            for ri in 0..MAX_RAG {
                if self.rags[ri].active {
                    self.ragdoll_control(ri, h);
                }
            }
            self.phys.step(h);
        }
        for ri in 0..MAX_RAG {
            if self.rags[ri].active {
                self.ragdoll_post(ri);
            }
        }
    }

    fn read_crowd_target(&mut self) {
        self.crowd_target = self.input[ct::inp::CROWD].clamp(0, MAX_CROWD as i32) as usize;
    }

    pub(crate) fn update_era_blend(&mut self) {
        self.transition_t += DT;
        let step = DT / 0.9;
        if self.era_prog < self.era_goal {
            self.era_prog = (self.era_prog + step).min(self.era_goal);
        } else if self.era_prog > self.era_goal {
            self.era_prog = (self.era_prog - step).max(self.era_goal);
        }
        if (self.era_prog - self.era_goal).abs() < 1e-6 {
            // the old era has faded out: release its people
            for i in 1..MAX_PEOPLE {
                if self.people[i].active && self.people[i].leaving {
                    self.deactivate_person(i);
                }
            }
        }
    }

    pub fn era_blend(&self) -> f32 {
        smoothstep(0.0, 1.0, self.era_prog)
    }

    pub(crate) fn era_switch(&mut self) {
        self.era = if self.era == 1 { 2 } else { 1 };
        self.era_goal = if self.era == 2 { 1.0 } else { 0.0 };
        self.transition_t = 0.0;
        let at = self.people[0].pos;
        self.emit(ct::event::ERA_SWITCH as u32, at, 1.0);
        for i in 1..MAX_PEOPLE {
            if self.people[i].active {
                self.people[i].leaving = self.people[i].actor.is_none() && self.people[i].era as u32 != self.era;
            }
        }
        // the player's own ragdoll follows the player into the new era
        let pr = self.people[0].rag;
        self.people[0].era = self.era as u8;
        if self.people[0].mode == Mode::Ragdoll && pr != NO_RAG {
            let h = self.rags[pr].handles;
            let g = rag_groups(pr, self.era);
            for &b in BODY_BONES.iter() {
                let cols: [Option<rapier3d::prelude::ColliderHandle>; 2] = {
                    let body = &self.phys.bodies[h[b]];
                    let c = body.colliders();
                    [c.first().copied(), c.get(1).copied()]
                };
                for c in cols.into_iter().flatten() {
                    if let Some(col) = self.phys.colliders.get_mut(c) {
                        col.set_collision_groups(g);
                    }
                }
            }
        }
        self.unstick_player();
    }

    /// Housekeeping that needs the post-physics state: player tracks its ragdoll, corpse timers.
    fn after_physics(&mut self) {
        let pr = self.people[0].rag;
        if self.people[0].mode == Mode::Ragdoll && pr != NO_RAG {
            let pel = self.people[0].parts[bone::PELVIS];
            self.people[0].pos = V3::new(pel.p.x, self.rags[pr].ground_y, pel.p.z);
        }
        for i in 1..MAX_PEOPLE {
            let p = &mut self.people[i];
            if p.active && p.mode == Mode::Corpse {
                p.ttl -= DT;
                if p.ttl <= 0.0 {
                    p.active = false;
                    self.stats.recycles += 1;
                }
            }
        }
    }

    /// Kinematic poses for everyone who is not a ragdoll.
    fn animate_people(&mut self) {
        for i in 0..MAX_PEOPLE {
            let p = &mut self.people[i];
            if !p.active {
                continue;
            }
            p.age += DT;
            if p.mode == Mode::Anim {
                p.prev_parts = p.parts;
                let player = p.is_player;
                let air = if player && !self.pl.grounded { 1.0 } else { 0.0 };
                let crouch = if player && self.pl.crouched { 1.0 } else { 0.0 };
                let look = if player { self.pl.look_at } else { p.attention() };
                let recoil = if player && self.pl.recoil_left > 0.0 {
                    let t = 1.0 - self.pl.recoil_left / RECOIL_SECONDS;
                    smoothstep(0.0, 0.13, t) * (1.0 - smoothstep(0.13, 1.0, t))
                } else { 0.0 };
                Self::animate_person(&self.clips, p, air, crouch, look, self.time, recoil);
            } else if p.mode == Mode::Ragdoll {
                p.prev_parts = p.parts;
            }
        }
    }

    fn animate_person(bank: &crate::mocap::ClipBank, p: &mut Person, air: f32, crouch: f32, look: Option<V3>, time: f32, recoil: f32) {
        let inp = AnimIn {
            pos: p.pos,
            yaw: p.yaw,
            speed: p.speed,
            crouch,
            air,
            look_at: look,
            yaw_rate: p.yaw_rate,
            alarm: p.alarm,
        };
        animate(&p.dims, &mut p.anim, &inp, DT, &mut p.pose);
        let activity = p.activity();
        if let Some(id) = activity {
            crate::actors::fallback_activity(id, &p.dims, p.age, &mut p.pose);
        }
        crate::mocap::pose(bank, &mut p.mocap, &p.dims, &inp, DT, activity, &mut p.pose);
        if !p.is_player && p.age > 0.0 {
            p.pose.local[bone::TORSO] *= qz(p.life.posture * 0.5);
            if let Some((clip, weight)) = p.life.gesture(time) {
                crate::mocap::gesture(bank, &p.mocap, clip, p.age, weight, &p.dims, &mut p.pose);
            }
        }
        if let Some(wound) = p.wound { wound.animate(&mut p.pose); }
        if recoil > 0.0 { crate::wound::recoil(&mut p.pose, recoil); }
        let mut out = [Xf::ID; NB];
        fk(&p.dims, p.pose.root_pos, p.pose.root_rot, &p.pose.local, &mut out);
        if p.blend_t > 0.0 {
            let s = smoothstep(0.0, 1.0, 1.0 - p.blend_t / 0.4);
            for b in 0..NB {
                out[b] = Xf { p: p.blend_from[b].p.lerp(out[b].p, s), q: p.blend_from[b].q.slerp(out[b].q, s) };
            }
            p.blend_t -= DT;
        }
        p.parts = out;
    }

    /// Accessory transforms for every visible person, after parts are final.
    fn finish_people(&mut self) {
        for i in 0..MAX_PEOPLE {
            let p = &mut self.people[i];
            if !p.active || p.accessory == Accessory::None {
                continue;
            }
            let (x, s, m) = accessory_xf(&p.dims, p.accessory, &p.parts[bone::HEAD], &p.parts[bone::TORSO]);
            p.acc = x;
            p.acc_scale = s;
            p.acc_mesh = m;
        }
    }

    pub fn snapshot(&self) -> &[u32] {
        &self.snap
    }

    fn write_snapshot(&mut self) {
        use ct::{h, i};
        let hd = ct::SNAP_HEADER_WORDS;
        let mut n = 0usize;
        let cap = ct::MAX_DYNAMIC;
        let era_mask_player = ct::era::BOTH as u32;
        let (mut npeople, mut nrag) = (0u32, 0u32);
        {
            let snap = &mut self.snap;
            let put = |snap: &mut [u32], n: &mut usize, xf: &Xf, mesh: u32, scale: V3, flags: u32, entity: u32, tint: u32, emis: f32, material: u32| {
                if *n >= cap {
                    return;
                }
                let o = hd + *n * ct::INSTANCE_WORDS;
                let w = &mut snap[o..o + ct::INSTANCE_WORDS];
                w[i::POS] = xf.p.x.to_bits();
                w[i::POS + 1] = xf.p.y.to_bits();
                w[i::POS + 2] = xf.p.z.to_bits();
                w[i::MESH] = mesh;
                w[i::ROT] = xf.q.x.to_bits();
                w[i::ROT + 1] = xf.q.y.to_bits();
                w[i::ROT + 2] = xf.q.z.to_bits();
                w[i::ROT + 3] = xf.q.w.to_bits();
                w[i::SCALE] = scale.x.to_bits();
                w[i::SCALE + 1] = scale.y.to_bits();
                w[i::SCALE + 2] = scale.z.to_bits();
                w[i::FLAGS] = flags;
                w[i::ENTITY] = entity;
                w[i::TINT] = tint;
                w[i::EMISSIVE] = emis.to_bits();
                w[i::MATERIAL] = material;
                *n += 1;
            };
            for pi in 0..MAX_PEOPLE {
                let p = &mut self.people[pi];
                if !p.active {
                    continue;
                }
                if pi != 0 {
                    npeople += 1;
                }
                if p.mode == Mode::Ragdoll {
                    nrag += 1;
                }
                let era_mask = if p.is_player { era_mask_player } else { p.actor.map_or(p.era, |actor| actor.era_mask) as u32 };
                let mut flags = era_mask | (ct::flag::CAST_SHADOW | ct::flag::PERSON) as u32;
                if p.no_interp > 0 || self.review_changed {
                    flags |= ct::flag::NO_INTERPOLATE as u32;
                    p.no_interp = p.no_interp.saturating_sub(1);
                }
                let base = 1 + pi as u32 * 32;
                for b in 0..NB {
                    put(snap, &mut n, &p.parts[b], p.dims.mesh[b], p.dims.scale[b], flags | if b == bone::PELVIS { (p.look as u32) << ct::LOOK_SHIFT } else { 0 }, base + b as u32, p.tint[b], p.emis[b], p.mat[b]);
                }
                if p.accessory != Accessory::None {
                    put(snap, &mut n, &p.acc, p.acc_mesh, p.acc_scale, flags, base + NB as u32, p.tint[NB], p.emis[NB], p.mat[NB]);
                }
            }
            for k in 0..self.props.len() {
                let pr = &mut self.props[k];
                if !pr.active {
                    continue;
                }
                let xf = match self.phys.bodies.get(pr.handle) {
                    Some(b) => Xf { p: b.translation(), q: *b.rotation() },
                    None => continue,
                };
                let mut flags = pr.era as u32 | ct::flag::CAST_SHADOW as u32;
                if pr.no_interp > 0 {
                    flags |= ct::flag::NO_INTERPOLATE as u32;
                    pr.no_interp -= 1;
                }
                put(snap, &mut n, &xf, pr.mesh, pr.scale, flags, 0x1_0000 + k as u32, pr.tint, pr.emis, pr.mat);
            }
        }
        let pp = self.people[0].pos;
        let s = &mut self.snap;
        s[h::TICK] = self.tick;
        s[h::COUNT] = n as u32;
        s[h::TIME] = self.time.to_bits();
        let (era, blend, eye, yaw, pitch) = match self.review {
            Some(r) => (r.era, if r.era as usize == ct::era::FUTURE { 1.0 } else { 0.0 }, r.eye, r.yaw, r.pitch),
            None => (self.era, smoothstep(0.0, 1.0, self.era_prog), self.cam.eye, self.cam.yaw, self.cam.pitch),
        };
        s[h::ERA] = era;
        s[h::ERA_BLEND] = blend.to_bits();
        s[h::PLAYER_POS] = pp.x.to_bits();
        s[h::PLAYER_POS + 1] = pp.y.to_bits();
        s[h::PLAYER_POS + 2] = pp.z.to_bits();
        s[h::PLAYER_YAW] = self.people[0].yaw.to_bits();
        s[h::CAM_POS] = eye.x.to_bits();
        s[h::CAM_POS + 1] = eye.y.to_bits();
        s[h::CAM_POS + 2] = eye.z.to_bits();
        s[h::CAM_YAW] = yaw.to_bits();
        s[h::CAM_PITCH] = pitch.to_bits();
        s[h::CAM_FOV] = self.cam.fov.to_bits();
        // STEP_MS belongs to the worker; leave it alone
        s[h::PEOPLE] = npeople;
        s[h::RAGDOLLS] = nrag;
        s[h::BODIES] = self.phys.bodies.len() as u32;
        s[h::EVENT_COUNT] = self.nev as u32;
        self.review_changed = false;
        for e in 0..ct::MAX_EVENTS {
            for k in 0..ct::EVENT_WORDS {
                s[h::EVENTS + e * ct::EVENT_WORDS + k] = if e < self.nev { self.events[e][k] } else { 0 };
            }
        }
    }
}

impl Person {
    /// Look target for AI people, stored by the crowd update (world point).
    pub fn ai_look(&self) -> Option<V3> {
        if self.ai.look_active {
            Some(self.ai.look_pos)
        } else {
            None
        }
    }
}
