//! Support for explicitly spawned dynamic props. The approval block authors its own dressing.
use crate::contract::mesh;
use crate::phys::prop_groups;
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
