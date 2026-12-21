//! One person (or the player): look, kinematic state, behaviour state. Slot 0 is always the player.
use crate::anim::*;
use crate::contract::material as mat;
use crate::rig::*;
use crate::util::*;

pub const MAX_CROWD: usize = 300;
// A crossfade can retain up to 200 walkers from the previous era.
pub const MAX_PEOPLE: usize = 501;

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum Mode {
    Anim,
    Ragdoll,
    /// Frozen pose of a body whose physics was released (dead bodies stay visible for a while).
    Corpse,
}

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum Beh {
    Walk,
    Pause,
    Stare,
    Flee,
}

#[derive(Copy, Clone, PartialEq, Eq, Debug)]
pub enum Outcome {
    None,
    /// Staggered and kept its feet.
    Recovered,
    /// Fell, then got up again.
    GotUp,
    Dead,
}

pub struct Ai {
    pub beh: Beh,
    pub from: u32,
    pub to: u32,
    pub from_gen: u32,
    pub to_gen: u32,
    pub s: f32,
    pub len: f32,
    pub lane: f32,
    pub lane_base: f32,
    pub timer: f32,
    pub walk_speed: f32,
    pub run_speed: f32,
    pub speed_cur: f32,
    pub curious: bool,
    pub threat: V3,
    pub path_offset: V3,
    pub dir: V3,
    pub screamed: bool,
    pub look_active: bool,
    pub look_pos: V3,
}

pub struct Person {
    pub active: bool,
    pub era: u8,
    pub is_player: bool,
    pub leaving: bool,
    pub dims: Dims,
    pub accessory: Accessory,
    pub look: u8,
    pub tint: [u32; NPARTS],
    pub mat: [u32; NPARTS],
    pub emis: [f32; NPARTS],
    pub pos: V3,
    pub yaw: f32,
    pub yaw_rate: f32,
    pub speed: f32,
    pub anim: AnimState,
    pub mocap: crate::mocap::MocapState,
    pub actor: Option<crate::actors::ActorHome>,
    pub life: crate::street::Life,
    pub pose: PoseOut,
    pub parts: [Xf; NB],
    pub prev_parts: [Xf; NB],
    pub acc: Xf,
    pub acc_scale: V3,
    pub acc_mesh: u32,
    pub mode: Mode,
    pub rag: usize,
    pub health: f32,
    pub wound: Option<crate::wound::Wound>,
    pub outcome: Outcome,
    pub ttl: f32,
    pub ai: Ai,
    pub tier: u8,
    pub no_interp: u8,
    pub blend_t: f32,
    pub blend_from: [Xf; NB],
    pub alarm: f32,
    pub age: f32,
}

pub const NO_RAG: usize = usize::MAX;

impl Person {
    pub fn empty() -> Person {
        Person {
            active: false,
            era: 1,
            is_player: false,
            leaving: false,
            dims: Dims::new(1.75, 1.0),
            accessory: Accessory::None,
            look: 1,
            tint: [0xFFFF_FFFF; NPARTS],
            mat: [mat::CLOTH as u32; NPARTS],
            emis: [0.0; NPARTS],
            pos: V3::ZERO,
            yaw: 0.0,
            yaw_rate: 0.0,
            speed: 0.0,
            anim: AnimState::new(0.0),
            mocap: crate::mocap::MocapState::new(0),
            actor: None,
            life: crate::street::Life::new(0),
            pose: PoseOut::new(),
            parts: [Xf::ID; NB],
            prev_parts: [Xf::ID; NB],
            acc: Xf::ID,
            acc_scale: V3::ONE,
            acc_mesh: 0,
            mode: Mode::Anim,
            rag: NO_RAG,
            health: 100.0,
            wound: None,
            outcome: Outcome::None,
            ttl: 0.0,
            ai: Ai {
                beh: Beh::Walk,
                from: u32::MAX,
                to: u32::MAX,
                from_gen: 0,
                to_gen: 0,
                s: 0.0,
                len: 1.0,
                lane: 0.0,
                lane_base: 0.0,
                timer: 0.0,
                walk_speed: 1.3,
                run_speed: 4.8,
                speed_cur: 0.0,
                curious: false,
                threat: V3::ZERO,
                path_offset: V3::ZERO,
                dir: V3::new(0.0, 0.0, -1.0),
                screamed: false,
                look_active: false,
                look_pos: V3::ZERO,
            },
            tier: 1,
            no_interp: 0,
            blend_t: 0.0,
            blend_from: [Xf::ID; NB],
            alarm: 0.0,
            age: 0.0,
        }
    }

    /// Rolls a new appearance for `era`. The player always gets the same hero look.
    pub fn roll_look(&mut self, rng: &mut Rng, era: u8, player: bool) {
        let (h, build) = if player {
            (1.80, 1.0)
        } else {
            // two overlapping bumps give a natural spread of heights across 1.55 - 1.95
            let h = 1.55 + 0.4 * (rng.f() + rng.f()) * 0.5;
            (h, rng.range(0.85, 1.2))
        };
        self.dims = Dims::new(h, build);
        // Use a separate sample so changing the look does not alter the person's gait or palette.
        let mut look_rng = rng.clone();
        self.mocap = crate::mocap::MocapState::new(look_rng.u32());
        self.life = crate::street::Life::new(look_rng.u32() as u64);
        self.look = if player { 1 } else { 2 + look_rng.below(254) as u8 };
        const SKIN: [[f32; 3]; 6] = [
            [0.95, 0.76, 0.62],
            [0.87, 0.66, 0.50],
            [0.74, 0.54, 0.40],
            [0.60, 0.42, 0.30],
            [0.45, 0.31, 0.22],
            [0.33, 0.22, 0.16],
        ];
        const PRESENT: [[f32; 3]; 12] = [
            [0.20, 0.28, 0.45],
            [0.55, 0.20, 0.18],
            [0.15, 0.15, 0.17],
            [0.60, 0.55, 0.42],
            [0.30, 0.40, 0.28],
            [0.75, 0.72, 0.68],
            [0.80, 0.62, 0.20],
            [0.35, 0.30, 0.50],
            [0.45, 0.45, 0.48],
            [0.20, 0.45, 0.50],
            [0.62, 0.34, 0.20],
            [0.12, 0.20, 0.32],
        ];
        const FUTURE: [[f32; 3]; 10] = [
            [0.07, 0.08, 0.11],
            [0.85, 0.88, 0.95],
            [0.10, 0.80, 0.85],
            [0.85, 0.15, 0.55],
            [0.95, 0.72, 0.15],
            [0.18, 0.18, 0.28],
            [0.45, 0.85, 0.60],
            [0.40, 0.32, 0.88],
            [0.30, 0.34, 0.40],
            [0.92, 0.35, 0.18],
        ];
        const HAIR: [[f32; 3]; 6] = [
            [0.08, 0.06, 0.05],
            [0.22, 0.14, 0.08],
            [0.45, 0.30, 0.15],
            [0.80, 0.68, 0.40],
            [0.55, 0.55, 0.58],
            [0.50, 0.12, 0.10],
        ];
        let future = era == 2;
        let pal = |rng: &mut Rng| -> [f32; 3] {
            if future {
                FUTURE[rng.below(FUTURE.len() as u32) as usize]
            } else {
                PRESENT[rng.below(PRESENT.len() as u32) as usize]
            }
        };
        let skin = SKIN[rng.below(6) as usize];
        let (top, bottom, shoes) = if player {
            ([0.55, 0.12, 0.10], [0.10, 0.11, 0.14], [0.08, 0.08, 0.08])
        } else {
            let t = pal(rng);
            let mut b = pal(rng);
            // trousers stay in the darker half of the palette so outfits do not look like clown suits
            b = [b[0] * 0.7, b[1] * 0.7, b[2] * 0.7];
            let s = if rng.chance(0.5) { [0.08, 0.08, 0.09] } else { [0.35, 0.28, 0.2] };
            (t, b, s)
        };
        let jacket = rng.chance(if future { 0.55 } else { 0.35 }) || player;
        let top_mat = if future {
            if jacket { mat::PAINTED_METAL } else { mat::CLOTH }
        } else if jacket {
            mat::LEATHER
        } else {
            mat::CLOTH
        } as u32;
        let leg_mat = if future && rng.chance(0.3) { mat::PAINTED_METAL } else { mat::CLOTH } as u32;
        let skin_t = tint_srgb(skin[0], skin[1], skin[2]);
        for b in 0..NPARTS {
            self.emis[b] = 0.0;
        }
        use crate::rig::bone::*;
        for b in 0..NB {
            let (t, m) = match b {
                HEAD | HAND_L | HAND_R => (skin_t, mat::SKIN as u32),
                PELVIS | ULEG_L | ULEG_R | LLEG_L | LLEG_R => (tint_srgb(bottom[0], bottom[1], bottom[2]), leg_mat),
                FOOT_L | FOOT_R => (tint_srgb(shoes[0], shoes[1], shoes[2]), mat::RUBBER as u32),
                LARM_L | LARM_R if !jacket && rng.chance(0.0) => (skin_t, mat::SKIN as u32),
                _ => (tint_srgb(top[0], top[1], top[2]), top_mat),
            };
            self.tint[b] = t;
            self.mat[b] = m;
        }
        // forearms are bare for some people in t-shirts
        if !jacket && !player && rng.chance(0.5) {
            self.tint[LARM_L] = skin_t;
            self.tint[LARM_R] = skin_t;
            self.mat[LARM_L] = mat::SKIN as u32;
            self.mat[LARM_R] = mat::SKIN as u32;
        }
        self.accessory = match rng.below(5) {
            0 => Accessory::Cap,
            1 => Accessory::Pack,
            2 | 3 => Accessory::Hair,
            _ => Accessory::None,
        };
        if player {
            self.accessory = Accessory::Hair;
        }
        let a = NB;
        match self.accessory {
            Accessory::Hair => {
                let hc = HAIR[rng.below(6) as usize];
                self.tint[a] = tint_srgb(hc[0], hc[1], hc[2]);
                self.mat[a] = mat::CLOTH as u32;
            }
            Accessory::Cap => {
                let c = pal(rng);
                self.tint[a] = tint_srgb(c[0], c[1], c[2]);
                self.mat[a] = mat::CLOTH as u32;
            }
            _ => {
                let c = pal(rng);
                self.tint[a] = tint_srgb(c[0] * 0.8, c[1] * 0.8, c[2] * 0.8);
                self.mat[a] = if future { mat::PAINTED_METAL } else { mat::LEATHER } as u32;
                if future {
                    self.emis[a] = 0.6;
                }
            }
        }
        if future && self.accessory == Accessory::Pack {
            self.mat[a] = mat::NEON as u32;
            self.emis[a] = 1.6;
        }
    }

    pub fn part_count(&self) -> usize {
        if self.accessory == Accessory::None {
            NB
        } else {
            NPARTS
        }
    }
}
