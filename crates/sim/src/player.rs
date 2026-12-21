//! Player: capsule character controller, over-the-shoulder camera with collision, shove and shot.
use crate::contract as ct;
use crate::person::*;
use crate::phys::*;
use crate::ragdoll::*;
use crate::rig::bone::*;
use crate::rig::*;
use crate::anim::AnimState;
use crate::sim::Sim;
use crate::util::*;
use rapier3d::control::{CharacterAutostep, CharacterLength, KinematicCharacterController};
use rapier3d::prelude::*;
use rapier3d::parry::query::ShapeCastOptions;

pub const WALK: f32 = 1.8;
pub const SPRINT: f32 = 5.5;
pub const CROUCH_SPEED: f32 = 1.1;
const CAMERA_DISTANCE: f32 = 2.6;
const CAMERA_SHOULDER: f32 = 0.45;
const CAMERA_HEIGHT: f32 = 1.55;
const CAMERA_FOV: f32 = 50.0;
const AIM_DISTANCE: f32 = 1.3;
const AIM_FOV: f32 = 38.0;
const CAMERA_FOLLOW_RATE: f32 = 10.0;
const AIM_SECONDS: f32 = 0.18;
const MAX_STEP: f32 = 0.36;
pub const RECOIL_SECONDS: f32 = 0.20;
const RADIUS: f32 = 0.3;
const STAND_H: f32 = 1.78;
const CROUCH_H: f32 = 1.25;

pub struct Shapes {
    pub stand: SharedShape,
    pub crouch: SharedShape,
    pub cam_ball: SharedShape,
    pub small_ball: SharedShape,
}
impl Shapes {
    pub fn new() -> Shapes {
        Shapes {
            stand: SharedShape::capsule_y((STAND_H - 2.0 * RADIUS) * 0.5, RADIUS),
            crouch: SharedShape::capsule_y((CROUCH_H - 2.0 * RADIUS) * 0.5, RADIUS),
            cam_ball: SharedShape::ball(0.2),
            small_ball: SharedShape::ball(0.12),
        }
    }
}

pub struct PlayerCtl {
    pub vel: V3,
    pub vy: f32,
    pub grounded: bool,
    pub crouched: bool,
    pub coyote: f32,
    pub jump_buf: f32,
    pub last_safe: V3,
    pub shove_cd: f32,
    pub shoot_cd: f32,
    pub recoil_left: f32,
    pub look_x_prev: i32,
    pub look_y_prev: i32,
    pub look_at: Option<V3>,
    pub aim: bool,
    pub sprinting: bool,
    pub step_phase_prev: [bool; 2],
}
impl PlayerCtl {
    pub fn new() -> PlayerCtl {
        PlayerCtl {
            vel: V3::ZERO,
            vy: 0.0,
            grounded: false,
            crouched: false,
            coyote: 0.0,
            jump_buf: 0.0,
            last_safe: V3::ZERO,
            shove_cd: 0.0,
            shoot_cd: 0.0,
            recoil_left: 0.0,
            look_x_prev: 0,
            look_y_prev: 0,
            look_at: None,
            aim: false,
            sprinting: false,
            step_phase_prev: [false; 2],
        }
    }
}

pub struct Camera {
    pub yaw: f32,
    pub pitch: f32,
    pub fov: f32,
    pub eye: V3,
    pub aim_t: f32,
    pub dist: f32,
    pub shoulder: f32,
    pub head_y: f32,
    pub focus: V3,
    pub flying: bool,
}
impl Camera {
    pub fn new() -> Camera {
        Camera { yaw: 0.0, pitch: -0.15, fov: CAMERA_FOV.to_radians(), eye: V3::ZERO, aim_t: 0.0, dist: CAMERA_DISTANCE, shoulder: CAMERA_SHOULDER, head_y: CAMERA_HEIGHT, focus: V3::ZERO, flying: false }
    }
    pub fn forward(&self) -> V3 {
        let cp = self.pitch.cos();
        V3::new(-self.yaw.sin() * cp, self.pitch.sin(), -self.yaw.cos() * cp)
    }
}

pub struct InputFrame {
    pub mx: f32,
    pub my: f32,
    pub sprint: bool,
    pub aim: bool,
    pub crouch: bool,
    pub jump: bool,
    pub jump_held: bool,
    pub fly: bool,
    pub shove: bool,
    pub shoot: bool,
    pub switch: bool,
    pub ragdoll: bool,
    pub dx: f32,
    pub dy: f32,
}

impl Sim {
    pub(crate) fn read_input(&mut self) -> InputFrame {
        use ct::inp as i;
        let edge = |seen: &mut i32, v: i32| -> bool {
            let d = v.wrapping_sub(*seen);
            *seen = v;
            d != 0
        };
        let mut seen = self.seen;
        let shove = edge(&mut seen[0], self.input[i::PRESSED_SHOVE]);
        let shoot = edge(&mut seen[1], self.input[i::PRESSED_SHOOT]);
        let switch = edge(&mut seen[2], self.input[i::PRESSED_SWITCH]);
        let ragdoll = edge(&mut seen[3], self.input[i::PRESSED_RAGDOLL]);
        let jump = edge(&mut seen[4], self.input[i::PRESSED_JUMP]);
        let fly = edge(&mut seen[5], self.input[i::PRESSED_FLY]);
        self.seen = seen;
        let b = self.input[i::BUTTONS];
        let dx = self.input[i::LOOK_X].wrapping_sub(self.pl.look_x_prev) as f32 * 1.0e-6;
        let dy = self.input[i::LOOK_Y].wrapping_sub(self.pl.look_y_prev) as f32 * 1.0e-6;
        self.pl.look_x_prev = self.input[i::LOOK_X];
        self.pl.look_y_prev = self.input[i::LOOK_Y];
        let mut mx = (self.input[i::MOVE_X] as f32 / 1000.0).clamp(-1.0, 1.0);
        let mut my = (self.input[i::MOVE_Y] as f32 / 1000.0).clamp(-1.0, 1.0);
        let l = (mx * mx + my * my).sqrt();
        if l > 1.0 {
            mx /= l;
            my /= l;
        }
        InputFrame {
            mx,
            my,
            sprint: b & ct::button::SPRINT as i32 != 0,
            aim: b & ct::button::AIM as i32 != 0,
            crouch: b & ct::button::CROUCH as i32 != 0,
            jump,
            jump_held: b & ct::button::JUMP as i32 != 0,
            fly,
            shove,
            shoot,
            switch,
            ragdoll,
            dx: if dx.is_finite() { dx.clamp(-1.0, 1.0) } else { 0.0 },
            dy: if dy.is_finite() { dy.clamp(-1.0, 1.0) } else { 0.0 },
        }
    }

    pub(crate) fn setup_player(&mut self, pos: V3, yaw: f32) {
        let mut rng = Rng::new(0x51_AE_u64);
        let p = &mut self.people[0];
        *p = Person::empty();
        p.roll_look(&mut rng, 1, true);
        p.active = true;
        p.is_player = true;
        p.era = self.era as u8;
        p.pos = pos + V3::Y * 0.02;
        p.yaw = yaw;
        p.no_interp = 1;
        p.anim = AnimState::new(0.5);
        self.pl = PlayerCtl::new();
        self.pl.last_safe = pos;
        self.cam = Camera::new();
        self.cam.yaw = yaw;
        self.cam.pitch = -0.15;
        self.cam.eye = pos + V3::new(0.0, 1.6, 0.0);
        self.cam.dist = CAMERA_DISTANCE;
        self.cam.focus = pos;
        // ground the player and make sure the start is not inside something
        self.unstick_player();
        let pos = self.people[0].pos;
        let g = self.phys.ground_below(pos + V3::new(0.0, 1.0, 0.0), 6.0, query_groups(static_bit(self.era)));
        if let Some(g) = g {
            if g > pos.y - 0.5 {
                self.people[0].pos.y = g + 0.02;
            }
        }
        self.pl.last_safe = self.people[0].pos;
        self.camera_snap();
    }

    fn capsule_center(pos: V3, crouched: bool) -> V3 {
        pos + V3::new(0.0, if crouched { CROUCH_H } else { STAND_H } * 0.5, 0.0)
    }

    pub fn player_free(&self, pos: V3, crouched: bool) -> bool {
        let shape = if crouched { &self.shapes.crouch } else { &self.shapes.stand };
        !self.phys.overlaps(
            Pose::from_translation(Sim::capsule_center(pos, crouched)),
            shape.as_ref(),
            query_groups(static_bit(self.era)),
        )
    }

    /// If the player overlaps the current era's colliders, moves them to the nearest free spot (expanding shells, then the
    /// last known safe position as a last resort). Returns true when the player was moved.
    pub fn unstick_player(&mut self) -> bool {
        let crouched = self.pl.crouched;
        let p0 = self.people[0].pos;
        if self.player_free(p0, crouched) {
            return false;
        }
        let elev: [f32; 5] = [0.0, 0.35, 0.7, 1.05, 1.57];
        let mut found: Option<V3> = None;
        let mut dist = 0.25f32;
        'search: while dist <= 12.0 {
            for (ei, e) in elev.iter().enumerate() {
                let n_az = if ei == 4 { 1 } else { 12 };
                for k in 0..n_az {
                    let az = (k as f32 / n_az as f32) * 2.0 * PI + ei as f32 * 0.3;
                    let c = V3::new(az.cos() * e.cos(), e.sin(), az.sin() * e.cos()) * dist;
                    let cand = p0 + c;
                    if cand.y < -0.01 {
                        continue;
                    }
                    if self.player_free(cand, crouched) {
                        found = Some(cand);
                        break 'search;
                    }
                }
            }
            dist += 0.25;
        }
        let mut dest = match found {
            Some(c) => c,
            None => self.pl.last_safe,
        };
        // drop onto whatever is below
        if let Some(g) = self.phys.ground_below(dest + V3::new(0.0, 0.3, 0.0), 30.0, query_groups(static_bit(self.era))) {
            let cand = V3::new(dest.x, g.max(0.0) + 0.02, dest.z);
            if self.player_free(cand, crouched) {
                dest = cand;
            }
        }
        let p = &mut self.people[0];
        p.pos = dest;
        p.no_interp = 1;
        if p.mode == Mode::Ragdoll && p.rag != NO_RAG {
            let slot = p.rag;
            let displacement = dest - p0;
            let rag = &mut self.rags[slot];
            rag.ground_y += displacement.y;
            for &bone in &BODY_BONES {
                if let Some(body) = self.phys.bodies.get_mut(rag.handles[bone]) {
                    body.set_translation(body.translation() + displacement, true);
                }
            }
            self.sync_ragdoll_parts(slot);
        }
        self.pl.vel = V3::ZERO;
        self.pl.vy = 0.0;
        self.camera_snap();
        true
    }

    pub(crate) fn player_update(&mut self, inp: &InputFrame) {
        let dt = DT;
        self.cam.yaw = wrap_pi(self.cam.yaw + inp.dx);
        self.cam.pitch = (self.cam.pitch + inp.dy).clamp(-1.25, 1.2);
        self.pl.shove_cd = (self.pl.shove_cd - dt).max(0.0);
        self.pl.shoot_cd = (self.pl.shoot_cd - dt).max(0.0);
        self.pl.recoil_left = (self.pl.recoil_left - dt).max(0.0);
        self.pl.look_at = None;

        if inp.fly {
            self.cam.flying = !self.cam.flying;
            if self.cam.flying {
                self.pl.vel = V3::ZERO;
                self.pl.vy = 0.0;
                self.people[0].speed = 0.0;
                self.people[0].yaw_rate = 0.0;
                self.pl.aim = false;
                self.pl.sprinting = false;
            } else {
                self.camera_snap();
            }
        }
        if self.cam.flying {
            return;
        }

        if inp.ragdoll {
            if self.people[0].mode == Mode::Ragdoll {
                let r = self.people[0].rag;
                if r != NO_RAG {
                    self.rags[r].want_getup = true;
                }
            } else if self.people[0].mode == Mode::Anim {
                let heading = self.cam.yaw;
                if let Some(ri) = self.ragdoll_start(0, Cause::Collapse) {
                    self.rags[ri].heading = heading;
                    // keep the momentum of the run
                    let v = self.pl.vel;
                    let h = self.rags[ri].handles;
                    for &b in BODY_BONES.iter() {
                        if let Some(body) = self.phys.bodies.get_mut(h[b]) {
                            body.set_linvel(body.linvel() * 0.5 + v * 0.5, true);
                        }
                    }
                }
            }
        }

        match self.people[0].mode {
            Mode::Ragdoll => {
                let r = self.people[0].rag;
                if r != NO_RAG {
                    let moving = inp.mx.abs() + inp.my.abs() > 0.2 || inp.jump;
                    if moving && self.rags[r].t > 1.0 {
                        self.rags[r].want_getup = true;
                    }
                }
                self.pl.grounded = false;
                return;
            }
            Mode::Corpse => return,
            Mode::Anim => {}
        }
        // back from a ragdoll: the capsule restarts from the pelvis position
        if self.people[0].blend_t > 0.0 && self.pl.vel == V3::ZERO && self.pl.vy == 0.0 {
            self.unstick_player();
        }

        let cam_yaw = self.cam.yaw;
        let fwd = fwd_of_yaw(cam_yaw);
        let right = right_of_yaw(cam_yaw);
        let wish = fwd * inp.my + right * inp.mx;
        let mag = wish.length().min(1.0);
        let dir = if mag > 1e-3 { wish / wish.length() } else { V3::ZERO };

        // crouch: only stand up when there is room
        if inp.crouch {
            self.pl.crouched = true;
        } else if self.pl.crouched {
            let pos = self.people[0].pos;
            if self.player_free(pos, false) {
                self.pl.crouched = false;
            }
        }
        let aim = inp.aim && !self.pl.crouched;
        self.pl.aim = aim;
        let sprint = inp.sprint && !aim && !self.pl.crouched && inp.my > -0.3;
        self.pl.sprinting = sprint;
        let max_speed = if self.pl.crouched {
            CROUCH_SPEED
        } else if sprint {
            SPRINT
        } else if aim {
            1.4
        } else {
            WALK
        };
        let capacity = self.people[0].wound.map_or(1.0, |w| w.walking_speed());
        let target = dir * (max_speed * mag * capacity);
        let cur = self.pl.vel;
        let accel = if target.length() > cur.length() {
            if sprint { SPRINT / 0.45 } else { WALK / 0.25 }
        } else {
            SPRINT / 0.30
        };
        let delta = target - cur;
        let dl = delta.length();
        self.pl.vel = if dl <= accel * dt { target } else { cur + delta / dl * accel * dt };

        // jump with a little buffering and coyote time
        self.pl.jump_buf = if inp.jump { 0.12 } else { (self.pl.jump_buf - dt).max(0.0) };
        self.pl.coyote = if self.pl.grounded { 0.1 } else { (self.pl.coyote - dt).max(0.0) };
        if self.pl.jump_buf > 0.0 && self.pl.coyote > 0.0 && !self.pl.crouched {
            self.pl.vy = 6.4;
            self.pl.jump_buf = 0.0;
            self.pl.coyote = 0.0;
            self.pl.grounded = false;
        }
        self.pl.vy = (self.pl.vy - 22.0 * dt).max(-40.0);

        let pos = self.people[0].pos;
        let crouched = self.pl.crouched;
        let shape = if crouched { &self.shapes.crouch } else { &self.shapes.stand };
        let horizontal = flat(self.pl.vel) * dt;
        let groups = query_groups(static_bit(self.era));
        let mut desired = horizontal + V3::Y * (self.pl.vy * dt);
        if self.pl.grounded && self.pl.vy <= 0.0 && horizontal.length_squared() > 1e-7 {
            let probe = pos + horizontal.normalize_or_zero() * (RADIUS + 0.06) + V3::Y * MAX_STEP;
            if let Some((_, _, normal)) = self.phys.ray(probe, -V3::Y, MAX_STEP + 0.08, groups) {
                if (50.0f32.to_radians().cos()..0.999).contains(&normal.y) {
                    let slope_lift = -horizontal.dot(normal) / normal.y;
                    if slope_lift > 0.0 {
                        desired.y = slope_lift + 0.001;
                    }
                }
            }
        }
        let ctl = KinematicCharacterController {
            up: V3::Y,
            offset: CharacterLength::Absolute(0.02),
            slide: true,
            autostep: Some(CharacterAutostep {
                max_height: CharacterLength::Absolute(MAX_STEP),
                min_width: CharacterLength::Absolute(0.35),
                include_dynamic_bodies: false,
            }),
            max_slope_climb_angle: 50.0f32.to_radians(),
            min_slope_slide_angle: 62.0f32.to_radians(),
            snap_to_ground: if self.pl.vy <= 0.0 { Some(CharacterLength::Absolute(0.3)) } else { None },
            normal_nudge_factor: 1.0e-4,
        };
        let filter = QueryFilter::default().groups(query_groups(static_bit(self.era))).exclude_sensors();
        let qp = self.phys.qp(filter);
        let res = ctl.move_shape(
            dt,
            &qp,
            shape.as_ref(),
            &Pose::from_translation(Sim::capsule_center(pos, crouched)),
            desired,
            |_| {},
        );
        let mut t = res.translation;
        if !finite3(t) {
            t = V3::ZERO;
        }
        let intent = flat(desired);
        let mut grounded = res.grounded;
        if self.pl.grounded && self.pl.vy <= 0.0 && intent.dot(t) < intent.length_squared() * 0.90 {
            // At a curb the rounded capsule can hit the edge normal before Rapier
            // classifies the face as a wall. A raised capsule sweep can clear that edge.
            let center = Sim::capsule_center(pos, crouched);
            let groups = query_groups(static_bit(self.era));
            let rise = self.phys.sweep_ball(center, V3::Y, shape.as_ref(), MAX_STEP, groups);
            if rise > 0.05 {
                let raised = center + V3::Y * (rise - 0.005);
                let horizontal = intent.length();
                let free = self.phys.sweep_ball(raised, intent / horizontal, shape.as_ref(), horizontal, groups);
                if free >= horizontal {
                    let landing = Pose::from_translation(raised + intent);
                    let opts = ShapeCastOptions {
                        max_time_of_impact: rise,
                        target_distance: 0.02,
                        stop_at_penetration: false,
                        compute_impact_geometry_on_penetration: true,
                    };
                    if let Some((_, hit)) = qp.cast_shape(&landing, -V3::Y, shape.as_ref(), opts) {
                        let elevation = rise - 0.005 - hit.time_of_impact;
                        if elevation > 0.015 && hit.normal1.y > 0.30 {
                            t = intent + V3::Y * elevation;
                            grounded = true;
                        }
                    }
                }
            }
        }
        let newpos = pos + t;
        self.pl.grounded = grounded;
        if grounded && self.pl.vy < 0.0 {
            self.pl.vy = 0.0;
        }
        if !grounded && self.pl.vy > 0.0 && t.y < desired.y - 0.02 {
            self.pl.vy = 0.0; // bumped the head
        }
        // never keep speed the walls refused to give
        let eff = V3::new(t.x / dt, 0.0, t.z / dt);
        if eff.length_squared() < self.pl.vel.length_squared() * 0.45 {
            self.pl.vel = eff;
        }
        {
            let p = &mut self.people[0];
            p.pos = newpos;
            let spd = flat(self.pl.vel).length();
            p.speed = spd;
            let target_yaw = if aim || (spd < 0.25 && inp.dx.abs() > 0.005) {
                cam_yaw
            } else if spd > 0.25 {
                yaw_of_dir(self.pl.vel)
            } else {
                p.yaw
            };
            let err = wrap_pi(target_yaw - p.yaw);
            let max = 13.0 * dt;
            let step = err.clamp(-max, max);
            p.yaw = wrap_pi(p.yaw + step);
            p.yaw_rate = step / dt;
        }
        if self.pl.grounded && self.player_free(newpos, crouched) {
            self.pl.last_safe = newpos;
        }
        if aim {
            let tgt = self.cam.eye + self.cam.forward() * 20.0;
            self.pl.look_at = Some(tgt);
        }

        // footsteps: a foot plants
        let p = &self.people[0];
        let planted = p.mocap.footfalls.unwrap_or(p.anim.planted);
        if self.pl.grounded && self.people[0].speed > 0.6 {
            for f in 0..2 {
                if planted[f] {
                    let at = newpos;
                    let s = (self.people[0].speed / SPRINT).min(1.0);
                    self.emit(ct::event::FOOTSTEP as u32, at, s);
                }
            }
        }

        if inp.shove && self.pl.shove_cd <= 0.0 {
            self.do_shove(sprint);
        }
    }

    /// Short cone in front of the player.
    fn do_shove(&mut self, sprint: bool) {
        self.pl.shove_cd = 0.45;
        let origin = self.people[0].pos;
        let dir = fwd_of_yaw(self.cam.yaw);
        self.people[0].yaw = self.cam.yaw;
        let dv = (if sprint { 3.3 } else { 1.3 }) * self.rng.range(0.85, 1.2);
        let range = 1.9;
        let cos_half = 0.5;
        let era = self.era;
        for i in 1..MAX_PEOPLE {
            let p = &self.people[i];
            if !p.active || p.leaving || p.era as u32 != era || p.mode == Mode::Corpse {
                continue;
            }
            let to = p.pos - origin;
            let d = flat(to).length();
            if d > range || d < 1e-3 || to.y.abs() > 1.3 {
                continue;
            }
            if flat(to).dot(dir) / d < cos_half {
                continue;
            }
            let push = (dir * 0.7 + flat(to) / d * 0.3).normalize_or_zero();
            self.shove_person(i, push, dv);
        }
        for k in 0..self.props.len() {
            if !self.props[k].active || self.props[k].era as u32 & era == 0 {
                continue;
            }
            let (pos, ok) = match self.phys.bodies.get(self.props[k].handle) {
                Some(b) => (b.translation(), true),
                None => (V3::ZERO, false),
            };
            if !ok {
                continue;
            }
            let to = pos - origin;
            let d = flat(to).length();
            if d > range + 0.4 || to.y.abs() > 1.5 || d < 1e-3 || flat(to).dot(dir) / d < cos_half {
                continue;
            }
            let m = self.phys.bodies[self.props[k].handle].mass();
            let imp = (dir * 1.0 + V3::Y * 0.25) * (m * (dv + 2.0));
            self.prop_impulse(k, imp, pos + V3::new(0.0, 0.1, 0.0));
        }
        let at = origin + dir * 1.0 + V3::new(0.0, 1.0, 0.0);
        self.emit(ct::event::SHOVE as u32, at, dv);
        self.street_signal(at, 8.0, (dv / 4.5).clamp(0.38, 1.0), crate::street::SignalKind::Shove);
    }

    /// Shoves one person: starts the ragdoll if needed and gives the whole body a velocity change of `dv` m/s along `dir`.
    pub fn shove_person(&mut self, pi: usize, dir: V3, dv: f32) {
        if !self.people[pi].active || self.people[pi].mode == Mode::Corpse {
            return;
        }
        let ri = if self.people[pi].mode == Mode::Ragdoll {
            self.people[pi].rag
        } else {
            match self.ragdoll_start(pi, Cause::Shove) {
                Some(r) => r,
                None => return,
            }
        };
        if ri == NO_RAG {
            return;
        }
        let mut d = flat(dir).normalize_or_zero();
        if d == V3::ZERO {
            d = V3::Z;
        }
        self.rags[ri].heading = self.people[pi].yaw;
        self.ragdoll_shove(ri, d * dv + V3::Y * (0.04 * dv));
        let at = self.people[pi].parts[TORSO].p;
        self.emit(ct::event::IMPACT as u32, at, (dv / 4.0).min(1.5));
    }

    /// Ray from the camera along its view direction.
    pub(crate) fn do_shoot(&mut self) {
        self.pl.shoot_cd = 0.12;
        self.pl.recoil_left = RECOIL_SECONDS;
        let o = self.cam.eye;
        let d = self.cam.forward();
        let max = 90.0;
        let era = self.era;
        let muzzle = self.people[0].pos + V3::new(0.0, 1.4, 0.0) + flat(d).normalize_or_zero() * 0.5;
        self.emit(ct::event::SHOT as u32, muzzle, 1.0);
        self.street_signal(muzzle, 35.0, 1.0, crate::street::SignalKind::Shot);

        let mut groups = static_bit(era) | prop_bit(era);
        for (slot, rag) in self.rags.iter().enumerate() {
            if rag.active && self.people[rag.person].era as u32 == era {
                groups |= G_RAG0 << slot;
            }
        }
        let world_hit = self.phys.ray(o, d, max, query_groups(groups));
        let mut best_t = world_hit.map_or(max, |h| h.0);
        let mut best_person: Option<(usize, usize)> = None;
        for pi in 1..MAX_PEOPLE {
            let p = &self.people[pi];
            if !p.active || p.era as u32 != era || p.mode == Mode::Ragdoll {
                continue;
            }
            // quick sphere reject
            let c = p.pos + V3::new(0.0, p.dims.h * 0.55, 0.0);
            let oc = o - c;
            let bq = oc.dot(d);
            let cq = oc.length_squared() - (p.dims.h * 0.75).powi(2);
            if bq * bq - cq < 0.0 {
                continue;
            }
            for b in 0..NB {
                let xf = p.parts[b];
                let pivot = xf.p - xf.q * p.dims.cen[b];
                let a = pivot + xf.q * p.dims.seg_a[b];
                let bb = pivot + xf.q * p.dims.seg_b[b];
                if let Some(t) = ray_capsule(o, d, a, bb, p.dims.rad[b]) {
                    if t < best_t {
                        best_t = t;
                        best_person = Some((pi, b));
                    }
                }
            }
        }
        let hit = o + d * best_t;
        if let Some((pi, b)) = best_person {
            self.hit_person(pi, b, hit, d);
            return;
        }
        if let Some((_, col, _)) = world_hit {
            let ud = self.phys.colliders.get(col).map_or(0, |c| c.user_data);
            if ud & TAG_RAG != 0 && ud & TAG_PROP == 0 {
                let slot = ((ud >> 8) & 0xFF) as usize;
                let bone = (ud & 0xFF) as usize;
                if slot < MAX_RAG && self.rags[slot].active && self.rags[slot].person != 0 {
                    let pi = self.rags[slot].person;
                    self.hit_person(pi, bone, hit, d);
                    return;
                }
            } else if ud & TAG_PROP != 0 {
                let k = (ud & 0xFFFF) as usize;
                if k < self.props.len() {
                    self.prop_impulse(k, d * crate::wound::SHOT_IMPULSE, hit);
                }
            }
            self.emit(ct::event::IMPACT as u32, hit, 0.6);
        }
    }

    /// A bullet hit bone `bone` of person `pi` at world point `at`, travelling along `dir`.
    pub fn hit_person(&mut self, pi: usize, bone: usize, at: V3, dir: V3) {
        if pi >= self.people.len() || bone >= NB || !finite3(at) || !finite3(dir) || !self.people[pi].active {
            return;
        }
        if self.people[pi].mode == Mode::Corpse {
            self.emit(ct::event::IMPACT as u32, at, 0.5);
            return;
        }
        let was_alive = self.people[pi].health > 0.0;
        let wound = crate::wound::Wound::hit(&self.people[pi], bone, at, self.rng.f());
        if was_alive {
            let p = &mut self.people[pi];
            p.health = (p.health - 1.0).min(wound.vitality());
            p.wound = Some(wound);
        }
        if let Some(ri) = self.ragdoll_start(pi, Cause::Shot) {
            let rag = &mut self.rags[ri];
            if was_alive {
                rag.wound = bone;
                rag.state = if wound.course == crate::wound::Course::Slack { RState::Dead } else { RState::Injured };
                rag.t = 0.0;
                rag.support = 0.0;
                rag.upright = 0.0;
            }
            self.ragdoll_impulse_at(ri, bone, at, dir.normalize_or_zero() * crate::wound::SHOT_IMPULSE);
        }
        self.emit(ct::event::IMPACT as u32, at, 1.0);
        if was_alive && wound.course != crate::wound::Course::Slack {
            self.speak(at, ct::bark::HURT, false);
        }
        self.street_signal(at, 12.0, 0.75, crate::street::SignalKind::Fall);
    }

    /// Camera result for this tick, collision tested.
    pub(crate) fn camera_update(&mut self, inp: &InputFrame) {
        let dt = DT;
        if self.cam.flying {
            let direction = self.cam.forward() * inp.my + right_of_yaw(self.cam.yaw) * inp.mx
                + V3::Y * (i32::from(inp.jump_held) - i32::from(inp.crouch)) as f32;
            let speed = if inp.sprint { 25.0 } else { 7.0 };
            self.cam.eye += direction.clamp_length_max(1.0) * speed * dt;
            self.cam.fov = damp(self.cam.fov, CAMERA_FOV.to_radians(), 7.0, dt);
            return;
        }
        let ragdolled = self.people[0].mode == Mode::Ragdoll;
        let a = &mut self.cam;
        let aim_direction = if self.pl.aim && !ragdolled { 1.0 } else { -1.0 };
        a.aim_t = (a.aim_t + aim_direction * dt / AIM_SECONDS).clamp(0.0, 1.0);
        let t = smoothstep(0.0, 1.0, a.aim_t);
        let sprint_t = if self.pl.sprinting { smoothstep(2.0, SPRINT, self.people[0].speed) } else { 0.0 };
        let fov_t = lerp(CAMERA_FOV.to_radians(), AIM_FOV.to_radians(), t) + 3.0f32.to_radians() * sprint_t * (1.0 - t);
        a.fov = fov_t;
        let sway = 0.010 * (self.time * 1.7).sin() * (1.0 - t);
        let shoulder_t = CAMERA_SHOULDER;
        a.shoulder = damp(a.shoulder, shoulder_t, 10.0, dt);
        let head_t = if self.pl.crouched { 1.1 } else { CAMERA_HEIGHT };
        a.head_y = damp(a.head_y, head_t, 9.0, dt);
        let yaw = a.yaw;
        let origin = if ragdolled {
            let pel = self.people[0].parts[PELVIS].p;
            // smoothed follow of the falling body, stays a free point because it is a body position
            a.focus = if a.focus.length_squared() == 0.0 { pel } else { a.focus.lerp(pel, 1.0 - (-6.0 * dt).exp()) };
            a.focus + V3::new(0.0, 0.5, 0.0)
        } else {
            let p = self.people[0].pos;
            a.focus = a.focus.lerp(p, 1.0 - (-CAMERA_FOLLOW_RATE * dt).exp());
            a.focus + V3::Y * a.head_y
        };
        let groups = query_groups(static_bit(self.era));
        let right = right_of_yaw(yaw);
        let back = -a.forward();
        let sh = a.shoulder + sway;
        let cam_dist = a.dist;
        // origin may be inside the pelvis-follow when ragdolled and the focus lag crossed a wall: pull back to the body
        let mut origin = origin;
        {
            let body = if ragdolled { self.people[0].parts[PELVIS].p }
                else { self.people[0].pos + V3::Y * self.cam.head_y };
            let to = origin - body;
            let l = to.length();
            if l > 1e-3 {
                let free = self.phys.sweep_ball(body, to / l, self.shapes.small_ball.as_ref(), l, groups);
                origin = body + to / l * free;
            }
        }
        let free_r = self.phys.sweep_ball(origin, right, self.shapes.small_ball.as_ref(), sh.max(0.01), groups);
        let pivot = origin + right * if free_r >= sh { sh } else { (free_r - 0.02).max(0.0) };
        let want = lerp(CAMERA_DISTANCE, AIM_DISTANCE, t);
        let free_b = self.phys.sweep_ball(pivot, back, self.shapes.cam_ball.as_ref(), want, groups);
        let a = &mut self.cam;
        let mut d = if t > 0.0 || free_b < cam_dist { free_b } else { damp(cam_dist, want, 8.0, dt) };
        d = d.min(free_b).max(0.0);
        a.dist = d;
        a.eye = pivot + back * d;
    }

    /// Teleports the camera straight to its target (spawns, teleports).
    pub(crate) fn camera_snap(&mut self) {
        if self.cam.flying { return; }
        let p = self.people[0].pos;
        let origin = p + V3::Y * CAMERA_HEIGHT;
        let groups = query_groups(static_bit(self.era));
        let back = -self.cam.forward();
        let want = CAMERA_DISTANCE;
        let free = self.phys.sweep_ball(origin, back, self.shapes.cam_ball.as_ref(), want, groups);
        self.cam.dist = free;
        self.cam.eye = origin + back * free;
        self.cam.focus = p;
    }
}

/// Ray vs capsule (segment a-b, radius r). Returns the entry distance along the unit direction `d`.
pub fn ray_capsule(o: V3, d: V3, a: V3, b: V3, r: f32) -> Option<f32> {
    let ba = b - a;
    let oa = o - a;
    let baba = ba.dot(ba);
    let sphere = |c: V3| -> Option<f32> {
        let oc = o - c;
        let bq = oc.dot(d);
        let cq = oc.dot(oc) - r * r;
        let h = bq * bq - cq;
        if h < 0.0 {
            return None;
        }
        let t = -bq - h.sqrt();
        if t >= 0.0 {
            Some(t)
        } else {
            None
        }
    };
    if baba < 1e-8 {
        return sphere(a);
    }
    let bard = ba.dot(d);
    let baoa = ba.dot(oa);
    let rdoa = d.dot(oa);
    let oaoa = oa.dot(oa);
    let aa = baba - bard * bard;
    let bb = baba * rdoa - baoa * bard;
    let cc = baba * oaoa - baoa * baoa - r * r * baba;
    let h = bb * bb - aa * cc;
    if aa.abs() > 1e-8 && h >= 0.0 {
        let t = (-bb - h.sqrt()) / aa;
        let y = baoa + t * bard;
        if y > 0.0 && y < baba {
            return if t >= 0.0 { Some(t) } else { None };
        }
        let end = if y <= 0.0 { a } else { b };
        return sphere(end);
    }
    // parallel to the axis: only the end caps can be hit
    let (ta, tb) = (sphere(a), sphere(b));
    match (ta, tb) {
        (Some(x), Some(y)) => Some(x.min(y)),
        (x, None) => x,
        (None, y) => y,
    }
}
