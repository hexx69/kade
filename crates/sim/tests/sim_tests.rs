//! Native tests for the simulation core. Custom harness so results and measured numbers always print under `pnpm sim`.
use sim::contract as ct;
use sim::contract::{h, i, inp};
use sim::person::*;
use sim::rig::bone;
use sim::util::*;
use ::sim::Sim;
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
    s.input[inp::CROWD] = 60;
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
    s.input[inp::CROWD] = 0;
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
    s.input[inp::CROWD] = 0;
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
    for _ in 0..240 {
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
    check!(yr > 1.2, "ramp climbed only {} m, feet {:?}, velocity {:?}", yr, player(&s), s.pl.vel);
    println!("    step climbed to {:.2} m, ramp to {:.2} m", ystep, yr);
    snapshot_ok(&s)
}

fn t_chunk_edge() -> TestResult {
    let mut s = Sim::new(2);
    let c0 = city_chunk(0, 0, 3);
    let mut c1 = city_chunk(1, 0, 3);
    c1.boxc([76.0, 1.5, 8.0], [0.5, 1.5, 10.0], 3); // wall in chunk 1 at x=75.5
    add(&mut s, 0, 0, &c0);
    s.input[inp::CROWD] = 0;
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
    s.input[inp::CROWD] = 0;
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
    s2.input[inp::CROWD] = 0;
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
    s.input[inp::CROWD] = 0;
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
    check!(fov_min < 0.70 && fov_max > 0.86, "aim/normal FOV range not used: {} {}", fov_min, fov_max);
    snapshot_ok(&s)
}

fn flat_world() -> Box<Sim> {
    let mut s = city(2);
    s.input[inp::CROWD] = 0;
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
    check!(worst_v > 1.0, "test did not exercise any moving ragdoll");
    check!(worst_sep < 0.03, "joint separation {} m", worst_sep);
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
    idle(&mut s, 60);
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
        let era = 1 + rng.below(2) as u8;
        p.roll_look(&mut rng, era, false);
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
        if s.people[k].active && s.people[k].mode == Mode::Anim && ids.len() < 8 {
            ids.push(k);
        }
    }
    for &k in &ids {
        s.shove_person(k, V3::new(1.0, 0.0, 0.2), 4.5);
    }
    let initial_ragdolls = s.active_ragdolls();
    check!(initial_ragdolls == 8, "only {} ragdolls activated for stress test", initial_ragdolls);
    let mut t2 = Vec::new();
    for _ in 0..240 {
        let t = Instant::now();
        s.step();
        t2.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    let avg2 = t2.iter().sum::<f64>() / t2.len() as f64;
    let worst2 = t2.iter().cloned().fold(0.0, f64::max);
    println!("    with {} ragdolls falling: avg {:.3} ms, worst {:.3} ms (native)", initial_ragdolls, avg2, worst2);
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
    s.spawn_test_prop(ct::era::PRESENT as u32, V3::new(11.0, 0.4, 11.0), 0.3).unwrap();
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
    use ::sim::{sim_add_chunk, sim_alloc, sim_contract_version, sim_free, sim_init, sim_input, sim_remove_chunk, sim_snapshot, sim_spawn, sim_step};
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
    s.input[inp::CROWD] = 0;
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
    let mut first_notice = 0;
    for tick in 1..=74 {
        s.step();
        if first_notice == 0 && s.people.iter().any(|p| p.active && p.life.stage == sim::street::Stage::Notice) { first_notice = tick; }
        let sn = s.snapshot();
        for e in 0..sn[h::EVENT_COUNT] as usize {
            if sn[h::EVENTS + e * ct::EVENT_WORDS] == ct::event::SCREAM as u32 {
                scream = true;
            }
        }
    }
    let fleeing = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].ai.beh == Beh::Flee).count();
    let fast = (1..sim::person::MAX_PEOPLE).filter(|&k| s.people[k].active && s.people[k].speed > 3.5).count();
    println!("    walkers moved {}/{}, after a shot {} fleeing, {} running, scream event {}", moved, total, fleeing, fast, scream);
    check!(fleeing > 3 && fast > 2, "shot did not cause panic");
    check!(scream, "no scream event");
    check!((10..=37).contains(&first_notice), "first notice after {} ticks", first_notice);
    println!("    first crowd reaction after {:.0} ms", first_notice as f32 * 1000.0 / ct::TICK_HZ as f32);
    Ok(())
}

fn t_review() -> TestResult {
    let mut s = flat_world();
    let mut w = W::default();
    w.boxc([10.0, 0.2, 15.0], [2.0, 0.2, 2.0], ct::era::FUTURE as u32);
    add(&mut s, 0, 0, &w);
    idle(&mut s, 10);
    let camera = (s.cam.eye, s.cam.yaw, s.cam.pitch);
    let p = player(&s);
    let eye = V3::new(10.0, 2.01, 16.5);
    let (yaw, pitch) = (0.0f32, -0.28f32);
    s.review(true, eye, yaw, pitch, ct::era::FUTURE as u32, true);
    set_move(&mut s, 0, 1000, 0);
    s.input[inp::LOOK_X] += 300_000;
    s.step();

    let words = s.snapshot();
    let v = |offset| V3::new(bf(words[offset]), bf(words[offset + 1]), bf(words[offset + 2]));
    check!(v(h::CAM_POS) == eye && words[h::CAM_YAW] == yaw.to_bits() && words[h::CAM_PITCH] == pitch.to_bits(), "review must publish the exact camera pose");
    check!(words[h::ERA] == ct::era::FUTURE as u32 && bf(words[h::ERA_BLEND]) == 1.0, "review era");
    check!(player(&s) == p && words[i::FLAGS + ct::SNAP_HEADER_WORDS] & ct::flag::NO_INTERPOLATE as u32 != 0, "review moved player or failed to mark camera cut");
    let subject = s.people.iter().find(|p| p.active && !p.is_player).ok_or("subject missing")?;
    check!((subject.pos - V3::new(10.0, 0.4, 15.0)).length() < 0.002, "review subject location {:?}", subject.pos);
    check!(fwd_of_yaw(subject.yaw).dot(flat(eye - subject.pos).normalize()) > 0.999, "review subject should face the camera");
    for foot in [bone::FOOT_L, bone::FOOT_R] {
        let sole = subject.parts[foot].p.y - subject.dims.foot_h * 0.5;
        check!((sole - 0.4).abs() < 0.002, "review foot off ground {}", sole);
    }

    s.review(false, V3::ZERO, 0.0, 0.0, 0, false);
    s.step();
    let words = s.snapshot();
    check!(words[h::CAM_POS] == fb(camera.0.x) && words[h::CAM_POS + 1] == fb(camera.0.y) &&
        words[h::CAM_POS + 2] == fb(camera.0.z) && words[h::CAM_YAW] == fb(camera.1) &&
        words[h::CAM_PITCH] == fb(camera.2), "player camera was not restored exactly");
    check!(words[h::PEOPLE] == 0 && player(&s) == p, "review subject remained or player moved");
    println!("    exact camera cut, future ground at 0.40 m, facing subject and exact return cut");
    Ok(())
}

fn t_replacement() -> TestResult {
    let mut s = Sim::new(173);
    s.input[inp::CROWD] = 0;
    let mut w = W::default();
    w.boxc([8.0, 0.5, 8.0], [7.0, 0.5, 7.0], ct::era::BOTH as u32);
    let a = w.node([5.0, 1.0, 8.0], ct::era::BOTH as u32);
    let b = w.node([10.0, 1.0, 8.0], ct::era::BOTH as u32);
    w.edge(a, b);
    add(&mut s, 0, 0, &w);
    s.spawn(8.0, 1.0, 8.0, 0.0);
    let walker = s.debug_spawn_person(V3::new(5.0, 1.0, 8.0), ct::era::PRESENT as u32).unwrap();
    idle(&mut s, 30);
    let before = player(&s);
    let gen = s.people[walker].ai.from_gen;
    let mut replacement = w.clone();
    replacement.boxc([13.0, 2.0, 13.0], [0.2, 1.0, 1.0], ct::era::BOTH as u32);
    add(&mut s, 0, 0, &replacement);
    for _ in 0..90 {
        s.step();
        check!(player(&s).y > 1.0 && s.player_free(player(&s), false), "player fell after replacement");
        check!(s.people[walker].active && s.people[walker].pos.y >= 1.0, "walker lost its graph or fell");
    }
    check!((before - player(&s)).length() < 0.02 && gen != s.people[walker].ai.from_gen || s.people[walker].ai.from != a, "replacement moved player or did not relink walker");
    check!(s.world.chunk_count() == 1 && s.world.dangling_links() == 0, "replacement leaked a chunk or node links");
    Ok(())
}

fn t_vision_motion() -> TestResult {
    let mut s = flat_world();
    idle(&mut s, 20);
    let start_z = player(&s).z;
    set_move(&mut s, 0, 1000, 0);
    let mut walk_ticks = 0;
    let mut response = 0;
    for tick in 1..=30 {
        s.step();
        if response == 0 && start_z - player(&s).z > 0.001 { response = tick; }
        if walk_ticks == 0 && s.people[0].speed >= 1.799 { walk_ticks = tick; }
    }
    let follow = (player(&s).z - s.cam.focus.z).abs() / s.people[0].speed;
    idle(&mut s, 50);
    let mut gait = Vec::new();
    let mut cadence = 0;
    let mut worst_slide = 0.0f32;
    let mut prev = [None; 2];
    for _ in 0..300 {
        s.step();
        let p = &s.people[0];
        gait.push(p.parts[bone::PELVIS].p.y);
        cadence += p.anim.planted.iter().filter(|&&planted| planted).count();
        for side in 0..2 {
            let foot = p.parts[bone::FOOT_L + side];
            let flat_foot = (foot.q * V3::Y).dot(V3::Y) > 0.999_99;
            let sole = foot.p.y - p.dims.foot_h * 0.5;
            let at = flat_foot.then_some(foot.p).filter(|_| sole < player(&s).y + 0.003);
            if let (Some(start), Some(to)) = (prev[side], at) {
                worst_slide = worst_slide.max(flat(to - start).length());
            } else {
                prev[side] = at;
            }
        }
    }
    let pelvis = gait.iter().copied().fold(f32::MIN, f32::max) - gait.iter().copied().fold(f32::MAX, f32::min);
    let walk_cadence = cadence as f32 / 5.0;

    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 30);
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    let mut run_ticks = 0;
    for tick in 1..=40 {
        s.step();
        if run_ticks == 0 && s.people[0].speed >= 5.499 { run_ticks = tick; }
    }
    cadence = 0;
    for _ in 0..300 {
        s.step();
        cadence += s.people[0].anim.planted.iter().filter(|&&planted| planted).count();
    }
    let run_cadence = cadence as f32 / 5.0;
    set_move(&mut s, 0, 0, 0);
    let mut stop_ticks = 0;
    for tick in 1..=30 {
        s.step();
        if stop_ticks == 0 && s.people[0].speed <= 0.001 { stop_ticks = tick; }
    }
    let before = player(&s);
    let eye = s.cam.eye;
    press(&mut s, inp::PRESSED_FLY);
    set_move(&mut s, 0, 1000, (ct::button::SPRINT | ct::button::JUMP) as i32);
    idle(&mut s, 10);
    check!(player(&s) == before && s.cam.eye.y > eye.y + 1.0, "fly must leave the player where they were");
    press(&mut s, inp::PRESSED_FLY);
    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 90);
    s.cam.pitch = 0.0;
    s.step();
    let back = (s.cam.eye - player(&s)).dot(-s.cam.forward());
    let right = (s.cam.eye - player(&s)).dot(right_of_yaw(s.cam.yaw));
    let height = s.cam.eye.y - player(&s).y;
    let fov = s.cam.fov.to_degrees();
    set_move(&mut s, 0, 0, ct::button::AIM as i32);
    idle(&mut s, 11);
    let aim = (s.cam.eye - player(&s)).dot(-s.cam.forward());
    println!("    response {} ticks, walk {} ticks, sprint {} ticks, stop {} ticks", response, walk_ticks, run_ticks, stop_ticks);
    println!("    cadence {:.1}/{:.1} steps/s, pelvis travel {:.1} mm, stance slide {:.1} mm", walk_cadence, run_cadence, pelvis * 1000.0, worst_slide * 1000.0);
    println!("    camera back/right/height {:.3}/{:.3}/{:.3} m, fov {:.1}°, follow {:.0} ms, aim {:.3} m after 11 ticks, {:.1}°", back, right, height, fov, follow * 1000.0, aim, s.cam.fov.to_degrees());
    check!(response > 0 && response <= 4 && walk_ticks == 15 && run_ticks == 27 && stop_ticks == 18, "movement timing");
    check!((walk_cadence - 1.8).abs() <= 0.21 && (run_cadence - 2.8).abs() <= 0.21, "gait cadence");
    check!((0.03..=0.04).contains(&pelvis), "pelvis travel {:.1} mm", pelvis * 1000.0);
    check!(worst_slide < 0.02, "stance slide {:.1} mm", worst_slide * 1000.0);
    check!((back - 2.6).abs() < 0.03 && (right - 0.45).abs() < 0.05 && (height - 1.55).abs() < 0.03 &&
        (fov - 50.0).abs() < 0.01 && (0.080..=0.120).contains(&follow) && (aim - 1.3).abs() < 0.03 && (s.cam.fov.to_degrees() - 38.0).abs() < 0.01, "camera targets");
    Ok(())
}

fn t_300_people() -> TestResult {
    let mut s = city(3);
    s.input[inp::CROWD] = 300;
    s.spawn(8.0, 0.0, 8.0, 0.0);
    idle(&mut s, 60);
    check!(s.snapshot()[h::PEOPLE] == 300, "only {} people in 300-person trial", s.snapshot()[h::PEOPLE]);
    set_move(&mut s, 0, 1000, 0);
    let mut total = 0.0f64;
    let mut worst = 0.0f64;
    for _ in 0..900 {
        let start = Instant::now();
        s.step();
        let ms = start.elapsed().as_secs_f64() * 1000.0;
        total += ms;
        worst = worst.max(ms);
    }
    println!("    300 people, 900 ticks: avg {:.3} ms, worst {:.3} ms (native)", total / 900.0, worst);
    s.input[inp::CROWD] = 0;
    s.step();
    check!(s.snapshot()[h::PEOPLE] == 0, "decreasing crowd did not apply");
    Ok(())
}

fn subject_record(pos: V3, yaw: f32, clip: usize, look: u32, seed: u32) -> [u32; ct::ACTOR_WORDS] {
    [fb(pos.x), fb(pos.y), fb(pos.z), fb(yaw), clip as u32, look, ct::era::PRESENT as u32, seed]
}

fn synthetic_clips(ids: &[usize]) -> Vec<u32> {
    let frames = 24;
    let start = 2 + ids.len() * ct::CLIP_HEADER_WORDS;
    let mut words = vec![0; start];
    words[0] = u32::from_le_bytes(*b"KAN1");
    words[1] = ids.len() as u32;
    for (index, &id) in ids.iter().enumerate() {
        use ct::clip::*;
        let header = 2 + index * ct::CLIP_HEADER_WORDS;
        let r = words.len();
        let speed = match id { WALK => 2.0, RUN => 3.0, SPRINT => 4.0, _ => 0.0 };
        let looping = !matches!(id, START | STOP | TURN_LEFT | TURN_RIGHT | GET_UP_FRONT | GET_UP_BACK);
        words[header..header + ct::CLIP_HEADER_WORDS].copy_from_slice(&[
            id as u32, frames as u32, fb(24.0), u32::from(looping), fb(speed), r as u32, 0, 0,
        ]);
        for f in 0..frames {
            let t = f as f32 / frames as f32;
            let wave = (t * PI * 2.0).sin();
            let root = match id {
                SIT => -0.42,
                GET_UP_FRONT | GET_UP_BACK => -0.82 * (1.0 - t),
                WALK | RUN | SPRINT => -0.07 + 0.007 * wave,
                _ => 0.0,
            };
            words.extend([fb(0.0), fb(root), fb(0.0)]);
            for b in 0..ct::bone::COUNT {
                let q = if id == SIT && matches!(b, bone::ULEG_L | bone::ULEG_R) {
                    qx(1.45)
                } else if id == START && b == bone::UARM_L {
                    qz(0.83)
                } else if speed > 0.0 && b == bone::UARM_R {
                    qz(0.35 + speed * 0.13 + 0.04 * wave)
                } else if speed > 0.0 && matches!(b, bone::ULEG_L | bone::ULEG_R) {
                    qx(wave * 0.4 * if b == bone::ULEG_L { 1.0 } else { -1.0 })
                } else {
                    Q::IDENTITY
                };
                words.extend(q.to_array().map(fb));
            }
        }
    }
    words
}

fn t_v4_mocap_actors() -> TestResult {
    use ct::clip::*;
    let mut s = Sim::new(77);
    add(&mut s, 0, 0, &city_chunk(0, 0, ct::era::BOTH as u32));
    let pack = synthetic_clips(&[IDLE, WALK, WALK, RUN, SPRINT, START, STOP, TURN_LEFT, SIT, GET_UP_FRONT, GET_UP_BACK]);
    check!(s.load_clips(&pack), "valid synthetic KAN1 pack rejected");
    check!(!s.load_clips(&pack[..pack.len() - 4]), "truncated animation pack accepted");
    let actor = subject_record(V3::new(9.0, 0.0, 6.0), 0.0, SIT, 104, 104);
    let auto_look = subject_record(V3::new(7.0, 0.0, 11.0), 0.0, LEAN, 0, 192);
    let records = [actor, auto_look].concat();
    s.set_actors(0, 0, &records);
    s.spawn(8.0, 0.0, 8.0, 0.0);
    idle(&mut s, 60);
    let slot = s.people.iter().position(|p| p.active && p.look == 104 && p.actor.is_some()).ok_or("placed actor missing after spawn")?;
    check!(s.crowd_target == 6 && s.snapshot()[h::PEOPLE] == 8 && s.phys.bodies.len() == 0, "approval block must start with six walkers, two placed actors, and no loose bodies");
    let p = &s.people[slot];
    let hip = p.parts[bone::PELVIS].p;
    check!(hip.y < p.dims.stand_pelvis_y() - 0.30 && (p.parts[bone::ULEG_L].q * -V3::Y).z < -0.90,
        "sitting clip was not retargeted into the actor rig {:?}", hip);
    let old_age = p.age;
    check!(s.people.iter().any(|p| p.active && p.actor.is_some() && p.look > 0 && p.pos.z == 11.0), "automatic actor look was not picked");
    s.set_actors(0, 0, &records);
    s.step();
    check!(s.people[slot].age > old_age, "identical chunk update reset the placed actor");
    check!(s.people[slot].look == 104, "look was not preserved");

    set_move(&mut s, 0, 1000, 0);
    idle(&mut s, 15);
    check!((s.people[0].parts[bone::UARM_L].q * -V3::Y).x > 0.45, "start motion was not sampled");
    idle(&mut s, 70);
    let walk = (s.people[0].parts[bone::UARM_R].q * -V3::Y).x;
    let mut previous = s.people[0].parts[bone::UARM_R].q;
    set_move(&mut s, 0, 1000, ct::button::SPRINT as i32);
    let mut facing_jump = 0.0f32;
    for _ in 0..70 {
        s.step();
        let now = s.people[0].parts[bone::UARM_R].q;
        facing_jump = facing_jump.max(rot_err(previous, now).length());
        previous = now;
    }
    let sprint = (s.people[0].parts[bone::UARM_R].q * -V3::Y).x;
    check!(walk > 0.40 && sprint > walk + 0.13 && facing_jump < 0.30,
        "expected gait blending: walk {}, sprint {}, jump {}", walk, sprint, facing_jump);
    let before_shove = s.people[slot].parts[bone::PELVIS].p;
    s.shove_person(slot, V3::X, 3.8);
    check!(s.people[slot].mode == Mode::Ragdoll && (s.people[slot].parts[bone::PELVIS].p - before_shove).length() < 0.005,
        "ragdoll handoff lost the seated pose");
    set_move(&mut s, 0, 0, 0);
    idle(&mut s, 720);
    snapshot_ok(&s)?;
    check!(s.people[slot].mode == Mode::Anim && (s.people[slot].pos - V3::new(9.0, 0.0, 6.0)).length() < 0.15, "seated actor failed to get up and return");
    let leaning = s.people.iter().position(|p| p.active && p.actor.is_some() && p.look != 104).ok_or("leaning actor missing")?;
    let lean_rotation = s.people[leaning].parts[bone::TORSO].q;
    s.shove_person(leaning, V3::X, 3.1);
    check!(s.people[leaning].mode == Mode::Ragdoll &&
        rot_err(lean_rotation, s.people[leaning].parts[bone::TORSO].q).length() < 0.005,
        "ragdoll handoff lost the leaning pose");
    s.remove_chunk(0, 0);
    check!(!s.people[slot].active && !s.people[leaning].active, "actor outlived its chunk");
    println!("    KAN1 validation, default six, seated pose, clip handoff, recovery and chunk ownership");
    Ok(())
}

fn t_living_street() -> TestResult {
    use ct::clip::*;
    use sim::street::Stage;
    let mut s = Sim::new(77);
    s.input[inp::CROWD] = 0;
    let mut w = W::default();
    // A solid wall occludes the listeners from the shove, but its ends are open.
    w.boxc([14.3, 1.2, 7.0], [0.18, 1.2, 1.1], ct::era::BOTH as u32);
    add(&mut s, 0, 0, &w);
    let mut authored = Vec::new();
    let mut homes = Vec::new();
    for k in 0..20u32 {
        let at = match k {
            0 => V3::new(8.0, 0.0, 6.7),
            1 => V3::new(17.1, 0.0, 7.0),
            _ => V3::new(9.0 + (k % 6) as f32 * 1.55, 0.0, 3.5 + (k / 6) as f32 * 2.3),
        };
        let clip = [SIT, LEAN, PHONE, TALK, WORK][k as usize % 5];
        homes.push((at, clip));
        let yaw = yaw_of_dir(V3::new(8.0, 0.0, 7.0) - at);
        authored.extend(subject_record(at, yaw, clip, 50 + k, 102 + k * 53));
    }
    s.set_actors(0, 0, &authored);
    s.spawn(8.0, 0.0, 14.0, PI);
    let ids: Vec<_> = (50..70).map(|look| s.people.iter().position(|p| p.active && p.look == look).unwrap()).collect();
    let mut small = 0u32;
    let mut previous_voice = -9.0f32;
    let mut voice_count = 0;
    for _ in 0..3600 {
        s.step();
        for &i in &ids {
            if let Some(clip) = s.people[i].life.small {
                small |= 1 << clip;
            }
        }
        let sn = s.snapshot();
        for e in 0..sn[h::EVENT_COUNT] as usize {
            if sn[h::EVENTS + e * ct::EVENT_WORDS] == ct::event::BARK as u32 {
                check!(s.time - previous_voice >= 2.19, "voices overlapped");
                previous_voice = s.time;
                voice_count += 1;
            }
        }
    }
    check!(small.count_ones() >= 5, "only {} distinct quiet events", small.count_ones());
    check!(voice_count > 0, "unprompted conversations did not bark");

    s.people[0].pos = V3::new(8.0, 0.021, 8.0);
    s.cam.yaw = 0.0;
    press(&mut s, inp::PRESSED_SHOVE);
    let mut notices = [0; 20];
    let mut relay_only = false;
    for tick in 1..=480 {
        s.step();
        for (k, &i) in ids.iter().enumerate() {
            if notices[k] == 0 && s.people[i].life.stage != Stage::Rest {
                notices[k] = tick;
            }
        }
        relay_only |= s.people[ids[1]].life.hops > 0;
    }
    let heard: Vec<_> = notices.into_iter().filter(|&tick| tick > 0).collect();
    let unique: std::collections::BTreeSet<_> = heard.iter().copied().collect();
    check!(heard.len() >= 6 && unique.len() == heard.len(), "reaction onset overlap or too few witnesses: {:?}", heard);
    check!(relay_only, "occluded listener outside the direct range never heard a relay");
    s.people[0].pos = V3::new(8.0, 0.021, 14.0);
    s.cam.yaw = PI;
    idle(&mut s, 7200 - 480);
    for ((home, activity), &i) in homes.into_iter().zip(&ids) {
        let p = &s.people[i];
        check!(p.active && p.mode == Mode::Anim && p.life.stage == Stage::Rest &&
            (home - p.pos).length() < 0.10 && p.activity() == Some(activity),
            "actor {} failed to resume {:?} at {:?}: {:?} {:?} {:?}", p.look, activity, home, p.pos, p.life.stage, p.activity());
    }
    check!(s.people[ids[0]].life.wary(s.time), "shove victim forgot the disturbance immediately");
    println!("    {} distinct quiet events and {} spaced barks in 60 s, {} distinct reactions, an occluded listener heard a relay, all 20 returned", small.count_ones(), voice_count, heard.len());
    Ok(())
}

fn injury_case(seed: u32, wall: bool) -> (Box<Sim>, usize) {
    let mut s = flat_world();
    let index = s.debug_spawn_person(V3::new(18.0, 0.0, 18.0), ct::era::PRESENT as u32).unwrap();
    s.people[index].yaw = 0.0;
    idle(&mut s, 25);
    if wall {
        let p = s.people[index].pos;
        let mut w = city_chunk(0, 0, ct::era::BOTH as u32);
        w.boxc([p.x + 0.66, 0.78, p.z], [0.12, 0.78, 3.0], ct::era::BOTH as u32);
        add(&mut s, 0, 0, &w);
        idle(&mut s, 4);
    }
    s.people[index].prev_parts = s.people[index].parts;
    s.rng = Rng::new(seed as u64);
    (s, index)
}

fn hit_zone(s: &mut Sim, index: usize, zone: sim::wound::Zone) {
    use sim::wound::Zone::*;
    let p = &s.people[index];
    let (bone, local) = match zone {
        Leg => (bone::LLEG_L, V3::ZERO),
        Hip => (bone::PELVIS, V3::ZERO),
        Belly => (bone::TORSO, V3::new(0.0, -p.dims.torso_len * 0.26, -0.06)),
        Chest => (bone::TORSO, V3::new(0.0, p.dims.torso_len * 0.14, -0.06)),
        Spine => (bone::TORSO, V3::new(0.0, p.dims.torso_len * 0.35, p.dims.torso_d * 0.32)),
        Head => (bone::HEAD, V3::ONE * 0.025),
        Shoulder => (bone::UARM_R, V3::Y * p.dims.ua * 0.33),
        Arm => (bone::LARM_R, V3::ZERO),
    };
    let part = p.parts[bone];
    s.hit_person(index, bone, part.p + part.q * local, -V3::Z);
}

fn t_body_injuries() -> TestResult {
    use sim::wound::{Course, Zone};
    let mut no_launch = 0.0f32;
    let mut momentum_range = (f32::MAX, 0.0f32);
    let mut hips = Vec::new();
    for zone in [Zone::Leg, Zone::Belly, Zone::Chest, Zone::Head, Zone::Shoulder, Zone::Spine] {
        let (mut s, pi) = injury_case(73, false);
        let hip = s.people[pi].parts[bone::PELVIS].p;
        hit_zone(&mut s, pi, zone);
        let r = s.people[pi].rag;
        let w = s.people[pi].wound.ok_or("wound not recorded")?;
        check!(w.zone == zone, "hit {:?} classified as {:?}", zone, w.zone);
        let mut total = V3::ZERO;
        let mut mass = 0.0;
        for &b in &sim::ragdoll::BODY_BONES {
            let body = &s.phys.bodies[s.rags[r].handles[b]];
            total += body.linvel() * body.mass();
            mass += body.mass();
        }
        let momentum = total.length();
        momentum_range.0 = momentum_range.0.min(momentum);
        momentum_range.1 = momentum_range.1.max(momentum);
        check!((momentum - 3.0).abs() < 0.06 && momentum / mass < 0.063, "{:?} immediate momentum {:?} (mass {})", zone, total, mass);
        if zone == Zone::Head || zone == Zone::Spine {
            check!(w.course == Course::Slack && w.budget == [0.0; 6] && s.rags[r].state == sim::ragdoll::RState::Dead, "{:?} stayed powered", zone);
        }
        for t in 0..180 {
            s.step();
            if t < 18 && s.rags[r].active && s.rags[r].person == pi {
                no_launch = no_launch.max(flat(s.rags[r].v_com).length());
            }
            check!(s.people[pi].parts[bone::PELVIS].p.is_finite(), "{:?} nonfinite pelvis at {}", zone, t);
        }
        let wound = s.people[pi].wound.unwrap();
        let pelvis = s.people[pi].parts[bone::PELVIS].p;
        if zone == Zone::Leg {
            check!(wound.strength(bone::LLEG_L) < 0.16 && wound.strength(bone::LLEG_R) > 0.62,
                "leg budgets did not remain separate: {:?}", wound.budget);
        }
        if zone == Zone::Chest {
            let early = wound.vitality();
            check!(early > 68.0 && pelvis.y > hip.y * 0.72, "torso collapsed immediately instead of weakening: {:.2} {:.2}", early, pelvis.y);
            idle(&mut s, (wound.duration * 0.82 / DT) as usize);
            check!(s.people[pi].wound.unwrap().vitality() < early - 30.0, "torso strength did not drain over time");
        }
        if zone == Zone::Shoulder {
            check!(s.people[pi].mode == Mode::Anim && pelvis.y > hip.y * 0.75, "shoulder hit did not recover standing");
        }
        hips.push((zone, pelvis.y));
    }
    check!(no_launch < 1.25, "early horizontal centre-of-mass speed {:.2} m/s", no_launch);
    check!(hips[3].1 < 0.35 && hips[5].1 < 0.35 && hips[1].1 < hips[2].1 - 0.18, "different zones did not visibly differ: {:?}", hips);
    println!("    impulse {:.3}–{:.3} N s, worst early horizontal centre-of-mass speed {:.3} m/s", momentum_range.0, momentum_range.1, no_launch);
    println!("    pelvis at 3 s: {:?}", hips);

    let (mut s, pi) = injury_case(73, true);
    hit_zone(&mut s, pi, Zone::Chest);
    let mut brace = 0.0f32;
    for _ in 0..55 {
        s.step();
        let ri = s.people[pi].rag;
        brace = brace.max(s.rags[ri].assistance.x);
    }
    check!(brace > 0.015, "nearby wall did not trigger a brace (peak {:.3})", brace);
    println!("    wall brace drew {:.3} m/s of bounded approach", brace);
    Ok(())
}

fn t_injury_variations_and_recoil() -> TestResult {
    use sim::wound::Zone;
    let mut courses = std::collections::HashMap::new();
    for seed in 94..104 {
        let (mut s, pi) = injury_case(seed, seed % 2 == 0);
        let before = s.people[pi].parts[bone::PELVIS].p;
        hit_zone(&mut s, pi, Zone::Leg);
        let course = s.people[pi].wound.unwrap().course;
        idle(&mut s, 175);
        let mid = s.people[pi].parts[bone::PELVIS].p;
        idle(&mut s, 240);
        let after = s.people[pi].parts[bone::PELVIS].p;
        courses.entry(course).or_insert((mid.y, flat(after - before).length()));
    }
    check!(courses.len() >= 4, "ten identical hits showed only {} courses {:?}", courses.len(), courses);
    let crawl = courses.get(&sim::wound::Course::Crawl).ok_or("no crawl course")?;
    let hobble = courses.get(&sim::wound::Course::Hobble).ok_or("no hobble course")?;
    check!(crawl.0 < hobble.0 - 0.15 && crawl.1 > 0.12,
        "crawl and hobble lack different weight and travel: {:?}", courses);

    let mut s = flat_world();
    idle(&mut s, 40);
    let before = s.people[0].pose.local;
    press(&mut s, inp::PRESSED_SHOOT);
    idle(&mut s, 3);
    let pose = &s.people[0].pose.local;
    let deltas = [bone::UARM_R, bone::LARM_R, bone::HAND_R].map(|b| rot_err(before[b], pose[b]).length());
    check!(deltas[0] > 0.06 && deltas[1] > 0.12 && deltas[2] > 0.19, "recoil not transmitted across the arm: {:?}", deltas);
    idle(&mut s, 20);
    check!(s.pl.recoil_left == 0.0, "recoil did not settle");
    println!("    ten identical leg hits: {:?}; recoil shoulder/elbow/wrist {:?}", courses, deltas);
    Ok(())
}

fn write_motion_trace(real: bool) -> std::io::Result<()> {
    use std::io::{BufWriter, Write};
    let mut trace = BufWriter::new(std::fs::File::create("review-motion.csv")?);
    let mut frame = |name, tick, person: &Person| -> std::io::Result<()> {
        write!(trace, "{},{},{}", name, tick, person.yaw)?;
        for part in &person.parts {
            write!(trace, ",{:.4},{:.4},{:.4}", part.p.x, part.p.y, part.p.z)?;
        }
        writeln!(trace)
    };
    let clip_words = if real {
        let bytes = std::fs::read("../../review-animation.kan")?;
        Some(bytes.chunks_exact(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect::<Vec<_>>())
    } else {
        None
    };
    let mut s = flat_world();
    if let Some(words) = &clip_words {
        assert!(s.load_clips(words), "production pack rejected");
    }
    idle(&mut s, 60);
    set_move(&mut s, 0, 1000, 0);
    for tick in 0..96 {
        if tick % 4 == 0 {
            frame(if tick < 32 { "Start" } else { "Walk" }, tick, &s.people[0])?;
        }
        s.step();
    }
    set_move(&mut s, 0, 0, 0);
    for tick in 0..32 {
        if tick % 4 == 0 { frame("Stop", tick, &s.people[0])?; }
        s.step();
    }
    for tick in 0..40 {
        if tick % 5 == 0 { frame("Turn", tick, &s.people[0])?; }
        if tick < 17 { s.input[inp::LOOK_X] += 95_000; }
        s.step();
    }
    let walker = s.debug_spawn_person(V3::new(24.0, 0.0, 20.0), 1).unwrap();
    idle(&mut s, 20);
    s.shove_person(walker, V3::new(0.8, 0.0, -0.6), 1.55);
    for tick in 0..48 {
        if tick % 6 == 0 { frame("Shove", tick, &s.people[walker])?; }
        s.step();
    }
    idle(&mut s, 120);
    s.shove_person(walker, V3::new(0.8, 0.0, -0.6), 4.0);
    let mut up_start = None;
    for tick in 0..600 {
        if tick < 56 && tick % 7 == 0 { frame("Fall", tick, &s.people[walker])?; }
        let rag = s.people[walker].rag;
        if rag != NO_RAG && s.rags[rag].state == sim::ragdoll::RState::GetUp {
            up_start.get_or_insert(tick);
        }
        if let Some(start) = up_start {
            if tick < start + 96 && (tick - start) % 12 == 0 {
                frame("Get up", tick - start, &s.people[walker])?;
            }
        }
        s.step();
    }
    for (label, zone) in [
        ("Leg hit", sim::wound::Zone::Leg), ("Belly hit", sim::wound::Zone::Belly),
        ("Chest hit", sim::wound::Zone::Chest), ("Head hit", sim::wound::Zone::Head),
        ("Shoulder hit", sim::wound::Zone::Shoulder),
    ] {
        let (mut injured, who) = injury_case(73, zone == sim::wound::Zone::Chest);
        if let Some(words) = &clip_words {
            assert!(injured.load_clips(words));
            idle(&mut injured, 30);
        }
        frame(label, 0, &injured.people[who])?;
        hit_zone(&mut injured, who, zone);
        let times = if zone == sim::wound::Zone::Chest { [5, 13, 30, 70, 150, 420, 900] } else { [5, 10, 16, 24, 36, 60, 120] };
        let mut previous = 0;
        for tick in times {
            idle(&mut injured, tick - previous);
            frame(label, tick, &injured.people[who])?;
            previous = tick;
        }
    }
    Ok(())
}

fn main() {
    let real_trace = std::env::args().any(|arg| arg == "--motion-trace-real");
    if real_trace || std::env::args().any(|arg| arg == "--motion-trace") {
        write_motion_trace(real_trace).expect("write motion review CSV");
        println!("wrote review-motion.csv");
    }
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
        ("v3 review camera, ground subject and return", t_review),
        ("chunk replacement under the player and a pedestrian", t_replacement),
        ("vision movement, gait, fly and camera targets", t_vision_motion),
        ("300 people step time", t_300_people),
        ("v4 synthetic mocap and placed actors", t_v4_mocap_actors),
        ("living street reactions spread and return", t_living_street),
        ("zone injuries, momentum and bracing", t_body_injuries),
        ("injury courses and arm recoil", t_injury_variations_and_recoil),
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
