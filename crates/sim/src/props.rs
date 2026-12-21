//! A few dynamic props near the spawn point: crates, bins and cones, separate sets for each era.
use crate::contract::{material as mat, mesh};
use crate::phys::*;
use crate::ragdoll::TAG_PROP;
use crate::sim::Sim;
use crate::util::*;
use rapier3d::prelude::*;

pub const MAX_PROPS: usize = 48;

pub struct Prop {
    pub active: bool,
    pub kind: u8,
    pub era: u8,
    pub handle: RigidBodyHandle,
    pub scale: V3,
    pub mesh: u32,
    pub tint: u32,
    pub mat: u32,
    pub emis: f32,
    pub no_interp: u8,
    pub home: V3,
}

impl Prop {
    pub fn empty() -> Prop {
        Prop {
            active: false,
            kind: 0,
            era: 1,
            handle: RigidBodyHandle::invalid(),
            scale: V3::ONE,
            mesh: 0,
            tint: 0xFFFF_FFFF,
            mat: 0,
            emis: 0.0,
            no_interp: 0,
            home: V3::ZERO,
        }
    }
}

impl Sim {
    /// Scatters props around `center` for both eras. Needs the static colliders to be in the broad phase already.
    pub fn spawn_props(&mut self, center: V3) {
        let per_era = 9;
        for era in [1u32, 2u32] {
            let mut placed = 0;
            let mut tries = 0;
            while placed < per_era && tries < 80 {
                tries += 1;
                let ang = self.rng.range(0.0, 2.0 * PI);
                let r = self.rng.range(3.0, 11.0);
                let x = center.x + ang.cos() * r;
                let z = center.z + ang.sin() * r;
                let kind = (placed % 3) as u8;
                let (half, mass) = match kind {
                    0 => {
                        let s = self.rng.range(0.28, 0.45);
                        (V3::new(s, s, s), 22.0 * (s / 0.35).powi(3))
                    }
                    1 => (V3::new(0.3, 0.45, 0.3), 11.0),
                    _ => (V3::new(0.17, 0.35, 0.17), 3.0),
                };
                let from = V3::new(x, center.y + 6.0, z);
                let g = match self.phys.ground_below(from, 16.0, query_groups(static_bit(era))) {
                    Some(g) => g,
                    None => continue,
                };
                let pos = V3::new(x, g + half.y + 0.02, z);
                let shape: SharedShape = if kind == 0 {
                    SharedShape::cuboid(half.x, half.y, half.z)
                } else {
                    SharedShape::cylinder(half.y, half.x)
                };
                if self.phys.overlaps(
                    Pose::from_translation(pos),
                    shape.as_ref(),
                    query_groups(static_bit(era) | prop_bit(era)),
                ) {
                    continue;
                }
                let (tint, m, emis) = match (kind, era) {
                    (0, 1) => (tint_srgb(0.52, 0.38, 0.22), mat::PAINTED_METAL, 0.0),
                    (0, _) => (tint_srgb(0.15, 0.17, 0.22), mat::PAINTED_METAL, 0.35),
                    (1, 1) => (tint_srgb(0.2, 0.36, 0.24), mat::METAL, 0.0),
                    (1, _) => (tint_srgb(0.75, 0.78, 0.85), mat::METAL, 0.2),
                    (_, 1) => (tint_srgb(0.95, 0.4, 0.08), mat::PAINTED_METAL, 0.0),
                    (_, _) => (tint_srgb(0.95, 0.55, 0.1), mat::NEON, 1.2),
                };
                let builder = if kind == 0 {
                    ColliderBuilder::cuboid(half.x, half.y, half.z)
                } else {
                    ColliderBuilder::cylinder(half.y, half.x)
                };
                let idx = match self.props.iter().position(|p| !p.active) {
                    Some(i) => i,
                    None => return,
                };
                let rb = RigidBodyBuilder::dynamic()
                    .translation(pos)
                    .rotation(V3::new(0.0, self.rng.range(0.0, 3.0), 0.0))
                    .linear_damping(0.15)
                    .angular_damping(0.4)
                    .can_sleep(true)
                    .build();
                let h = self.phys.bodies.insert(rb);
                let col = builder
                    .mass(mass)
                    .friction(0.7)
                    .restitution(0.1)
                    .collision_groups(prop_groups(era))
                    .user_data(TAG_PROP | idx as u128)
                    .build();
                self.phys.colliders.insert_with_parent(col, h, &mut self.phys.bodies);
                let p = &mut self.props[idx];
                p.active = true;
                p.kind = kind;
                p.era = era as u8;
                p.handle = h;
                p.home = pos;
                p.scale = if kind == 0 { half * 2.0 } else { V3::new(half.x * 2.0, half.y * 2.0, half.x * 2.0) };
                p.mesh = if kind == 0 { mesh::BEVEL_BOX as u32 } else { mesh::CYLINDER as u32 };
                p.tint = tint;
                p.mat = m as u32;
                p.emis = emis;
                p.no_interp = 1;
                placed += 1;
            }
        }
    }

    /// Test hook: a dynamic crate of the given era at `pos`.
    pub fn spawn_test_prop(&mut self, era: u32, pos: V3, half: f32) -> Option<usize> {
        let idx = self.props.iter().position(|p| !p.active)?;
        let rb = RigidBodyBuilder::dynamic().translation(pos).can_sleep(true).build();
        let h = self.phys.bodies.insert(rb);
        let col = ColliderBuilder::cuboid(half, half, half)
            .mass(20.0)
            .collision_groups(prop_groups(era))
            .user_data(TAG_PROP | idx as u128)
            .build();
        self.phys.colliders.insert_with_parent(col, h, &mut self.phys.bodies);
        let p = &mut self.props[idx];
        p.active = true;
        p.kind = 0;
        p.era = era as u8;
        p.handle = h;
        p.home = pos;
        p.scale = V3::splat(half * 2.0);
        p.mesh = mesh::BOX as u32;
        p.no_interp = 1;
        Some(idx)
    }

    pub fn prop_position(&self, i: usize) -> V3 {
        self.phys.bodies.get(self.props[i].handle).map_or(V3::ZERO, |b| b.translation())
    }

    pub fn props_update(&mut self) {
        for i in 0..self.props.len() {
            if !self.props[i].active {
                continue;
            }
            let h = self.props[i].handle;
            let home = self.props[i].home;
            if let Some(b) = self.phys.bodies.get_mut(h) {
                let t = b.translation();
                if !finite3(t) || t.y < -20.0 || flat(t - home).length() > 400.0 {
                    b.set_translation(home, true);
                    b.set_linvel(V3::ZERO, true);
                    b.set_angvel(V3::ZERO, true);
                    self.props[i].no_interp = 1;
                }
            }
        }
    }

    /// Pushes a prop: impulse (N s) at a world point.
    pub fn prop_impulse(&mut self, i: usize, imp: V3, point: V3) {
        if let Some(b) = self.phys.bodies.get_mut(self.props[i].handle) {
            let m = b.mass();
            let cap = 9.0 * m;
            let l = imp.length();
            let imp = if l > cap { imp * (cap / l) } else { imp };
            b.apply_impulse_at_point(imp, point, true);
        }
    }
}
