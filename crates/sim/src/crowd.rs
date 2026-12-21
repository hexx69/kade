//! Free-roaming pedestrians follow the pavement graph alongside placed actors.
//! Tiers: near people (closest 40 within 35 m) run full behaviour (avoidance, perception, staring); the rest only follow
//! their path; people beyond 120 m are recycled and respawned out of view. Everything is allocation free.
use crate::person::*;
use crate::sim::*;
use crate::util::*;
use crate::world::*;

const NEAR_R: f32 = 35.0;
const FULL_MAX: usize = 40;
const RECYCLE_R: f32 = 120.0;
const SPAWN_MIN: f32 = 32.0;
const SPAWN_MAX: f32 = 95.0;

impl Sim {
    fn era_ok(&self, node: u32, era: u32) -> bool {
        let n = &self.world.nodes[node as usize];
        n.live && (n.era as u32 & era) != 0
    }

    /// True if a point is inside (or near) the camera's horizontal view.
    fn in_view(&self, p: V3) -> bool {
        let to = flat(p - self.cam.eye);
        let d = to.length();
        if d < 6.0 {
            return true;
        }
        let f = flat(self.cam.forward()).normalize_or_zero();
        to.dot(f) / d > 0.34 // about +-66 degrees
    }

    fn count_era(&self, era: u32) -> usize {
        (1..ACTOR_START)
            .filter(|&i| {
                let p = &self.people[i];
                p.active && !p.leaving && p.era as u32 == era && p.mode != Mode::Corpse
            })
            .count()
    }

    /// Tries to put one new person on the graph. `relaxed` allows being in view (era switch, first fill).
    fn try_spawn(&mut self, era: u32, relaxed: bool, attempts: u32) -> bool {
        let slot = match (1..ACTOR_START).find(|&i| !self.people[i].active) {
            Some(s) => s,
            None => return false,
        };
        let pp = self.people[0].pos;
        let node_count = self.world.live_ids.len();
        if node_count == 0 {
            return false;
        }
        for _ in 0..attempts {
            let idx = self.world.live_ids[self.rng.below(node_count as u32) as usize];
            let n = self.world.nodes[idx as usize];
            if !n.live || n.adj_n == 0 || (n.era as u32 & era) == 0 {
                continue;
            }
            let d = flat(n.pos - pp).length();
            let (lo, hi) = if relaxed { (10.0, 70.0) } else { (SPAWN_MIN, SPAWN_MAX) };
            if d < lo || d > hi {
                continue;
            }
            if self.in_view(n.pos) {
                continue;
            }
            // not on top of someone
            let mut crowded = false;
            for j in 0..MAX_PEOPLE {
                let o = &self.people[j];
                if o.active && (j == 0 || o.era as u32 == era) && flat(o.pos - n.pos).length_squared() < 1.2 * 1.2 {
                    crowded = true;
                    break;
                }
            }
            if crowded {
                continue;
            }
            // pick a first edge towards a neighbour of this era
            let mut to = NONE;
            let start = self.rng.below(n.adj_n as u32) as usize;
            for k in 0..n.adj_n as usize {
                let c = n.adj[(start + k) % n.adj_n as usize];
                if c != NONE && self.era_ok(c, era) {
                    to = c;
                    break;
                }
            }
            if to == NONE {
                continue;
            }
            self.init_person(slot, era, idx, to);
            self.stats.spawns += 1;
            return true;
        }
        false
    }

    /// Test/debug hook: a person standing still on the graph node nearest to `pos`. Returns its slot.
    pub fn debug_spawn_person(&mut self, pos: V3, era: u32) -> Option<usize> {
        let slot = (1..ACTOR_START).find(|&i| !self.people[i].active)?;
        let mut best = (f32::MAX, NONE);
        for (k, n) in self.world.nodes.iter().enumerate() {
            if n.live && n.adj_n > 0 && (n.era as u32 & era) != 0 {
                let d = (n.pos - pos).length_squared();
                if d < best.0 {
                    best = (d, k as u32);
                }
            }
        }
        if best.1 == NONE {
            return None;
        }
        let from = best.1;
        let to = self.world.nodes[from as usize].adj[0];
        self.init_person(slot, era, from, to);
        let p = &mut self.people[slot];
        p.pos = pos;
        p.ai.beh = Beh::Pause;
        p.ai.timer = 1.0e9;
        p.ai.speed_cur = 0.0;
        p.speed = 0.0;
        p.no_interp = 1;
        Some(slot)
    }

    fn init_person(&mut self, slot: usize, era: u32, from: u32, to: u32) {
        let mut rng = Rng::new(self.rng.u32() as u64 | 1);
        let mut p = Person::empty();
        p.roll_look(&mut rng, era as u8, false);
        p.active = true;
        p.era = era as u8;
        p.no_interp = 1;
        p.anim = AnimState::new(rng.f());
        let a = self.world.nodes[from as usize];
        let b = self.world.nodes[to as usize];
        p.ai.from = from;
        p.ai.to = to;
        p.ai.from_gen = a.gen;
        p.ai.to_gen = b.gen;
        p.ai.len = (b.pos - a.pos).length().max(0.05);
        p.ai.s = rng.f() * p.ai.len * 0.5;
        p.ai.lane_base = rng.range(-0.55, 0.55);
        p.ai.lane = p.ai.lane_base;
        p.ai.walk_speed = lerp(1.0, 1.65, p.life.hurry);
        p.ai.run_speed = rng.range(4.2, 5.4);
        p.ai.curious = rng.chance(0.6);
        p.ai.beh = Beh::Walk;
        p.ai.timer = 0.0;
        p.ai.speed_cur = p.ai.walk_speed;
        p.speed = p.ai.walk_speed;
        let dir = flat(b.pos - a.pos).normalize_or_zero();
        p.ai.dir = if dir == V3::ZERO { V3::new(0.0, 0.0, -1.0) } else { dir };
        p.yaw = yaw_of_dir(p.ai.dir);
        let t = (p.ai.s / p.ai.len).min(1.0);
        p.pos = a.pos.lerp(b.pos, t);
        self.people[slot] = p;
    }

    /// Initial fill and top-ups.
    pub(crate) fn fill_crowd(&mut self, initial: bool) {
        let era = self.era;
        let have = self.count_era(era);
        let want = self.crowd_target;
        if have >= want {
            return;
        }
        let mut n = 0;
        let budget = if initial { want.saturating_mul(4) } else { self.spawn_budget as usize };
        while self.count_era(era) < want && n < budget {
            n += 1;
            if !self.try_spawn(era, initial || self.transition_t < 1.2, if initial { 40 } else { 8 }) {
                if !initial {
                    break;
                }
            }
        }
    }

    pub(crate) fn crowd_update(&mut self, trim: bool) {
        let dt = DT;
        // tier assignment every quarter second
        self.tier_clock += 1;
        if self.tier_clock % 15 == 1 {
            self.assign_tiers();
        }
        self.spawn_budget = if self.transition_t < 1.2 { 6 } else { 2 };
        let mut excess = self.count_era(self.era).saturating_sub(self.crowd_target);
        if trim && excess > 0 {
            for i in (1..ACTOR_START).rev() {
                let p = &self.people[i];
                if p.active && !p.leaving && p.era as u32 == self.era && p.mode == Mode::Anim {
                    self.deactivate_person(i);
                    excess -= 1;
                    if excess == 0 {
                        break;
                    }
                }
            }
        }
        self.fill_crowd(false);
        let pp = self.people[0].pos;
        for i in 1..ACTOR_START {
            if !self.people[i].active {
                continue;
            }
            match self.people[i].mode {
                Mode::Ragdoll | Mode::Corpse => {
                    // bodies far away are not worth keeping
                    if flat(self.people[i].parts[bone::PELVIS].p - pp).length() > RECYCLE_R + 30.0 {
                        self.deactivate_person(i);
                    }
                    continue;
                }
                Mode::Anim => {}
            }
            // recycle: far away, or the graph under it was unloaded
            let (from, to) = (self.people[i].ai.from, self.people[i].ai.to);
            let valid = from != NONE
                && to != NONE
                && self.world.nodes[from as usize].live
                && self.world.nodes[to as usize].live
                && self.world.nodes[from as usize].gen == self.people[i].ai.from_gen
                && self.world.nodes[to as usize].gen == self.people[i].ai.to_gen;
            let far = flat(self.people[i].pos - pp).length() > RECYCLE_R && !self.in_view(self.people[i].pos);
            if !valid || far {
                self.deactivate_person(i);
                self.stats.recycles += 1;
                continue;
            }
            self.person_ai(i, dt);
        }
    }

    pub(crate) fn reattach_walkers(&mut self) {
        for i in 1..ACTOR_START {
            let p = &self.people[i];
            if !p.active || p.mode != Mode::Anim || p.ai.from == NONE || p.ai.to == NONE {
                continue;
            }
            let (a, b) = (self.world.nodes[p.ai.from as usize], self.world.nodes[p.ai.to as usize]);
            if a.live && b.live && a.gen == p.ai.from_gen && b.gen == p.ai.to_gen {
                continue;
            }
            let mut best = None;
            let mut best_score = 9.0;
            for (from, a) in self.world.nodes.iter().enumerate() {
                if !a.live || a.era & p.era == 0 || (a.pos - p.pos).length_squared() > 100.0 {
                    continue;
                }
                for &to in &a.adj[..a.adj_n as usize] {
                    let b = self.world.nodes[to as usize];
                    let edge = b.pos - a.pos;
                    let len2 = edge.length_squared();
                    if b.era & p.era == 0 || len2 < 0.01 {
                        continue;
                    }
                    let t = ((p.pos - a.pos).dot(edge) / len2).clamp(0.0, 1.0);
                    let contact = a.pos + edge * t;
                    let dir = flat(edge).normalize_or_zero();
                    let score = (contact - p.pos).length_squared() + 0.25 * (1.0 - dir.dot(p.ai.dir));
                    if score < best_score {
                        best_score = score;
                        best = Some((from, to, t, len2.sqrt(), dir, contact));
                    }
                }
            }
            if let Some((from, to, t, len, dir, contact)) = best {
                let p = &mut self.people[i];
                p.ai.from = from as u32;
                p.ai.to = to;
                p.ai.from_gen = self.world.nodes[from].gen;
                p.ai.to_gen = self.world.nodes[to as usize].gen;
                p.ai.len = len;
                p.ai.s = len * t;
                p.ai.dir = dir;
                p.ai.path_offset = p.pos - contact - right_of_dir(dir) * p.ai.lane;
            }
        }
    }

    fn assign_tiers(&mut self) {
        let pp = self.people[0].pos;
        let mut d2 = [(f32::MAX, 0u16); MAX_PEOPLE];
        let mut n = 0;
        for i in 1..ACTOR_START {
            if self.people[i].active {
                let d = flat(self.people[i].pos - pp).length_squared();
                if d < NEAR_R * NEAR_R {
                    d2[n] = (d, i as u16);
                    n += 1;
                }
                self.people[i].tier = if d > 65.0 * 65.0 { 2 } else { 1 };
            }
        }
        d2[..n].sort_unstable_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
        for k in 0..n.min(FULL_MAX) {
            self.people[d2[k].1 as usize].tier = 0;
        }
    }

    /// Avoidance of other people and the player. Returns (lateral push in -1..1 to the right of travel, speed factor 0..1).
    fn avoidance(&self, i: usize) -> (f32, f32) {
        let p = &self.people[i];
        let dir = p.ai.dir;
        let right = right_of_dir(dir);
        let mut push = 0.0f32;
        let mut slow = 1.0f32;
        for j in 0..MAX_PEOPLE {
            if j == i {
                continue;
            }
            let o = &self.people[j];
            if !o.active || o.mode == Mode::Corpse || (j != 0 && o.era != p.era) {
                continue;
            }
            let to = flat(o.pos - p.pos);
            let d = to.length();
            let reach = if j == 0 { if p.life.wary(self.time) { 3.4 } else { 2.3 } } else { 1.5 };
            if d > reach || d < 1e-3 {
                continue;
            }
            let ahead = to.dot(dir) / d;
            let side = to.dot(right);
            let w = 1.0 - d / reach;
            if ahead > -0.2 {
                // move away from the side they are on; dead centre picks a side by index so pairs do not mirror each other
                let s = if side.abs() < 0.12 { if (i + j) % 2 == 0 { -1.0 } else { 1.0 } } else { -side.signum() };
                push += s * w * (if j == 0 { 1.6 } else { 1.0 });
                if ahead > 0.6 && d < reach * 0.7 {
                    slow = slow.min((d / (reach * 0.7)).clamp(0.0, 1.0));
                }
            }
        }
        (push.clamp(-1.0, 1.0), slow)
    }

    fn pick_next(&mut self, i: usize) -> Option<u32> {
        let cur = self.people[i].ai.to;
        let from = self.people[i].ai.from;
        let era = self.people[i].era as u32;
        let node = self.world.nodes[cur as usize];
        let dir = self.people[i].ai.dir;
        let flee = self.people[i].ai.beh == Beh::Flee;
        let threat = self.people[i].ai.threat;
        let mut best = NONE;
        let mut best_score = f32::MIN;
        for k in 0..node.adj_n as usize {
            let c = node.adj[k];
            if c == NONE || !self.era_ok(c, era) {
                continue;
            }
            let cp = self.world.nodes[c as usize].pos;
            let mut step = flat(cp - node.pos);
            if step.length_squared() < 1e-6 {
                // Coincident chunk corners need a lookahead to select a useful exit.
                let across = &self.world.nodes[c as usize];
                let mut straightest = -2.0;
                for &exit in &across.adj[..across.adj_n as usize] {
                    if exit == cur || !self.era_ok(exit, era) {
                        continue;
                    }
                    let ahead = flat(self.world.nodes[exit as usize].pos - cp);
                    if ahead.length_squared() < 1e-6 {
                        continue;
                    }
                    let alignment = ahead.normalize_or_zero().dot(dir);
                    if alignment > straightest {
                        straightest = alignment;
                        step = ahead;
                    }
                }
                if straightest == -2.0 {
                    continue;
                }
            }
            let straight = step.normalize_or_zero().dot(dir);
            let mut score = self.rng.f() * 0.6;
            if c == from {
                score -= 2.0;
            }
            if flee {
                score += (flat(node.pos + step - threat).length() - flat(node.pos - threat).length()) * 0.5;
            } else {
                score += straight * 0.8;
            }
            if score > best_score {
                best_score = score;
                best = c;
            }
        }
        if best == NONE {
            // dead end or only same-place joins: allow stepping through a join
            for k in 0..node.adj_n as usize {
                let c = node.adj[k];
                if c != NONE && self.era_ok(c, era) {
                    return Some(c);
                }
            }
            None
        } else {
            Some(best)
        }
    }

    fn person_ai(&mut self, i: usize, dt: f32) {
        let pp = self.people[0].pos;
        let full = self.people[i].tier == 0;
        let far = self.people[i].tier == 2;
        let to_player = flat(pp - self.people[i].pos);
        let dist_p = to_player.length();
        // behaviour timers and transitions
        {
            let p = &mut self.people[i];
            p.alarm = damp(p.alarm, if p.ai.beh == Beh::Flee { 1.0 } else { 0.0 }, 6.0, dt);
            match p.ai.beh {
                Beh::Flee => {
                    p.ai.timer -= dt;
                    if p.ai.timer <= 0.0 {
                        p.ai.beh = Beh::Walk;
                        p.ai.screamed = false;
                    }
                }
                Beh::Pause | Beh::Stare => {
                    p.ai.timer -= dt;
                    if p.ai.timer <= 0.0 {
                        p.ai.beh = Beh::Walk;
                    }
                }
                Beh::Walk => {}
            }
        }
        if full && self.people[i].ai.beh == Beh::Walk && dist_p < 8.0 && dist_p > 1.5 {
            let facing = self.people[i].ai.dir.dot(to_player / dist_p);
            if facing > 0.2 && self.rng.chance(0.00015) {
                let p = &mut self.people[i];
                p.ai.beh = Beh::Stare;
                p.ai.timer = self.rng.range(2.0, 5.0);
            }
        }
        let (push, slow) = if full { self.avoidance(i) } else { (0.0, 1.0) };

        let beh = self.people[i].ai.beh;
        let (mut target_speed, accel) = match beh {
            Beh::Walk => (self.people[i].ai.walk_speed, 2.5),
            Beh::Flee => (self.people[i].ai.run_speed, 6.0),
            _ => (0.0, 4.0),
        };
        target_speed *= slow * self.people[i].wound.map_or(1.0, |w| w.walking_speed());
        {
            let p = &mut self.people[i];
            let diff = target_speed - p.ai.speed_cur;
            let a = if diff > 0.0 { accel } else { accel * 2.0 };
            p.ai.speed_cur += diff.clamp(-a * dt, a * dt);
            p.ai.s += p.ai.speed_cur * dt;
        }
        // arrive at the end of the edge: choose the next one
        let mut guard = 0;
        while self.people[i].ai.s >= self.people[i].ai.len && guard < 3 {
            guard += 1;
            let carry = self.people[i].ai.s - self.people[i].ai.len;
            match self.pick_next(i) {
                Some(nx) => {
                    let cur = self.people[i].ai.to;
                    let (a, b) = (self.world.nodes[cur as usize], self.world.nodes[nx as usize]);
                    let p = &mut self.people[i];
                    p.ai.from = cur;
                    p.ai.from_gen = a.gen;
                    p.ai.to = nx;
                    p.ai.to_gen = b.gen;
                    p.ai.len = (b.pos - a.pos).length().max(0.05);
                    p.ai.s = if p.ai.len > 0.1 { carry.min(p.ai.len * 0.9) } else { 0.0 };
                    let d = flat(b.pos - a.pos).normalize_or_zero();
                    if d != V3::ZERO {
                        p.ai.dir = d;
                    }
                    if !far && p.ai.beh == Beh::Walk && self.rng.chance(0.07) {
                        p.ai.beh = Beh::Pause;
                        p.ai.timer = self.rng.range(1.5, 4.5);
                    }
                }
                None => {
                    // nowhere to go: turn round on the same edge
                    let p = &mut self.people[i];
                    std::mem::swap(&mut p.ai.from, &mut p.ai.to);
                    std::mem::swap(&mut p.ai.from_gen, &mut p.ai.to_gen);
                    p.ai.s = 0.0;
                    p.ai.dir = -p.ai.dir;
                }
            }
        }
        // position and heading
        let (a, b) = {
            let ai = &self.people[i].ai;
            (self.world.nodes[ai.from as usize].pos, self.world.nodes[ai.to as usize].pos)
        };
        let p = &mut self.people[i];
        let t = (p.ai.s / p.ai.len).clamp(0.0, 1.0);
        let base = a.lerp(b, t);
        let lane_t = (p.ai.lane_base + push * 0.9).clamp(-1.3, 1.3);
        p.ai.lane = damp(p.ai.lane, lane_t, 3.0, dt);
        let r = right_of_dir(p.ai.dir);
        let path = base + r * p.ai.lane;
        if p.ai.beh != Beh::Pause {
            let decay = p.ai.path_offset * (1.0 - (-3.0 * dt).exp());
            p.ai.path_offset -= decay.clamp_length_max(dt * 1.2);
        }
        let next_pos = path + p.ai.path_offset;
        let actual_speed = flat(next_pos - p.pos).length() / dt;
        p.pos = next_pos;
        let mut face = p.ai.dir;
        p.ai.look_active = false;
        if beh == Beh::Stare && dist_p > 0.1 {
            face = to_player / dist_p;
            p.ai.look_pos = pp + V3::new(0.0, 1.6, 0.0);
            p.ai.look_active = true;
        } else if full && p.ai.curious && dist_p < 7.0 && dist_p > 0.5 {
            let facing = p.ai.dir.dot(to_player / dist_p);
            if facing > -0.3 {
                p.ai.look_pos = pp + V3::new(0.0, 1.6, 0.0);
                p.ai.look_active = true;
            }
        }
        let target_yaw = yaw_of_dir(face);
        let err = wrap_pi(target_yaw - p.yaw);
        let max = if beh == Beh::Flee { 9.0 } else { 5.0 } * dt;
        let step = err.clamp(-max, max);
        p.yaw = wrap_pi(p.yaw + step);
        p.yaw_rate = step / dt;
        p.speed = actual_speed.min(p.ai.run_speed);
    }
}

#[inline]
pub fn right_of_dir(d: V3) -> V3 {
    // d = (-sin yaw, 0, -cos yaw)  =>  right = (cos yaw, 0, -sin yaw) = (-d.z, 0, d.x)
    V3::new(-d.z, 0.0, d.x)
}

use crate::anim::AnimState;
use crate::rig::bone;
