//! Procedural locomotion. Feet follow a planted-foot trajectory (stance foot moves backwards at exactly the body speed, so
//! it does not slide), the legs are solved with two-bone IK, and the pelvis height falls out of the stance leg reach.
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
    let duty = lerp(0.62, 0.42, run_t);
    let l = ((0.40 + 0.36 * sp).min(1.2)) * ds;
    if sp > 0.05 {
        st.phase = (st.phase + sp * duty / l * dt).fract();
    }

    let yaw = inp.yaw;
    let fwd = fwd_of_yaw(yaw);
    let right = right_of_yaw(yaw);
    let ry = qy(yaw);
    let ground = inp.pos.y;
    let lat = d.hip_x * 1.05;
    let lift = (0.05 + 0.08 * run_t) * ds;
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
        ly[i] = fy * moving;
        code[i] = c;
        w[i] = if u < duty { (PI * u / duty).sin() } else { 0.0 };
        st.planted[i] = st.prev_u[i] > u + 0.5 || (st.prev_u[i] < duty && u >= duty && false);
        st.prev_u[i] = u;
        if moving < 0.3 {
            st.planted[i] = false;
        }
    }

    // pelvis height: the most extended stance leg limits it; only 45% of the pendulum motion is kept (the knees give).
    let r_full = d.leg_len * 0.985;
    let crouch_drop = st.crouch * 0.34 * d.leg_len;
    let e = 0.5 * l * moving;
    let y_end = (r_full * r_full - e * e - lat * lat).max(0.04).sqrt();
    let mut y_hip = r_full;
    let mut any_stance = false;
    for i in 0..2 {
        if code[i] < 1.0 {
            let fx = f[i];
            let y_inv = (r_full * r_full - fx * fx - lat * lat).max(0.04).sqrt();
            let y = lerp(y_end, y_inv, 0.45);
            if !any_stance || y < y_hip {
                y_hip = y;
            }
            any_stance = true;
        }
    }
    if !any_stance {
        y_hip = lerp(r_full, y_end, 0.7) + 0.02;
    }
    y_hip = lerp(r_full, y_hip, moving) - crouch_drop - air * 0.0;
    if st.hip_y < 0.0 {
        st.hip_y = y_hip;
    }
    st.hip_y = damp(st.hip_y, y_hip, 28.0, dt);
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
    let pelvis_pos = V3::new(
        inp.pos.x + right.x * (sway + idle_sway),
        ground + d.foot_h + hip_h + d.pelvis_h * 0.3,
        inp.pos.z + right.z * (sway + idle_sway),
    );
    out.root_pos = pelvis_pos;
    out.root_rot = pelvis_rot;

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
    let twist = -yaw_swing * 1.6 + 0.3 * st.look_yaw;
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

    // legs
    let hip_pos_l = pelvis_pos + pelvis_rot * d.off[bone::ULEG_L];
    let hip_pos_r = pelvis_pos + pelvis_rot * d.off[bone::ULEG_R];
    let hips = [hip_pos_l, hip_pos_r];
    let mut w_thigh = [Q::IDENTITY; 2];
    for i in 0..2 {
        let sgn = if i == 0 { -1.0 } else { 1.0 };
        let tuck = air * 0.12;
        let target = V3::new(inp.pos.x, ground, inp.pos.z)
            + right * (sgn * lat)
            + fwd * (f[i] + tuck * (1.0 - 2.0 * i as f32) * 0.0)
            + V3::Y * (d.foot_h + ly[i] + air * (0.16 + 0.1 * i as f32));
        let target = target + fwd * (air * 0.1 * (if i == 0 { 1.0 } else { -1.0 }));
        out.ankle[i] = target;
        let (td, sd) = two_bone(hips[i], target, d.ul, d.ll, fwd);
        let qt = bone_rot(td, fwd);
        let qs = bone_rot(sd, fwd);
        let pitch = if moving > 0.05 { foot_pitch(code[i]) * moving } else { 0.0 } - air * 0.5;
        let qf = (ry * qx(pitch)).normalize();
        w_thigh[i] = qt;
        out.local[bone::ULEG_L + i] = (pelvis_rot.conjugate() * qt).normalize();
        out.local[bone::LLEG_L + i] = (qt.conjugate() * qs).normalize();
        out.local[bone::FOOT_L + i] = (qs.conjugate() * qf).normalize();
    }
    let _ = w_thigh;
}
