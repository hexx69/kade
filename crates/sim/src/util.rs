//! Small math helpers and a deterministic RNG. Everything here is allocation free.
use rapier3d::math::{Mat3, Rotation, Vector};

pub type V3 = Vector;
pub type Q = Rotation;

pub const DT: f32 = 1.0 / crate::contract::TICK_HZ as f32;
pub const PI: f32 = std::f32::consts::PI;
pub const G: f32 = 9.81;

#[inline]
pub fn v3(x: f32, y: f32, z: f32) -> V3 {
    V3::new(x, y, z)
}

/// SplitMix64: tiny, fast, and identical on every platform, which keeps runs reproducible for a seed.
#[derive(Clone)]
pub struct Rng(pub u64);

impl Rng {
    pub fn new(seed: u64) -> Self {
        Rng(seed ^ 0x9E37_79B9_7F4A_7C15)
    }
    pub fn u32(&mut self) -> u32 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        ((z ^ (z >> 31)) >> 32) as u32
    }
    /// [0, 1)
    pub fn f(&mut self) -> f32 {
        (self.u32() >> 8) as f32 / 16_777_216.0
    }
    pub fn range(&mut self, a: f32, b: f32) -> f32 {
        a + (b - a) * self.f()
    }
    pub fn chance(&mut self, p: f32) -> bool {
        self.f() < p
    }
    pub fn below(&mut self, n: u32) -> u32 {
        if n == 0 {
            0
        } else {
            self.u32() % n
        }
    }
}

#[inline]
pub fn lerp(a: f32, b: f32, t: f32) -> f32 {
    a + (b - a) * t
}
#[inline]
pub fn smoothstep(e0: f32, e1: f32, x: f32) -> f32 {
    let t = ((x - e0) / (e1 - e0)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
/// Frame-rate independent exponential approach.
#[inline]
pub fn damp(cur: f32, target: f32, rate: f32, dt: f32) -> f32 {
    cur + (target - cur) * (1.0 - (-rate * dt).exp())
}
#[inline]
pub fn wrap_pi(a: f32) -> f32 {
    if (-PI..=PI).contains(&a) {
        a
    } else {
        (a + PI).rem_euclid(2.0 * PI) - PI
    }
}
/// Yaw 0 looks down -Z, positive yaw turns left.
#[inline]
pub fn fwd_of_yaw(yaw: f32) -> V3 {
    V3::new(-yaw.sin(), 0.0, -yaw.cos())
}
#[inline]
pub fn right_of_yaw(yaw: f32) -> V3 {
    V3::new(yaw.cos(), 0.0, -yaw.sin())
}
#[inline]
pub fn yaw_of_dir(d: V3) -> f32 {
    (-d.x).atan2(-d.z)
}
#[inline]
pub fn flat(v: V3) -> V3 {
    V3::new(v.x, 0.0, v.z)
}
#[inline]
pub fn qy(a: f32) -> Q {
    Q::from_rotation_y(a)
}
#[inline]
pub fn qx(a: f32) -> Q {
    Q::from_rotation_x(a)
}
#[inline]
pub fn qz(a: f32) -> Q {
    Q::from_rotation_z(a)
}
/// Euler composition used for joint targets: Y (twist) * X (swing fwd/back) * Z (swing sideways).
#[inline]
pub fn qxyz(x: f32, y: f32, z: f32) -> Q {
    (qy(y) * qx(x) * qz(z)).normalize()
}

/// Rotation vector (axis * angle) of the shortest rotation `q`.
#[inline]
pub fn quat_log(q: Q) -> V3 {
    let q = if q.w < 0.0 { -q } else { q };
    let s = V3::new(q.x, q.y, q.z);
    let sl = s.length();
    if sl < 1e-6 {
        s * 2.0
    } else {
        s * (2.0 * sl.atan2(q.w) / sl)
    }
}
/// Rotation vector that takes orientation `from` to orientation `to`, in the world frame.
#[inline]
pub fn rot_err(from: Q, to: Q) -> V3 {
    quat_log(to * from.conjugate())
}
#[inline]
pub fn ang_vel_between(q0: Q, q1: Q, dt: f32) -> V3 {
    rot_err(q0, q1) / dt
}
#[inline]
pub fn basis_quat(x: V3, y: V3, z: V3) -> Q {
    Q::from_mat3(&Mat3::from_cols(x, y, z)).normalize()
}
#[inline]
pub fn finite3(v: V3) -> bool {
    v.x.is_finite() && v.y.is_finite() && v.z.is_finite()
}
#[inline]
pub fn finiteq(q: Q) -> bool {
    q.x.is_finite() && q.y.is_finite() && q.z.is_finite() && q.w.is_finite()
}
/// sRGB (0..1) to a linear 8-bit channel.
pub fn lin8(c: f32) -> u32 {
    (c.clamp(0.0, 1.0).powf(2.2) * 255.0 + 0.5) as u32
}
/// Packs sRGB colour into the tint word (rgba8 unorm, linear).
pub fn tint_srgb(r: f32, g: f32, b: f32) -> u32 {
    lin8(r) | (lin8(g) << 8) | (lin8(b) << 16) | (255 << 24)
}
