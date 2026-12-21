//! Native tests for the simulation core. Custom harness so results and measured numbers always print under `pnpm sim`.
use sim::contract as ct;
use sim::contract::{h, i, inp};
use sim::person::*;
use sim::rig::bone;
use sim::util::*;
use sim::*;
use std::time::Instant;

type TestResult = Result<(), String>;

macro_rules! check {
    ($c:expr, $($m:tt)*) => {
        if !($c) {
            return Err(format!($($m)*));
        }
    };
}

fn fb(x: f32) -> u32 {
    x.to_bits()
}
fn bf(x: u32) -> f32 {
    f32::from_bits(x)
}

// ---------- world building ----------
#[derive(Default, Clone)]
struct W {
    col: Vec<u32>,
    nodes: Vec<u32>,
    edges: Vec<u32>,
}
impl W {
    fn boxc(&mut self, pos: [f32; 3], half: [f32; 3], era: u32) {
        self.boxr(pos, half, [0.0, 0.0, 0.0, 1.0], era);
    }
    fn boxr(&mut self, pos: [f32; 3], half: [f32; 3], rot: [f32; 4], era: u32) {
        self.col.extend([
            fb(pos[0]), fb(pos[1]), fb(pos[2]), ct::shape::BOX as u32,
            fb(rot[0]), fb(rot[1]), fb(rot[2]), fb(rot[3]),
            fb(half[0]), fb(half[1]), fb(half[2]), era,
        ]);
    }
    fn node(&mut self, p: [f32; 3], era: u32) -> u32 {
        self.nodes.extend([fb(p[0]), fb(p[1]), fb(p[2]), era]);
        (self.nodes.len() / 4 - 1) as u32
    }
    fn edge(&mut self, a: u32, b: u32) {
        self.edges.extend([a, b]);
    }
}

/// Pavement grid for chunk (cx, cz): nodes every 4 m on the global lattice, including both chunk borders.
fn city_chunk(cx: i32, cz: i32, era: u32) -> W {
    let mut w = W::default();
    let (x0, z0) = (cx as f32 * 64.0, cz as f32 * 64.0);
    // a building in the middle of the chunk
    let (bx, bz) = (x0 + 32.0, z0 + 32.0);
    w.boxc([bx, 8.0, bz], [10.0, 8.0, 10.0], 3);
    let n = 17;
    let mut idx = vec![u32::MAX; n * n];
    for iz in 0..n {
        for ix in 0..n {
            let (x, z) = (x0 + ix as f32 * 4.0, z0 + iz as f32 * 4.0);
            if (x - bx).abs() < 12.0 && (z - bz).abs() < 12.0 {
                continue;
            }
            idx[iz * n + ix] = w.node([x, 0.0, z], era);
        }
    }
    for iz in 0..n {
        for ix in 0..n {
            let a = idx[iz * n + ix];
            if a == u32::MAX {
                continue;
            }
            if ix + 1 < n && idx[iz * n + ix + 1] != u32::MAX {
                w.edge(a, idx[iz * n + ix + 1]);
            }
            if iz + 1 < n && idx[(iz + 1) * n + ix] != u32::MAX {
                w.edge(a, idx[(iz + 1) * n + ix]);
            }
        }
    }
    w
}

fn add(sim: &mut Sim, cx: i32, cz: i32, w: &W) {
    sim.add_chunk(cx, cz, &w.col, &w.nodes, &w.edges).expect("chunk accepted");
}

fn city(chunks: i32) -> Box<Sim> {
    let mut s = Sim::new(7);
    for cz in 0..chunks {
        for cx in 0..chunks {
            add(&mut s, cx, cz, &city_chunk(cx, cz, 3));
        }
    }
    s
}

fn idle(s: &mut Sim, n: usize) {
    for _ in 0..n {
        s.step();
    }
}

fn set_move(s: &mut Sim, x: i32, y: i32, buttons: i32) {
    s.input[inp::MOVE_X] = x;
    s.input[inp::MOVE_Y] = y;
    s.input[inp::BUTTONS] = buttons;
}
fn press(s: &mut Sim, word: usize) {
    s.input[word] += 1;
}
fn player(s: &Sim) -> V3 {
    s.people[0].pos
}
fn pos_h(s: &Sim) -> V3 {
    flat(s.people[0].pos)
}

fn quiet(s: &mut Sim) {
    s.crowd_target = 0;
    for k in 1..sim::person::MAX_PEOPLE {
        if s.people[k].active {
            s.deactivate_person(k);
        }
    }
}

fn snapshot_ok(s: &Sim) -> Result<(), String> {
    let sn = s.snapshot();
    let n = sn[h::COUNT] as usize;
    check!(n <= ct::MAX_DYNAMIC, "COUNT {} too large", n);
    for k in 0..n {
        let o = ct::SNAP_HEADER_WORDS + k * ct::INSTANCE_WORDS;
        for w in (i::POS..i::POS + 3).chain(i::ROT..i::ROT + 4).chain(i::SCALE..i::SCALE + 3).chain([i::EMISSIVE]) {
            check!(bf(sn[o + w]).is_finite(), "instance {} word {} not finite", k, w);
        }
    }
    for w in [h::TIME, h::ERA_BLEND, h::PLAYER_YAW, h::CAM_YAW, h::CAM_PITCH, h::CAM_FOV] {
        check!(bf(sn[w]).is_finite(), "header word {} not finite", w);
    }
    for w in 0..3 {
        check!(bf(sn[h::PLAYER_POS + w]).is_finite() && bf(sn[h::CAM_POS + w]).is_finite(), "player/cam pos not finite");
    }
    Ok(())
}

// ---------- tests ----------

fn t_walk_and_wall() -> TestResult {
    let mut s = Sim::new(1);
    let mut w = W::default();
    w.boxc([32.0, 1.5, 20.0], [10.0, 1.5, 0.5], 3); // wall, south face at z=20.5
    w.boxc([20.0, 0.125, 25.0], [3.0, 0.125, 1.0], 3); // 25 cm step
    // ramp rising towards -Z, 20 degrees
    let th = 0.35f32;
    w.boxr([44.0, 1.07, 26.0], [2.0, 0.1, 3.0], [(th * 0.5).sin(), 0.0, 0.0, (th * 0.5).cos()], 3);
    add(&mut s, 0, 0, &w);
    s.crowd_target = 0;
    s.spawn(32.0, 0.0, 32.0, 0.0);
    idle(&mut s, 30);
    // walk
    set_move(&mut s, 0, 1000, 0);
    idle(&mut s, 60);
    let a = pos_h(&s);
    idle(&mut s, 60);
    let walk = (pos_h(&s) - a).length();
    check!((walk - 1.8).abs() < 0.12, "walk speed {} m/s, wanted 1.8", walk);
    println!("    walk speed {:.2} m/s", walk);
    // sprint
    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 30);
    let start = pos_h(&s);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    idle(&mut s, 40);
    let a = pos_h(&s);
    idle(&mut s, 30);
    let sprint = (pos_h(&s) - a).length() / 0.5;
    check!((sprint - 5.5).abs() < 0.35, "sprint speed {} m/s, wanted 5.5", sprint);
    println!("    sprint speed {:.2} m/s (travelled {:.1} m)", sprint, (pos_h(&s) - start).length());
    // keep running into the wall
    let mut min_z = f32::MAX;
    for _ in 0..180 {
        s.step();
        min_z = min_z.min(player(&s).z);
    }
    check!(min_z > 20.5 + 0.3 - 0.06, "player went into the wall: z {}", min_z);
    check!(min_z < 20.5 + 0.3 + 0.3, "player did not reach the wall: z {}", min_z);
    println!("    stopped by wall at z={:.3} (face 20.5, radius 0.3)", min_z);
    // jump
    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 30);
    let y0 = player(&s).y;
    press(&mut s, inp::PRESSED_JUMP);
    let mut ymax = 0.0f32;
    for _ in 0..90 {
        s.step();
        ymax = ymax.max(player(&s).y - y0);
    }
    check!(ymax > 0.7 && ymax < 1.3, "jump height {}", ymax);
    check!((player(&s).y - y0).abs() < 0.05, "did not land: y {}", player(&s).y);
    println!("    jump height {:.2} m", ymax);
    // crouch: slower
    set_move(&mut s, 0, -1000, ct::button::CROUCH as i32);
    idle(&mut s, 40);
    let a = pos_h(&s);
    idle(&mut s, 60);
    let cs = (pos_h(&s) - a).length();
    check!(cs < 1.5 && cs > 0.6, "crouch speed {}", cs);
    // step up 25 cm: walk from x=20, z=30 towards -z
    s.people[0].pos = V3::new(20.0, 0.0, 31.0);
    s.pl.vel = V3::ZERO;
    set_move(&mut s, 0, 1000, 0);
    let mut ystep = 0.0f32;
    for _ in 0..200 {
        s.step();
        ystep = ystep.max(player(&s).y);
    }
    check!(ystep > 0.2 && ystep < 0.4, "step climb height {}", ystep);
    check!(player(&s).z < 25.0, "stuck on step at z {}", player(&s).z);
    // ramp
    s.people[0].pos = V3::new(44.0, 0.0, 33.0);
    s.pl.vel = V3::ZERO;
    s.cam.yaw = 0.0;
    let mut yr = 0.0f32;
    for _ in 0..240 {
        s.step();
        yr = yr.max(player(&s).y);
    }
    check!(yr > 1.2, "ramp climbed only {} m", yr);
    println!("    step climbed to {:.2} m, ramp to {:.2} m", ystep, yr);
    snapshot_ok(&s)
}

fn t_chunk_edge() -> TestResult {
    let mut s = Sim::new(2);
    let c0 = city_chunk(0, 0, 3);
    let mut c1 = city_chunk(1, 0, 3);
    c1.boxc([76.0, 1.5, 8.0], [0.5, 1.5, 10.0], 3); // wall in chunk 1 at x=75.5
    add(&mut s, 0, 0, &c0);
    s.crowd_target = 0;
    s.spawn(56.0, 0.0, 6.0, -PI * 0.5); // faces +X
    s.cam.yaw = -PI * 0.5;
    idle(&mut s, 5);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    // chunk 1 arrives while we run towards it
    let mut added = false;
    let mut removed = false;
    let mut maxx = 0.0f32;
    let mut sprint_dips = 0;
    for k in 0..400 {
        s.step();
        let p = player(&s);
        if p.x > 60.0 && !added {
            add(&mut s, 1, 0, &c1);
            added = true;
        }
        if p.x > 68.0 && !removed {
            s.remove_chunk(0, 0);
            removed = true;
        }
        maxx = maxx.max(p.x);
        if k > 20 && p.x > 58.0 && p.x < 70.0 && flat(s.pl.vel).length() < 4.5 {
            sprint_dips += 1;
        }
    }
    check!(added && removed, "never crossed the border");
    check!(sprint_dips == 0, "speed dipped {} ticks while crossing the chunk edge", sprint_dips);
    check!(maxx < 75.5 - 0.3 + 0.06 && maxx > 74.5, "wall in chunk 1 not respected: max x {}", maxx);
    check!(s.world.cross_links > 0, "no walk graph links across the chunk border");
    check!(s.world.dangling_links() == 0, "dangling links after remove");
    check!(s.world.chunk_count() == 1, "chunk count {}", s.world.chunk_count());
    println!("    cross-chunk node links: {}, live nodes {}", s.world.cross_links, s.world.live_nodes);
    // removing chunk 1 frees all its nodes
    s.remove_chunk(1, 0);
    check!(s.world.live_nodes == 0 && s.world.dangling_links() == 0, "nodes left after removing every chunk");
    snapshot_ok(&s)
}

fn t_era_colliders() -> TestResult {
    let mut s = Sim::new(3);
    let mut w = W::default();
    w.boxc([32.0, 1.5, 20.0], [10.0, 1.5, 0.5], ct::era::PRESENT as u32);
    w.boxc([32.0, 1.5, 10.0], [10.0, 1.5, 0.5], ct::era::FUTURE as u32);
    add(&mut s, 0, 0, &w);
    s.crowd_target = 0;
    s.spawn(32.0, 0.0, 32.0, 0.0);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    idle(&mut s, 240);
    let z = player(&s).z;
    check!(z > 20.7 && z < 21.2, "present wall should stop the player, z {}", z);
    set_move(&mut s, 0, 0, 0);
    press(&mut s, inp::PRESSED_SWITCH);
    idle(&mut s, 60);
    check!(s.snapshot()[h::ERA] == 2, "era not switched");
    let blend = bf(s.snapshot()[h::ERA_BLEND]);
    check!((blend - 1.0).abs() < 1e-4, "blend after 1 s: {}", blend);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    idle(&mut s, 240);
    let z = player(&s).z;
    check!(z > 10.7 && z < 11.2, "future wall should stop the player, z {}", z);
    // back to the present: the future wall is gone, the present wall (z=20) is behind us now
    set_move(&mut s, 0, 0, 0);
    press(&mut s, inp::PRESSED_SWITCH);
    idle(&mut s, 60);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    idle(&mut s, 120);
    check!(player(&s).z < 9.0, "present era must be free of the future wall, z {}", player(&s).z);
    // bodies: a crate of each era dropped over a slab that exists in the future only
    let mut s2 = Sim::new(4);
    let mut w2 = W::default();
    w2.boxc([30.0, 0.5, 30.0], [4.0, 0.5, 4.0], ct::era::FUTURE as u32); // top at y=1
    add(&mut s2, 0, 0, &w2);
    s2.crowd_target = 0;
    s2.spawn(10.0, 0.0, 10.0, 0.0);
    let past = s2.spawn_test_prop(1, V3::new(30.0, 3.0, 30.0), 0.3).unwrap();
    let fut = s2.spawn_test_prop(2, V3::new(30.5, 3.0, 29.5), 0.3).unwrap();
    idle(&mut s2, 180);
    let (yp, yf) = (s2.prop_position(past).y, s2.prop_position(fut).y);
    check!(yp < 0.45, "present crate must fall through the future-only slab, y {}", yp);
    check!(yf > 1.2 && yf < 1.5, "future crate must rest on the slab, y {}", yf);
    println!("    present crate rests at y={:.2}, future crate at y={:.2} (slab top 1.0)", yp, yf);
    Ok(())
}

fn inside(p: V3, c: [f32; 3], half: [f32; 3], pad: f32) -> bool {
    (p.x - c[0]).abs() < half[0] + pad && (p.y - c[1]).abs() < half[1] + pad && (p.z - c[2]).abs() < half[2] + pad
}

fn t_camera() -> TestResult {
    let mut s = Sim::new(5);
    let mut w = W::default();
    let walls: Vec<([f32; 3], [f32; 3])> = vec![
        ([32.0, 2.0, 22.0], [8.0, 2.0, 0.4]),
        ([32.0, 2.0, 42.0], [8.0, 2.0, 0.4]),
        ([24.0, 2.0, 32.0], [0.4, 2.0, 10.0]),
        ([40.0, 2.0, 32.0], [0.4, 2.0, 10.0]),
        ([32.0, 3.5, 32.0], [1.0, 3.5, 1.0]),
        ([28.0, 0.5, 27.0], [2.0, 0.5, 0.4]),
    ];
    for (c, hf) in &walls {
        w.boxc(*c, *hf, 3);
    }
    add(&mut s, 0, 0, &w);
    s.crowd_target = 0;
    s.spawn(30.0, 0.0, 27.0, 0.0);
    let mut rng = Rng::new(99);
    let mut worst_clear = f32::MAX;
    let mut min_dist = f32::MAX;
    let mut max_dist = 0.0f32;
    let (mut mx, mut my, mut btn) = (0, 0, 0);
    let mut fov_min = 9.0f32;
    let mut fov_max = 0.0f32;
    for k in 0..3600 {
        if k % 40 == 0 {
            mx = rng.below(2001) as i32 - 1000;
            my = rng.below(2001) as i32 - 1000;
            btn = (if rng.chance(0.3) { ct::button::SPRINT } else { 0 } | if rng.chance(0.25) { ct::button::AIM } else { 0 }) as i32;
        }
        set_move(&mut s, mx, my, btn);
        s.input[inp::LOOK_X] = s.input[inp::LOOK_X].wrapping_add((rng.below(40001) as i32 - 20000) * 12);
        s.input[inp::LOOK_Y] = s.input[inp::LOOK_Y].wrapping_add((rng.below(20001) as i32 - 10000) * 10);
        if k % 200 == 100 {
            press(&mut s, inp::PRESSED_JUMP);
        }
        s.step();
        let sn = s.snapshot();
        let eye = V3::new(bf(sn[h::CAM_POS]), bf(sn[h::CAM_POS + 1]), bf(sn[h::CAM_POS + 2]));
        check!(eye.is_finite(), "camera NaN");
        for (c, hf) in &walls {
            check!(!inside(eye, *c, *hf, 0.03), "tick {}: camera {:?} inside wall {:?}", k, eye, c);
            // clearance from the wall box
            let dx = ((eye.x - c[0]).abs() - hf[0]).max(0.0);
            let dy = ((eye.y - c[1]).abs() - hf[1]).max(0.0);
            let dz = ((eye.z - c[2]).abs() - hf[2]).max(0.0);
            worst_clear = worst_clear.min((dx * dx + dy * dy + dz * dz).sqrt());
        }
        check!(eye.y > 0.03, "camera below ground {}", eye.y);
        let d = (eye - (player(&s) + V3::new(0.0, 1.5, 0.0))).length();
        min_dist = min_dist.min(d);
        max_dist = max_dist.max(d);
        let fov = bf(sn[h::CAM_FOV]);
        fov_min = fov_min.min(fov);
        fov_max = fov_max.max(fov);
    }
    println!("    camera clearance to walls >= {:.3} m, distance to head {:.2}..{:.2} m, fov {:.0}..{:.0} deg", worst_clear, min_dist, max_dist, fov_min.to_degrees(), fov_max.to_degrees());
    check!(fov_min < 0.8 && fov_max > 1.1, "aim/normal FOV range not used: {} {}", fov_min, fov_max);
    snapshot_ok(&s)
}

fn flat_world() -> Box<Sim> {
    let mut s = city(2);
    s.crowd_target = 0;
    s.spawn(8.0, 0.0, 8.0, 0.0);
    quiet(&mut s);
    s
}

fn t_ragdoll_integrity() -> TestResult {
    let mut s = flat_world();
    let a = s.debug_spawn_person(V3::new(8.0, 0.0, 28.0), 1).unwrap();
    let b = s.debug_spawn_person(V3::new(8.0, 0.0, 44.0), 1).unwrap();
    idle(&mut s, 30);
    s.shove_person(a, V3::new(1.0, 0.0, -0.3), 4.8); // hard: falls
    s.shove_person(b, V3::new(-0.5, 0.0, 1.0), 1.4); // light
    let (mut worst_sep, mut worst_v, mut worst_w) = (0.0f32, 0.0f32, 0.0f32);
    let mut elbow_min = 9.0f32;
    let mut knee_max = -9.0f32;
    for k in 0..600 {
        s.step();
        for ri in 0..sim::ragdoll::MAX_RAG {
            if s.rags[ri].active {
                worst_sep = worst_sep.max(s.ragdoll_separation(ri));
                let (v, w, ok) = s.ragdoll_max_speeds(ri);
                check!(ok, "tick {}: non-finite body state", k);
                worst_v = worst_v.max(v);
                worst_w = worst_w.max(w);
                let hg = s.ragdoll_hinges(ri);
                elbow_min = elbow_min.min(hg[0]).min(hg[1]);
                knee_max = knee_max.max(hg[2]).max(hg[3]);
            }
        }
        snapshot_ok(&s)?;
    }
    println!("    10 s: joint separation max {:.1} mm, body speed max {:.1} m/s, angular max {:.1} rad/s", worst_sep * 1000.0, worst_v, worst_w);
    println!("    elbow min {:.2} rad (limit 0), knee max {:.2} rad (limit 0)", elbow_min, knee_max);
    check!(worst_sep < 0.04, "joint separation {} m", worst_sep);
    check!(worst_v < 14.5 && worst_w < 33.0, "velocities too high: {} {}", worst_v, worst_w);
    check!(elbow_min > -0.35, "elbow bends backwards: {}", elbow_min);
    check!(knee_max < 0.35, "knee bends backwards: {}", knee_max);
    check!(s.people[a].health > 0.0, "shove must not hurt");
    Ok(())
}

fn shove_trial(seed: u32, dv: f32) -> Result<(Outcome, bool, f32), String> {
    let mut s = flat_world();
    s.rng = Rng::new(seed as u64 * 31 + 5);
    let pos = V3::new(8.0 + (seed % 5) as f32 * 4.0, 0.0, 20.0 + (seed % 3) as f32 * 8.0);
    let p = s.debug_spawn_person(pos, 1).ok_or("no person")?;
    idle(&mut s, 20);
    let ang = seed as f32 * 2.399;
    s.shove_person(p, V3::new(ang.cos(), 0.0, ang.sin()), dv);
    let mut fell = false;
    let mut stand = 0.0;
    for _ in 0..1200 {
        s.step();
        let r = s.people[p].rag;
        if r != NO_RAG && s.rags[r].fell {
            fell = true;
        }
        if s.people[p].mode == Mode::Anim && s.people[p].blend_t <= 0.0 {
            stand = s.people[p].parts[bone::PELVIS].p.y - s.people[p].pos.y;
            break;
        }
    }
    let ok = s.people[p].mode == Mode::Anim;
    let d = s.people[p].dims.stand_pelvis_y();
    Ok((if ok { s.people[p].outcome } else { Outcome::None }, fell, stand / d))
}

fn t_shove_outcomes() -> TestResult {
    let n = 20;
    let (mut light_rec, mut light_fell, mut hard_fell, mut hard_up, mut hard_stand_bad) = (0, 0, 0, 0, 0);
    for k in 0..n {
        let dv = 1.0 + 0.8 * (k as f32 / n as f32); // 1.0 .. 1.8 m/s, what a walking shove gives
        let (o, fell, _) = shove_trial(k + 1, dv)?;
        if o == Outcome::Recovered && !fell {
            light_rec += 1;
        }
        if fell {
            light_fell += 1;
        }
    }
    for k in 0..n {
        let dv = 3.2 + 1.4 * (k as f32 / n as f32); // sprint shove
        let (o, fell, st) = shove_trial(100 + k, dv)?;
        if fell {
            hard_fell += 1;
        }
        if fell && o == Outcome::GotUp {
            hard_up += 1;
            if st < 0.85 {
                hard_stand_bad += 1;
            }
        }
    }
    println!("    light shoves (1.0-1.8 m/s): {}/{} recovered on their feet, {} fell", light_rec, n, light_fell);
    println!("    hard shoves (3.2-4.6 m/s): {}/{} fell, {}/{} of those got up (standing height ok in {})", hard_fell, n, hard_up, hard_fell, hard_up - hard_stand_bad);
    check!(light_rec * 10 >= n * 8, "only {}/{} light shoves recovered", light_rec, n);
    check!(hard_fell * 10 >= n * 9, "only {}/{} hard shoves fell", hard_fell, n);
    check!(hard_up * 10 >= hard_fell * 9, "only {}/{} survivors got up", hard_up, hard_fell);
    check!(hard_stand_bad == 0, "{} people finished get-up too low", hard_stand_bad);
    Ok(())
}

fn t_shots_wounds_cap() -> TestResult {
    let mut s = flat_world();
    let mut ids = Vec::new();
    for k in 0..12 {
        let p = V3::new(6.0 + (k % 4) as f32 * 3.0, 0.0, 18.0 + (k / 4) as f32 * 6.0);
        ids.push(s.debug_spawn_person(p, 1).unwrap());
    }
    idle(&mut s, 20);
    // shoot each with the real camera ray path: aim straight at the person's torso from a spot 6 m away
    let mut maxrag = 0;
    let mut dead = 0;
    let mut wounded = 0;
    for (n, &pi) in ids.iter().enumerate() {
        let target = s.people[pi].parts[bone::TORSO].p;
        let from = target + V3::new(0.0, 0.1, 6.0);
        s.people[0].pos = V3::new(from.x, 0.0, from.z + 1.0);
        let dir = (target - from).normalize();
        s.cam.yaw = yaw_of_dir(flat(dir));
        s.cam.pitch = dir.y.asin();
        s.step(); // camera is recomputed in step; place the ray origin explicitly through the player aim below
        let head_shot = n % 3 == 0;
        let bone_hit = if head_shot { bone::HEAD } else if n % 3 == 1 { bone::TORSO } else { bone::LARM_L };
        let at = s.people[pi].parts[bone_hit].p;
        s.hit_person(pi, bone_hit, at, dir);
        s.hit_person(pi, bone_hit, at, dir);
        for _ in 0..30 {
            s.step();
            let active = s.snapshot()[h::RAGDOLLS] as usize;
            maxrag = maxrag.max(active);
            check!(active <= 8, "{} ragdolls active", active);
        }
    }
    for &pi in &ids {
        if s.people[pi].health <= 0.0 {
            dead += 1;
        } else {
            wounded += 1;
        }
    }
    idle(&mut s, 240);
    println!("    12 shot, {} dead / {} wounded, max simultaneous ragdolls {}", dead, wounded, maxrag);
    check!(maxrag <= 8, "cap exceeded");
    check!(dead > 0 && wounded > 0, "expected both dead and wounded");
    // the real camera-ray path must hit a standing person too
    let mut s = flat_world();
    let t = s.debug_spawn_person(V3::new(10.0, 0.0, 30.0), 1).unwrap();
    idle(&mut s, 10);
    let torso = s.people[t].parts[bone::TORSO].p;
    s.people[0].pos = V3::new(10.0, 0.0, 36.0);
    s.cam.yaw = 0.0;
    s.cam.pitch = 0.0;
    s.step();
    // put the eye on the line to the torso by setting the view angles from the real eye position
    let eye = s.cam.eye;
    let d = (torso - eye).normalize();
    s.cam.yaw = yaw_of_dir(flat(d));
    s.cam.pitch = d.y.asin();
    s.step(); // eye moves with yaw, so iterate: aim from the new eye
    for _ in 0..4 {
        let eye = s.cam.eye;
        let d = (torso - eye).normalize();
        s.cam.yaw = yaw_of_dir(flat(d));
        s.cam.pitch = d.y.asin();
        s.step();
    }
    let hp0 = s.people[t].health;
    press(&mut s, inp::PRESSED_SHOOT);
    s.step();
    check!(s.people[t].health < hp0 || s.people[t].mode != Mode::Anim, "camera-ray shot missed a person standing 6 m away");
    Ok(())
}

fn t_player_ragdoll() -> TestResult {
    let mut s = flat_world();
    idle(&mut s, 30);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    idle(&mut s, 60);
    press(&mut s, inp::PRESSED_RAGDOLL);
    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 5);
    check!(s.people[0].mode == Mode::Ragdoll, "player not ragdolled");
    let mut worst_sep = 0.0f32;
    for _ in 0..180 {
        s.step();
        for ri in 0..8 {
            worst_sep = worst_sep.max(s.ragdoll_separation(ri));
        }
        snapshot_ok(&s)?;
    }
    press(&mut s, inp::PRESSED_RAGDOLL);
    let mut up = false;
    for _ in 0..300 {
        s.step();
        if s.people[0].mode == Mode::Anim && s.people[0].blend_t <= 0.0 {
            up = true;
            break;
        }
    }
    check!(up, "player never got up");
    idle(&mut s, 30);
    let a = pos_h(&s);
    set_move(&mut s, 0, 1000, 0);
    idle(&mut s, 60);
    check!((pos_h(&s) - a).length() > 1.0, "player cannot move after getting up");
    println!("    player ragdoll: separation max {:.1} mm, got up and walks again", worst_sep * 1000.0);
    Ok(())
}

fn t_people_proportions() -> TestResult {
    let mut rng = Rng::new(5);
    let (mut lo, mut hi) = (9.0f32, 0.0f32);
    for _ in 0..300 {
        let mut p = Person::empty();
        p.roll_look(&mut rng, 1 + rng.below(2) as u8, false);
        let d = &p.dims;
        check!(d.h >= 1.55 && d.h <= 1.95, "height {}", d.h);
        let top = d.stand_top();
        check!(top > d.h * 0.95 && top < d.h * 1.06, "top {} vs height {}", top, d.h);
        lo = lo.min(d.h);
        hi = hi.max(d.h);
        check!(d.build >= 0.85 && d.build <= 1.2, "build {}", d.build);
    }
    println!("    300 rolled people: heights {:.2}..{:.2} m", lo, hi);
    Ok(())
}

fn t_crowd_perf() -> TestResult {
    let mut s = city(3);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    let n = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active).count();
    check!(n >= 55 && n <= 62, "crowd after spawn: {}", n);
    // walk around so the crowd recycles
    set_move(&mut s, 0, 1000, 0);
    let mut times = Vec::with_capacity(900);
    let mut spawned_in_view = 0;
    let mut spawn_checks = 0;
    for _ in 0..900 {
        let t = Instant::now();
        s.step();
        times.push(t.elapsed().as_secs_f64() * 1000.0);
        for k in 1..sim::person::MAX_PEOPLE {
            let p = &s.people[k];
            if p.active && p.age < 0.02 && p.mode == Mode::Anim {
                spawn_checks += 1;
                let d = flat(p.pos - s.people[0].pos).length();
                let f = flat(s.cam.forward()).normalize_or_zero();
                let to = flat(p.pos - s.cam.eye);
                if d < 80.0 && to.dot(f) / to.length().max(1e-3) > 0.40 {
                    spawned_in_view += 1;
                }
            }
        }
    }
    let avg = times.iter().sum::<f64>() / times.len() as f64;
    let worst = times.iter().cloned().fold(0.0, f64::max);
    let mut sorted = times.clone();
    sorted.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let p99 = sorted[sorted.len() * 99 / 100];
    let now = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].era == 1).count();
    let full = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].tier == 0).count();
    println!("    60 people, 900 ticks walking: avg {:.3} ms, p99 {:.3} ms, worst {:.3} ms (native)", avg, p99, worst);
    println!("    crowd now {}, full-AI tier {}, spawned during run {} (in view: {} of {} checks), recycled {}", now, full, s.stats.spawns, spawned_in_view, spawn_checks, s.stats.recycles);
    check!(spawned_in_view == 0, "{} people spawned in view", spawned_in_view);
    check!(full <= 40, "full tier {}", full);
    check!(now >= 50, "crowd shrank to {}", now);
    check!(avg < 5.0, "average step {} ms exceeds the 5 ms budget", avg);
    // eight ragdolls at once
    let mut ids = Vec::new();
    for k in 1..sim::person::MAX_PEOPLE {
        if s.people[k].active && s.people[k].tier == 0 && s.people[k].mode == Mode::Anim && ids.len() < 8 {
            ids.push(k);
        }
    }
    for &k in &ids {
        s.shove_person(k, V3::new(1.0, 0.0, 0.2), 4.5);
    }
    let mut t2 = Vec::new();
    for _ in 0..240 {
        let t = Instant::now();
        s.step();
        t2.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    let avg2 = t2.iter().sum::<f64>() / t2.len() as f64;
    let worst2 = t2.iter().cloned().fold(0.0, f64::max);
    println!("    with {} ragdolls falling: avg {:.3} ms, worst {:.3} ms (native)", s.active_ragdolls(), avg2, worst2);
    check!(avg2 < 5.0, "ragdoll step average {} ms", avg2);
    Ok(())
}

fn t_era_switch_safety() -> TestResult {
    let mut s = Sim::new(8);
    let mut w = city_chunk(0, 0, 3);
    // a block that only exists in the future, exactly where the player stands
    w.boxc([8.0, 1.5, 8.0], [3.0, 1.5, 3.0], ct::era::FUTURE as u32);
    add(&mut s, 0, 0, &w);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    check!(s.player_free(player(&s), false), "start must be free in the present");
    idle(&mut s, 10);
    let before = player(&s);
    press(&mut s, inp::PRESSED_SWITCH);
    s.step();
    let after = player(&s);
    check!(s.player_free(after, false), "player still inside the future block at {:?}", after);
    check!(s.snapshot()[h::ERA] == 2, "era");
    let moved = (after - before).length();
    check!(moved < 4.6, "pushed {} m, nearest free spot is about 3.3 m away", moved);
    check!(s.snapshot()[h::COUNT] > 0, "instances");
    println!("    switch into a solid: pushed {:.2} m to the nearest free spot", moved);
    // many switches while moving: never stuck, never NaN
    let mut rng = Rng::new(3);
    for k in 0..20 {
        set_move(&mut s, rng.below(2001) as i32 - 1000, rng.below(2001) as i32 - 1000, 0);
        idle(&mut s, 20 + rng.below(40) as usize);
        press(&mut s, inp::PRESSED_SWITCH);
        s.step();
        check!(s.player_free(player(&s), s.pl.crouched), "switch {}: player in a collider", k);
        snapshot_ok(&s)?;
    }
    Ok(())
}

fn hash_snapshot(s: &Sim) -> u64 {
    let sn = s.snapshot();
    let n = sn[h::COUNT] as usize;
    let mut x = 0xcbf29ce484222325u64;
    let mut feed = |w: u32| {
        x ^= w as u64;
        x = x.wrapping_mul(0x100000001b3);
    };
    for w in 0..ct::SNAP_HEADER_WORDS {
        if w != h::STEP_MS {
            feed(sn[w]);
        }
    }
    for w in 0..n * ct::INSTANCE_WORDS {
        feed(sn[ct::SNAP_HEADER_WORDS + w]);
    }
    x
}

fn scripted(seed: u32, ticks: usize) -> Result<(u64, usize), String> {
    let mut s = city(2);
    s.rng = Rng::new(seed as u64);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    let mut rng = Rng::new(1234);
    let mut maxn = 0;
    for k in 0..ticks {
        if k % 30 == 0 {
            let b = (if rng.chance(0.3) { ct::button::SPRINT } else { 0 } | if rng.chance(0.2) { ct::button::AIM } else { 0 } | if rng.chance(0.1) { ct::button::CROUCH } else { 0 }) as i32;
            set_move(&mut s, rng.below(2001) as i32 - 1000, rng.below(2001) as i32 - 1000, b);
        }
        s.input[inp::LOOK_X] = s.input[inp::LOOK_X].wrapping_add((rng.below(30001) as i32 - 15000) * 8);
        s.input[inp::LOOK_Y] = s.input[inp::LOOK_Y].wrapping_add((rng.below(10001) as i32 - 5000) * 8);
        if rng.chance(0.01) {
            press(&mut s, inp::PRESSED_JUMP);
        }
        if rng.chance(0.012) {
            press(&mut s, inp::PRESSED_SHOVE);
        }
        if rng.chance(0.012) {
            press(&mut s, inp::PRESSED_SHOOT);
        }
        if rng.chance(0.002) {
            press(&mut s, inp::PRESSED_RAGDOLL);
        }
        if rng.chance(0.002) {
            press(&mut s, inp::PRESSED_SWITCH);
        }
        s.step();
        if k % 7 == 0 {
            snapshot_ok(&s).map_err(|e| format!("tick {}: {}", k, e))?;
        }
        maxn = maxn.max(s.snapshot()[h::COUNT] as usize);
        let p = player(&s);
        if !p.is_finite() || p.y < -1.0 || p.y > 100.0 {
            return Err(format!("tick {}: player at {:?}", k, p));
        }
        if s.snapshot()[h::RAGDOLLS] > 8 {
            return Err("more than 8 ragdolls".into());
        }
    }
    Ok((hash_snapshot(&s), maxn))
}

fn t_soak_and_determinism() -> TestResult {
    let t = Instant::now();
    let (a, maxn) = scripted(11, 3600)?;
    println!("    60 s soak with random move/look/jump/shove/shoot/ragdoll/era inputs: no NaN, max {} instances, {:.1} s wall", maxn, t.elapsed().as_secs_f64());
    let (b, _) = scripted(11, 3600)?;
    check!(a == b, "same seed and inputs gave different snapshots: {:x} vs {:x}", a, b);
    let (c, _) = scripted(12, 600)?;
    let (d, _) = scripted(11, 600)?;
    check!(c != d, "different seeds should differ");
    println!("    deterministic: two runs of the same seed hash to {:016x}", a);
    Ok(())
}

fn t_snapshot_layout() -> TestResult {
    let mut s = city(2);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    s.step();
    let sn = s.snapshot().to_vec();
    check!(sn[h::TICK] == 1, "tick {}", sn[h::TICK]);
    let n = sn[h::COUNT] as usize;
    check!(n > 100, "count {}", n);
    let mut seen = std::collections::HashSet::new();
    let mut nointerp = 0;
    let mut persons = std::collections::HashSet::new();
    for k in 0..n {
        let o = ct::SNAP_HEADER_WORDS + k * ct::INSTANCE_WORDS;
        let w = &sn[o..o + ct::INSTANCE_WORDS];
        check!(w[i::ENTITY] != 0, "entity 0 at instance {}", k);
        check!(seen.insert(w[i::ENTITY]), "duplicate entity {}", w[i::ENTITY]);
        check!((w[i::MESH] as usize) < ct::mesh::COUNT, "mesh {}", w[i::MESH]);
        check!((w[i::MATERIAL] as usize) < ct::material::COUNT, "material {}", w[i::MATERIAL]);
        let em = w[i::FLAGS] & 3;
        check!(em == 1 || em == 2 || em == 3, "era mask {}", em);
        check!(w[i::TINT] >> 24 == 255, "tint alpha");
        let q = [bf(w[i::ROT]), bf(w[i::ROT + 1]), bf(w[i::ROT + 2]), bf(w[i::ROT + 3])];
        let l = (q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]).sqrt();
        check!((l - 1.0).abs() < 2e-3, "quaternion length {}", l);
        for s3 in 0..3 {
            check!(bf(w[i::SCALE + s3]) > 0.0, "scale");
        }
        if w[i::FLAGS] & ct::flag::NO_INTERPOLATE as u32 != 0 {
            nointerp += 1;
        }
        if w[i::ENTITY] < 0x1_0000 {
            persons.insert((w[i::ENTITY] - 1) / 32);
        }
    }
    check!(nointerp == n, "all instances are new on the first tick, flagged {} of {}", nointerp, n);
    // 16 parts per person at most, 15 at least
    let people = persons.len();
    check!(n >= people * 15 && n <= people * 16 + 40, "{} instances for {} people", n, people);
    check!(sn[h::PEOPLE] as usize + 1 == people, "PEOPLE {} vs {}", sn[h::PEOPLE], people);
    // second tick: no flags on survivors
    s.step();
    let sn2 = s.snapshot();
    let n2 = sn2[h::COUNT] as usize;
    let mut flagged = 0;
    for k in 0..n2 {
        if sn2[ct::SNAP_HEADER_WORDS + k * ct::INSTANCE_WORDS + i::FLAGS] & ct::flag::NO_INTERPOLATE as u32 != 0 {
            flagged += 1;
        }
    }
    check!(flagged == 0, "{} instances still flagged on tick 2", flagged);
    // player is in both eras, crowd members in one
    let pf = sn2[ct::SNAP_HEADER_WORDS + i::FLAGS] & 3;
    check!(pf == 3, "player era mask {}", pf);
    check!(sn2[h::BODIES] > 0, "bodies header");
    // era mask of crowd follows the current era
    let mut other = 0;
    for k in 0..n2 {
        let o = ct::SNAP_HEADER_WORDS + k * ct::INSTANCE_WORDS;
        if sn2[o + i::ENTITY] > 32 && sn2[o + i::ENTITY] < 0x1_0000 && sn2[o + i::FLAGS] & 3 != 1 {
            other += 1;
        }
    }
    check!(other == 0, "crowd of the wrong era in the snapshot");
    // events: a shove emits SHOVE
    press(&mut s, inp::PRESSED_SHOVE);
    s.step();
    let sn3 = s.snapshot();
    let ne = sn3[h::EVENT_COUNT] as usize;
    let mut got = false;
    for e in 0..ne {
        if sn3[h::EVENTS + e * ct::EVENT_WORDS] == ct::event::SHOVE as u32 {
            got = true;
        }
    }
    check!(got, "no SHOVE event");
    // header sanity
    let fov = bf(sn3[h::CAM_FOV]);
    check!(fov > 0.5 && fov < 1.4, "fov {}", fov);
    println!("    {} instances for {} people (+props), flags/entities/quaternions ok, events ok", n, people);
    Ok(())
}

fn t_malformed() -> TestResult {
    use sim::*;
    sim_init(1);
    let word = |x: f32| x.to_bits();
    // nothing but junk must never panic
    sim_add_chunk(0, 0, 0, 5, 0, 0, 0, 0); // null pointer with a count
    sim_add_chunk(0, 0, 4, 1, 0, 0, 0, 0); // misaligned pointer
    sim_add_chunk(i32::MAX, i32::MIN, 0, 0, 0, 0, 0, 0);
    sim_add_chunk(0, 0, 16, u32::MAX, 16, u32::MAX, 16, u32::MAX);
    sim_add_chunk(5, 5, 0, 0, 0, 0, 0, 0);
    // records with NaN, inf, negative extents, zero quaternion, bad era, bad shape, bad edges
    let nan = f32::NAN;
    let recs: Vec<[u32; 12]> = vec![
        [word(nan), 0, 0, 0, 0, 0, 0, word(1.0), word(1.0), word(1.0), word(1.0), 3],
        [0, 0, 0, 0, 0, 0, 0, word(1.0), word(f32::INFINITY), word(1.0), word(1.0), 3],
        [0, 0, 0, 0, 0, 0, 0, word(1.0), word(-1.0), word(1.0), word(1.0), 3],
        [0, 0, 0, 0, 0, 0, 0, 0, word(1.0), word(1.0), word(1.0), 3],
        [0, 0, 0, 0, 0, 0, 0, word(1.0), word(1.0), word(1.0), word(1.0), 0],
        [0, 0, 0, 9, 0, 0, 0, word(1.0), word(1.0), word(1.0), word(1.0), 3],
        [word(1e30), 0, 0, 0, 0, 0, 0, word(1.0), word(1.0), word(1.0), word(1.0), 3],
        [word(5.0), word(1.0), word(5.0), 0, 0, 0, 0, word(1.0), word(1.0), word(1.0), word(1.0), 3], // the one good record
    ];
    let flatc: Vec<u32> = recs.iter().flatten().copied().collect();
    let nodes: Vec<u32> = vec![word(0.0), word(0.0), word(0.0), 3, word(nan), 0, 0, 3, word(2.0), 0, 0, 0, word(4.0), 0, 0, 3];
    let edges: Vec<u32> = vec![0, 0, 0, 1, 0, 99, u32::MAX, 0, 0, 3, 3, 0];
    let cp = sim_alloc((flatc.len() * 4) as u32);
    let np = sim_alloc((nodes.len() * 4) as u32);
    let ep = sim_alloc((edges.len() * 4) as u32);
    check!(cp != 0 && np != 0 && ep != 0, "alloc");
    unsafe {
        std::ptr::copy_nonoverlapping(flatc.as_ptr(), cp as *mut u32, flatc.len());
        std::ptr::copy_nonoverlapping(nodes.as_ptr(), np as *mut u32, nodes.len());
        std::ptr::copy_nonoverlapping(edges.as_ptr(), ep as *mut u32, edges.len());
    }
    sim_add_chunk(0, 0, cp, recs.len() as u32, np, 4, ep, 6);
    sim_add_chunk(0, 0, cp, recs.len() as u32, np, 4, ep, 6); // replacing a chunk
    sim_free(cp, (flatc.len() * 4) as u32);
    sim_free(np, (nodes.len() * 4) as u32);
    sim_free(ep, (edges.len() * 4) as u32);
    sim_remove_chunk(0, 0);
    sim_remove_chunk(123, 456);
    sim_spawn(f32::NAN, 0.0, 0.0, 0.0);
    sim_spawn(0.0, 0.0, 0.0, 0.0);
    for _ in 0..30 {
        sim_step();
    }
    check!(sim_contract_version() == ct::CONTRACT_VERSION as u32, "version");
    check!(sim_input() != 0 && sim_snapshot() != 0, "pointers");
    // and the Rust API reports what it rejected
    let mut s = Sim::new(1);
    let r = s.add_chunk(0, 0, &flatc, &nodes, &edges);
    check!(r.is_ok(), "chunk with bad records is accepted record by record");
    check!(s.world.rejected_records >= 9, "rejected {}", s.world.rejected_records);
    check!(s.world.live_nodes == 2, "live nodes {}", s.world.live_nodes);
    check!(s.add_chunk(1_000_000, 0, &[], &[], &[]).is_err(), "absurd chunk coordinate accepted");
    check!(s.add_chunk(0, 1, &vec![0u32; 12 * 9000], &[], &[]).is_err(), "too many colliders accepted");
    // the good box exists: a body falls onto it
    s.crowd_target = 0;
    s.spawn(30.0, 0.0, 30.0, 0.0);
    let k = s.spawn_test_prop(1, V3::new(5.0, 4.0, 5.0), 0.25).unwrap();
    idle(&mut s, 120);
    let y = s.prop_position(k).y;
    check!(y > 2.2 && y < 2.4, "prop should rest on the one valid collider (top y=2), got {}", y);
    println!("    junk pointers, NaN/inf/negative/zero-quaternion colliders, bad edges and absurd counts: rejected without panic ({} records)", s.world.rejected_records);
    Ok(())
}

fn t_people_behaviour() -> TestResult {
    let mut s = city(3);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    // walkers actually move along the graph and stay near it
    let start: Vec<V3> = (1..sim::person::MAX_PEOPLE).map(|k| s.people[k].pos).collect();
    idle(&mut s, 600);
    let mut moved = 0;
    let mut total = 0;
    for k in 1..sim::person::MAX_PEOPLE {
        if s.people[k].active && s.people[k].age > 9.5 {
            total += 1;
            if (s.people[k].pos - start[k - 1]).length() > 5.0 {
                moved += 1;
            }
        }
    }
    check!(total > 20 && moved * 2 > total, "only {} of {} walkers moved", moved, total);
    // shots frighten people nearby: they flee fast and someone screams
    let before = s.snapshot()[h::TICK];
    let _ = before;
    press(&mut s, inp::PRESSED_SHOOT);
    let mut scream = false;
    for _ in 0..5 {
        s.step();
        let sn = s.snapshot();
        for e in 0..sn[h::EVENT_COUNT] as usize {
            if sn[h::EVENTS + e * ct::EVENT_WORDS] == ct::event::SCREAM as u32 {
                scream = true;
            }
        }
    }
    let fleeing = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].ai.beh == Beh::Flee).count();
    idle(&mut s, 60);
    let fast = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].speed > 3.5).count();
    println!("    walkers moved {}/{}, after a shot {} fleeing, {} running, scream event {}", moved, total, fleeing, fast, scream);
    check!(fleeing > 3 && fast > 2, "shot did not cause panic");
    check!(scream, "no scream event");
    Ok(())
}

fn main() {
    let tests: Vec<(&str, fn() -> TestResult)> = vec![
        ("walking, sprint, jump, steps, slope and wall collision", t_walk_and_wall),
        ("crossing a chunk edge and walk-graph joins", t_chunk_edge),
        ("era-only colliders (player and bodies)", t_era_colliders),
        ("camera never inside a wall", t_camera),
        ("people proportions and looks", t_people_proportions),
        ("snapshot layout and events", t_snapshot_layout),
        ("malformed input is rejected", t_malformed),
        ("ragdoll joint integrity for 10 s", t_ragdoll_integrity),
        ("shove outcomes: recover, fall, get up", t_shove_outcomes),
        ("shots, wounds and the cap of 8 ragdolls", t_shots_wounds_cap),
        ("player ragdoll and get-up", t_player_ragdoll),
        ("crowd behaviour", t_people_behaviour),
        ("era switch safety", t_era_switch_safety),
        ("60 people step time", t_crowd_perf),
        ("60 s soak and determinism", t_soak_and_determinism),
    ];
    let filter = std::env::args().nth(1).filter(|a| !a.starts_with('-'));
    let mut failed = 0;
    for (name, f) in tests {
        if let Some(fl) = &filter {
            if !name.contains(fl.as_str()) {
                continue;
            }
        }
        let t = Instant::now();
        let r = std::panic::catch_unwind(f);
        let secs = t.elapsed().as_secs_f64();
        match r {
            Ok(Ok(())) => println!("[PASS] {} ({:.1} s)", name, secs),
            Ok(Err(e)) => {
                failed += 1;
                println!("[FAIL] {} ({:.1} s): {}", name, secs, e);
            }
            Err(_) => {
                failed += 1;
                println!("[FAIL] {} ({:.1} s): panicked", name, secs);
            }
        }
    }
    if failed > 0 {
        println!("{} test(s) failed", failed);
        std::process::exit(1);
    }
    println!("all tests passed");
}
