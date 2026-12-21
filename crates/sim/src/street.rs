//! Authored activities are interrupted by short, seeded reactions and then resumed.
use crate::contract::{bark, clip, event};
use crate::person::{Beh, Mode, Person};
use crate::phys::{query_groups, static_bit};
use crate::sim::{Sim, REVIEW_SLOT};
use crate::util::*;

const SIGNALS: usize = 48;
const LOCAL_RADIUS: f32 = 38.0;
const HEARING_HEIGHT: f32 = 1.20;

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum SignalKind {
    Shove,
    Shot,
    Fall,
    Stare,
    Crowd,
    Block,
}

#[derive(Clone, Copy)]
struct Signal {
    incident: u32,
    origin: V3,
    reach: f32,
    strength: f32,
    at: f32,
    kind: SignalKind,
    hops: u8,
}

pub struct Street {
    signals: [Option<Signal>; SIGNALS],
    next: usize,
    incident: u32,
    speaking_until: f32,
}

impl Street {
    pub fn new() -> Self {
        Self {
            signals: [None; SIGNALS],
            next: 0,
            incident: 0,
            speaking_until: 0.0,
        }
    }

    fn push(&mut self, signal: Signal) {
        self.signals[self.next] = Some(signal);
        self.next = (self.next + 1) % SIGNALS;
    }

    fn original(
        &mut self,
        origin: V3,
        reach: f32,
        strength: f32,
        at: f32,
        kind: SignalKind,
    ) -> Signal {
        self.incident = self.incident.wrapping_add(1).max(1);
        Signal {
            incident: self.incident,
            origin,
            reach,
            strength,
            at,
            kind,
            hops: 0,
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Stage {
    Rest,
    Notice,
    Stop,
    Comment,
    Act,
    Discuss,
    Calm,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Action {
    Back,
    Confront,
    Film,
    Help,
    Flee,
}

// Rows weight temper, courage, curiosity and urgency, with a bias last.
const ACTIONS: [(Action, [f32; 5], usize, usize); 5] = [
    (
        Action::Back,
        [-0.20, -0.14, 0.08, 0.22, 0.48],
        clip::SCARED,
        bark::SCARED,
    ),
    (
        Action::Confront,
        [0.80, 0.35, 0.05, -0.75, 0.02],
        clip::ANGRY,
        bark::ANGRY,
    ),
    (
        Action::Film,
        [-0.10, 0.20, 0.75, -0.45, 0.02],
        clip::PHONE,
        bark::CURIOUS,
    ),
    (
        Action::Help,
        [-0.20, 0.70, 0.31, -0.50, 0.08],
        clip::WORK,
        bark::CURIOUS,
    ),
    (
        Action::Flee,
        [-0.05, -0.42, 0.02, 1.55, 0.02],
        clip::FLEE,
        bark::SCARED,
    ),
];

const QUIET: [(usize, f32, f32); 7] = [
    (clip::LOOK_AROUND, 0.9, 1.5),
    (clip::PHONE, 1.9, 3.1),
    (clip::DRINK, 1.1, 1.7),
    (clip::LISTEN, 0.9, 1.9),
    (clip::WAVE, 0.7, 1.35),
    (clip::TALK, 1.2, 2.6),
    (clip::LEAN, 1.1, 2.0),
];

#[derive(Clone)]
pub struct Life {
    pub stage: Stage,
    pub action: Action,
    pub hops: u8,
    pub focus: V3,
    pub small: Option<usize>,
    pub temperament: f32,
    pub courage: f32,
    pub curiosity: f32,
    pub hurry: f32,
    pub posture: f32,
    pub companion: Option<usize>,
    rng: Rng,
    signal: Option<Signal>,
    incident: u32,
    until: f32,
    quiet_until: f32,
    victim_until: f32,
    small_start: f32,
    next_small: f32,
    social: f32,
    original: Beh,
}

impl Life {
    pub fn new(seed: u64) -> Self {
        let mut rng = Rng::new(seed);
        let temperament = rng.f();
        let courage = rng.f();
        let curiosity = rng.f();
        let hurry = rng.f();
        let posture = rng.range(-0.11, 0.11);
        let next_small = rng.range(1.5, 11.0);
        Self {
            stage: Stage::Rest,
            action: Action::Back,
            hops: 0,
            focus: V3::ZERO,
            small: None,
            temperament,
            courage,
            curiosity,
            hurry,
            posture,
            companion: None,
            rng,
            signal: None,
            incident: 0,
            until: 0.0,
            quiet_until: 0.0,
            victim_until: 0.0,
            small_start: 0.0,
            next_small,
            social: 0.0,
            original: Beh::Pause,
        }
    }

    pub fn wary(&self, now: f32) -> bool {
        self.victim_until > now
    }

    pub fn mark_victim(&mut self, now: f32) {
        self.victim_until = now + 180.0;
    }

    pub fn gesture(&self, now: f32) -> Option<(usize, f32)> {
        let id = self.small?;
        let weight =
            smoothstep(0.0, 0.28, now - self.small_start) * smoothstep(0.0, 0.28, self.until - now);
        Some((id, weight))
    }

    pub fn active_clip(&self) -> Option<usize> {
        match self.stage {
            Stage::Rest | Stage::Notice => None,
            Stage::Stop => Some(clip::LOOK_AROUND),
            Stage::Comment | Stage::Discuss => Some(clip::TALK),
            Stage::Act => ACTIONS
                .iter()
                .find(|row| row.0 == self.action)
                .map(|row| row.2),
            Stage::Calm => Some(clip::LISTEN),
        }
    }

    fn choose(&mut self, s: Signal) -> Action {
        let urgency = if s.kind == SignalKind::Shot {
            1.0
        } else {
            s.strength
        };
        let values = [self.temperament, self.courage, self.curiosity, urgency, 1.0];
        let mut best = (Action::Back, f32::NEG_INFINITY);
        for (action, weights, _, _) in ACTIONS {
            let score = weights
                .iter()
                .zip(values)
                .map(|(weight, value)| weight * value)
                .sum::<f32>()
                + self.rng.range(0.0, 0.16);
            if score > best.1 {
                best = (action, score);
            }
        }
        best.0
    }

    fn begin(&mut self, signal: Signal, now: f32, original: Beh) {
        self.stage = Stage::Notice;
        self.incident = signal.incident;
        self.hops = signal.hops;
        self.action = self.choose(signal);
        self.focus = signal.origin;
        self.until = now + self.rng.range(0.065, 0.15);
        self.original = original;
        self.signal = Some(signal);
        self.small = None;
    }

    fn advance(&mut self, now: f32) -> Stage {
        let (next, base, variation) = match self.stage {
            Stage::Rest => return Stage::Rest,
            Stage::Notice => (Stage::Stop, 0.075, 0.10),
            Stage::Stop => (Stage::Comment, 0.085, 0.09),
            Stage::Comment => (Stage::Act, 1.15, 1.5),
            Stage::Act => (Stage::Discuss, 1.30, 2.5),
            Stage::Discuss => (Stage::Calm, 0.80, 1.5),
            Stage::Calm => (Stage::Rest, 0.0, 0.0),
        };
        self.stage = next;
        self.until = now + base + variation * self.rng.f() * (1.1 - 0.3 * self.hurry);
        if next == Stage::Rest {
            self.signal = None;
            self.quiet_until = now + self.rng.range(2.0, 6.0);
            self.next_small = now + self.rng.range(1.5, 7.0);
        }
        next
    }
}

impl Sim {
    pub fn street_signal(&mut self, origin: V3, reach: f32, strength: f32, kind: SignalKind) {
        let signal = self
            .street
            .original(origin, reach, strength, self.time, kind);
        self.street.push(signal);
    }

    pub(crate) fn speak(&mut self, at: V3, kind: usize, scream: bool) {
        const VOICE_RADIUS: f32 = 24.0;
        if self.time < self.street.speaking_until
            || flat(at - self.people[0].pos).length_squared() > VOICE_RADIUS * VOICE_RADIUS
        {
            return;
        }
        self.street.speaking_until = self.time + 2.2;
        if scream {
            self.emit(event::SCREAM as u32, at + V3::Y * HEARING_HEIGHT, 0.8);
        } else {
            self.emit(event::BARK as u32, at + V3::Y * HEARING_HEIGHT, kind as f32);
        }
    }

    fn candidate_signal(&self, i: usize) -> Option<Signal> {
        let p = &self.people[i];
        let mut best: Option<(Signal, f32)> = None;
        for &s in self.street.signals.iter().flatten() {
            let age = self.time - s.at;
            let delay = 0.15 + 0.36 * (1.0 - p.life.curiosity) + (i % 7) as f32 * 0.009;
            if s.incident == p.life.incident || age < delay || age > 2.5 {
                continue;
            }
            let to = flat(s.origin - p.pos);
            let distance = to.length();
            if distance > s.reach {
                continue;
            }
            if s.hops == 0 && s.kind != SignalKind::Shot && distance > 3.0 {
                let sight = to / distance;
                if sight.dot(fwd_of_yaw(p.yaw)) < -0.18
                    || self
                        .phys
                        .ray(
                            p.pos + V3::Y * HEARING_HEIGHT,
                            sight,
                            distance - 0.10,
                            query_groups(static_bit(self.era)),
                        )
                        .is_some()
                {
                    continue;
                }
            }
            let weight = s.strength * (1.0 - distance / s.reach * 0.60) - age * 0.025;
            if best.is_none_or(|(_, score)| weight > score) {
                best = Some((s, weight));
            }
        }
        best.map(|(signal, _)| signal)
    }

    pub(crate) fn street_update(&mut self) {
        let player = self.people[0].pos;
        let look = fwd_of_yaw(self.cam.yaw);
        let mut noticed = false;
        for i in 1..REVIEW_SLOT {
            let p = &self.people[i];
            let delta = flat(p.pos - player);
            let distance = delta.length();
            if !p.active || p.mode != Mode::Anim || p.era as u32 != self.era || p.leaving {
                continue;
            }
            if p.life.stage != Stage::Rest {
                self.continue_reaction(i);
                continue;
            }
            if distance > LOCAL_RADIUS {
                continue;
            }
            // Stagger perception so people never all stop on the same tick, even on hearing one shot.
            if !noticed && (self.tick as usize + i) % 4 == 0 && self.time >= p.life.quiet_until {
                let signal = self.candidate_signal(i);
                let social =
                    signal.or_else(|| self.social_signal(i, player, look, delta, distance));
                if let Some(signal) = social {
                    let p = &mut self.people[i];
                    p.life.begin(signal, self.time, p.ai.beh);
                    noticed = true;
                    continue;
                }
            }
            self.small_motion(i);
        }
    }

    fn social_signal(
        &mut self,
        i: usize,
        player: V3,
        look: V3,
        delta: V3,
        distance: f32,
    ) -> Option<Signal> {
        let p = &mut self.people[i];
        let toward = delta.normalize_or_zero();
        let blocked = distance < 1.38 && p.speed > 0.40 && fwd_of_yaw(p.yaw).dot(-toward) > 0.76;
        let crowded = distance < 0.70;
        let eye = player + V3::Y * HEARING_HEIGHT;
        let staring = (1.0..5.5).contains(&distance)
            && toward.dot(look) > 0.965
            && -toward.dot(fwd_of_yaw(p.yaw)) > -0.22
            && self
                .phys
                .ray(
                    eye,
                    toward,
                    distance - 0.10,
                    query_groups(static_bit(self.era)),
                )
                .is_none();
        p.life.social = if blocked || crowded || staring {
            p.life.social + DT * 4.0
        } else {
            (p.life.social - DT * 8.0).max(0.0)
        };
        let (kind, after, strength) = if crowded {
            (SignalKind::Crowd, 0.25, 0.36)
        } else if blocked {
            (SignalKind::Block, 0.75, 0.29)
        } else {
            (SignalKind::Stare, 1.5 + p.life.courage * 1.5, 0.24)
        };
        if p.life.social < after {
            return None;
        }
        p.life.social = 0.0;
        Some(self.street.original(player, 1.0, strength, self.time, kind))
    }

    fn continue_reaction(&mut self, i: usize) {
        let p = &mut self.people[i];
        if self.time < p.life.until {
            return;
        }
        let next = p.life.advance(self.time);
        let action = p.life.action;
        let at = p.pos;
        let signal = p.life.signal;
        let original = p.life.original;
        let is_actor = p.actor.is_some();
        let mut relay = None;
        let mut voice = None;
        let mut scream = false;
        match next {
            Stage::Rest => {
                p.ai.beh = if is_actor { Beh::Walk } else { original };
                p.ai.timer = 0.4;
            }
            Stage::Stop => {
                p.ai.beh = Beh::Stare;
                p.ai.timer = 5.0;
            }
            Stage::Comment => {
                if let Some(s) = signal {
                    let comment = match s.kind {
                        SignalKind::Stare => bark::STARED_AT,
                        SignalKind::Crowd | SignalKind::Block => bark::BUMPED,
                        _ => ACTIONS
                            .iter()
                            .find(|row| row.0 == action)
                            .map_or(bark::CURIOUS, |row| row.3),
                    };
                    scream = s.kind == SignalKind::Shot && action == Action::Flee;
                    voice = Some(comment);
                    if s.hops < 2
                        && matches!(
                            s.kind,
                            SignalKind::Shove | SignalKind::Shot | SignalKind::Fall
                        )
                    {
                        relay = Some(Signal {
                            origin: at,
                            reach: 8.0 + p.life.curiosity * 4.0,
                            strength: s.strength * 0.63,
                            at: self.time,
                            hops: s.hops + 1,
                            ..s
                        });
                    }
                }
            }
            Stage::Act => {
                p.ai.beh = if action == Action::Flee {
                    Beh::Flee
                } else {
                    Beh::Stare
                };
                p.ai.timer = (p.life.until - self.time + 0.1).max(0.1);
                p.ai.threat = p.life.focus;
            }
            Stage::Discuss => {
                p.ai.beh = Beh::Stare;
                p.ai.timer = p.life.until - self.time + 0.1;
                if p.life.curiosity > 0.7 {
                    voice = Some(bark::WARN_OTHERS);
                }
            }
            Stage::Calm => {
                if p.life.courage > 0.7 {
                    voice = Some(bark::CALM_DOWN);
                }
            }
            Stage::Notice => {}
        }
        if let Some(s) = relay {
            self.street.push(s);
        }
        if let Some(kind) = voice {
            self.speak(at, kind, scream);
        }
    }

    fn small_motion(&mut self, i: usize) {
        let p = &mut self.people[i];
        let now = self.time;
        if p.life.small.is_some() && now >= p.life.until {
            p.life.small = None;
        }
        if p.life.small.is_some()
            || now < p.life.next_small
            || (p.actor.is_none() && p.speed > 1.75)
        {
            return;
        }
        let choice = p.life.rng.below(QUIET.len() as u32) as usize;
        let (clip, low, high) = QUIET[choice];
        p.life.small = Some(clip);
        p.life.small_start = now;
        p.life.until = now + p.life.rng.range(low, high);
        p.life.next_small = p.life.until + p.life.rng.range(3.0, 11.0);
        let at = p.pos;
        if matches!(clip, clip::TALK | clip::WAVE) && now > 3.0 && p.life.rng.chance(0.12) {
            self.speak(
                at,
                if clip == clip::WAVE {
                    bark::GREET
                } else {
                    bark::CHAT
                },
                false,
            );
        }
    }
}

impl Person {
    pub fn attention(&self) -> Option<V3> {
        if self.life.stage != Stage::Rest {
            Some(self.life.focus + V3::Y * HEARING_HEIGHT)
        } else {
            self.ai_look()
        }
    }
}
