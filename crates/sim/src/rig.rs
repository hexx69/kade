//! The humanoid rig. 15 bones, each one is also one mesh part; an optional 16th part (cap / pack / hair) rides on a bone.
//! Every bone frame has its origin at the joint (pivot) and its local -Y pointing down the limb, local -Z pointing forward.
//! The same bone frames are used by the animation, by the rapier ragdoll bodies and by the renderer instances.
use crate::contract::mesh;
use crate::util::*;

pub const NB: usize = 15;
pub const NPARTS: usize = 16;

pub mod bone {
    pub const PELVIS: usize = 0;
    pub const TORSO: usize = 1;
    pub const HEAD: usize = 2;
    pub const UARM_L: usize = 3;
    pub const UARM_R: usize = 4;
    pub const LARM_L: usize = 5;
    pub const LARM_R: usize = 6;
    pub const HAND_L: usize = 7;
    pub const HAND_R: usize = 8;
    pub const ULEG_L: usize = 9;
    pub const ULEG_R: usize = 10;
    pub const LLEG_L: usize = 11;
    pub const LLEG_R: usize = 12;
    pub const FOOT_L: usize = 13;
    pub const FOOT_R: usize = 14;
}
use bone::*;

/// Parent bone of each bone (the pelvis is its own parent). Parents always have a lower index.
pub const PARENT: [usize; NB] = [0, 0, 1, 1, 1, 3, 4, 5, 6, 0, 0, 9, 10, 11, 12];

/// World transform of a part (centre of the mesh, not the pivot).
#[derive(Copy, Clone)]
pub struct Xf {
    pub p: V3,
    pub q: Q,
}
impl Xf {
    pub const ID: Xf = Xf { p: V3::ZERO, q: Q::IDENTITY };
}

pub struct Dims {
    pub h: f32,
    pub build: f32,
    /// Pivot of bone b relative to the pivot of its parent, in the parent's frame.
    pub off: [V3; NB],
    /// Centre of the part relative to its own pivot, in its own frame.
    pub cen: [V3; NB],
    pub scale: [V3; NB],
    pub mesh: [u32; NB],
    /// Hit capsule (segment ends in the bone frame + radius) used for shots on animated people.
    pub seg_a: [V3; NB],
    pub seg_b: [V3; NB],
    pub rad: [f32; NB],
    pub mass: [f32; NB],
    pub ul: f32,
    pub ll: f32,
    pub ua: f32,
    pub la: f32,
    pub hand: f32,
    pub foot_h: f32,
    pub foot_len: f32,
    pub foot_w: f32,
    pub hip_x: f32,
    pub pelvis_h: f32,
    pub pelvis_w: f32,
    pub pelvis_d: f32,
    pub torso_len: f32,
    pub torso_w: f32,
    pub torso_d: f32,
    pub head_h: f32,
    pub head_w: f32,
    pub head_d: f32,
    pub leg_len: f32,
    pub total_mass: f32,
}

impl Dims {
    /// `h` is the standing height in metres (1.55 - 1.95), `build` scales width and depth (0.85 - 1.2).
    pub fn new(h: f32, build: f32) -> Dims {
        let b = build;
        let foot_h = 0.045 * h;
        let ul = 0.235 * h;
        let ll = 0.245 * h;
        let pelvis_h = 0.10 * h;
        let pelvis_w = 0.215 * h * b;
        let pelvis_d = 0.115 * h * (0.9 + 0.1 * b);
        let torso_len = 0.27 * h;
        let torso_w = 0.245 * h * b;
        let torso_d = 0.13 * h * (0.85 + 0.15 * b);
        let head_h = 0.125 * h;
        let head_w = 0.095 * h * (0.95 + 0.05 * b);
        let head_d = 0.115 * h;
        let neck = 0.02 * h;
        let ua = 0.17 * h;
        let la = 0.15 * h;
        let hand = 0.07 * h;
        let r_ua = 0.0285 * h * b.sqrt();
        let r_la = 0.0235 * h * b.sqrt();
        let r_ul = 0.0425 * h * b.sqrt();
        let r_ll = 0.0315 * h * b.sqrt();
        let foot_len = 0.15 * h;
        let foot_w = 0.055 * h * b.sqrt();
        let hip_x = pelvis_w * 0.27;
        let shoulder_x = torso_w * 0.5 + r_ua * 0.35;

        let mut off = [V3::ZERO; NB];
        let mut cen = [V3::ZERO; NB];
        let mut scale = [V3::ONE; NB];
        let mut mesh_ids = [mesh::BOX as u32; NB];
        let mut seg_a = [V3::ZERO; NB];
        let mut seg_b = [V3::ZERO; NB];
        let mut rad = [0.05f32; NB];

        // pelvis
        mesh_ids[PELVIS] = mesh::BEVEL_BOX as u32;
        scale[PELVIS] = v3(pelvis_w, pelvis_h, pelvis_d);
        seg_a[PELVIS] = v3(-pelvis_w * 0.3, 0.0, 0.0);
        seg_b[PELVIS] = v3(pelvis_w * 0.3, 0.0, 0.0);
        rad[PELVIS] = pelvis_h * 0.62;
        // torso (pivot at the base of the spine)
        off[TORSO] = v3(0.0, pelvis_h * 0.45, 0.0);
        cen[TORSO] = v3(0.0, torso_len * 0.5, 0.0);
        mesh_ids[TORSO] = mesh::TORSO as u32;
        scale[TORSO] = v3(torso_w, torso_len, torso_d);
        seg_a[TORSO] = v3(0.0, torso_len * 0.12, 0.0);
        seg_b[TORSO] = v3(0.0, torso_len * 0.88, 0.0);
        rad[TORSO] = torso_w * 0.42;
        // head (pivot at the neck base)
        off[HEAD] = v3(0.0, torso_len, 0.0);
        cen[HEAD] = v3(0.0, neck + head_h * 0.5, 0.0);
        mesh_ids[HEAD] = mesh::HEAD as u32;
        scale[HEAD] = v3(head_w, head_h, head_d);
        seg_a[HEAD] = cen[HEAD];
        seg_b[HEAD] = cen[HEAD];
        rad[HEAD] = head_h * 0.55;
        // arms
        for (side, sgn) in [(0usize, -1.0f32), (1, 1.0)] {
            let ub = UARM_L + side;
            let lb = LARM_L + side;
            let hb = HAND_L + side;
            off[ub] = v3(sgn * shoulder_x, torso_len - 0.05 * h, 0.0);
            off[lb] = v3(0.0, -ua, 0.0);
            off[hb] = v3(0.0, -la, 0.0);
            cen[ub] = v3(0.0, -ua * 0.5, 0.0);
            cen[lb] = v3(0.0, -la * 0.5, 0.0);
            cen[hb] = v3(0.0, -hand * 0.5, 0.0);
            mesh_ids[ub] = mesh::CAPSULE as u32;
            mesh_ids[lb] = mesh::CAPSULE as u32;
            mesh_ids[hb] = mesh::BEVEL_BOX as u32;
            scale[ub] = v3(r_ua * 4.0, ua + r_ua, r_ua * 4.0);
            scale[lb] = v3(r_la * 4.0, la + r_la, r_la * 4.0);
            scale[hb] = v3(0.034 * h, hand, 0.075 * h);
            seg_a[ub] = V3::ZERO;
            seg_b[ub] = v3(0.0, -ua, 0.0);
            rad[ub] = r_ua * 1.1;
            seg_a[lb] = V3::ZERO;
            seg_b[lb] = v3(0.0, -la, 0.0);
            rad[lb] = r_la * 1.1;
            seg_a[hb] = V3::ZERO;
            seg_b[hb] = v3(0.0, -hand, 0.0);
            rad[hb] = 0.035 * h;
        }
        // legs
        for (side, sgn) in [(0usize, -1.0f32), (1, 1.0)] {
            let ub = ULEG_L + side;
            let lb = LLEG_L + side;
            let fb = FOOT_L + side;
            off[ub] = v3(sgn * hip_x, -pelvis_h * 0.3, 0.0);
            off[lb] = v3(0.0, -ul, 0.0);
            off[fb] = v3(0.0, -ll, 0.0);
            cen[ub] = v3(0.0, -ul * 0.5, 0.0);
            cen[lb] = v3(0.0, -ll * 0.5, 0.0);
            cen[fb] = v3(0.0, -foot_h * 0.5, -foot_len * 0.25);
            mesh_ids[ub] = mesh::CAPSULE as u32;
            mesh_ids[lb] = mesh::CAPSULE as u32;
            mesh_ids[fb] = mesh::BEVEL_BOX as u32;
            scale[ub] = v3(r_ul * 4.0, ul + r_ul, r_ul * 4.0);
            scale[lb] = v3(r_ll * 4.0, ll + r_ll, r_ll * 4.0);
            scale[fb] = v3(foot_w, foot_h, foot_len);
            seg_a[ub] = V3::ZERO;
            seg_b[ub] = v3(0.0, -ul, 0.0);
            rad[ub] = r_ul * 1.1;
            seg_a[lb] = V3::ZERO;
            seg_b[lb] = v3(0.0, -ll, 0.0);
            rad[lb] = r_ll * 1.1;
            seg_a[fb] = v3(0.0, -foot_h * 0.5, 0.0);
            seg_b[fb] = v3(0.0, -foot_h * 0.5, -foot_len * 0.55);
            rad[fb] = foot_h * 0.55;
        }

        // Mass fractions of a typical adult, scaled with volume. About 70 kg for 1.75 m, build 1.
        let total = 70.0 * (h / 1.75).powi(3) * b;
        let mut mass = [0.0f32; NB];
        let frac = [
            (PELVIS, 0.14),
            (TORSO, 0.31),
            (HEAD, 0.07),
            (UARM_L, 0.027),
            (UARM_R, 0.027),
            (LARM_L, 0.016),
            (LARM_R, 0.016),
            (HAND_L, 0.006),
            (HAND_R, 0.006),
            (ULEG_L, 0.10),
            (ULEG_R, 0.10),
            (LLEG_L, 0.046),
            (LLEG_R, 0.046),
            (FOOT_L, 0.015),
            (FOOT_R, 0.015),
        ];
        let sum: f32 = frac.iter().map(|f| f.1).sum();
        for (bi, f) in frac {
            mass[bi] = total * f / sum;
        }

        Dims {
            h,
            build,
            off,
            cen,
            scale,
            mesh: mesh_ids,
            seg_a,
            seg_b,
            rad,
            mass,
            ul,
            ll,
            ua,
            la,
            hand,
            foot_h,
            foot_len,
            foot_w,
            hip_x,
            pelvis_h,
            pelvis_w,
            pelvis_d,
            torso_len,
            torso_w,
            torso_d,
            head_h,
            head_w,
            head_d,
            leg_len: ul + ll,
            total_mass: total,
        }
    }

    /// Pelvis centre height above the soles when standing with straight legs.
    pub fn stand_pelvis_y(&self) -> f32 {
        self.foot_h + self.ll + self.ul + self.pelvis_h * 0.3
    }
    /// Top of the head above the soles when standing.
    pub fn stand_top(&self) -> f32 {
        let torso_base = self.stand_pelvis_y() + self.pelvis_h * 0.45;
        torso_base + self.torso_len + self.cen[HEAD].y + self.head_h * 0.5
    }
}

/// Forward kinematics: local rotations -> world transform of every part.
pub fn fk(d: &Dims, root: V3, root_rot: Q, local: &[Q; NB], out: &mut [Xf; NB]) {
    let mut pv = [V3::ZERO; NB];
    let mut rq = [Q::IDENTITY; NB];
    pv[0] = root;
    rq[0] = root_rot;
    for b in 1..NB {
        let p = PARENT[b];
        rq[b] = (rq[p] * local[b]).normalize();
        pv[b] = pv[p] + rq[p] * d.off[b];
    }
    for b in 0..NB {
        out[b] = Xf { p: pv[b] + rq[b] * d.cen[b], q: rq[b] };
    }
}

/// What the 16th part is.
#[derive(Copy, Clone, PartialEq, Eq)]
pub enum Accessory {
    None,
    Cap,
    Pack,
    Hair,
}

/// Transform and size of the accessory part, given the world transform of the bone it is attached to.
pub fn accessory_xf(d: &Dims, kind: Accessory, head: &Xf, torso: &Xf) -> (Xf, V3, u32) {
    match kind {
        Accessory::Cap => {
            let p = head.p + head.q * v3(0.0, d.head_h * 0.36, -d.head_d * 0.04);
            (Xf { p, q: head.q }, v3(d.head_w * 1.06, d.head_h * 0.34, d.head_d * 1.12), mesh::BEVEL_BOX as u32)
        }
        Accessory::Hair => {
            let p = head.p + head.q * v3(0.0, d.head_h * 0.2, d.head_d * 0.07);
            (Xf { p, q: head.q }, v3(d.head_w * 1.04, d.head_h * 0.72, d.head_d * 1.04), mesh::SPHERE as u32)
        }
        _ => {
            let p = torso.p + torso.q * v3(0.0, d.torso_len * 0.0, d.torso_d * 0.5 + d.torso_d * 0.28);
            (Xf { p, q: torso.q }, v3(d.torso_w * 0.78, d.torso_len * 0.78, d.torso_d * 0.56), mesh::BEVEL_BOX as u32)
        }
    }
}
