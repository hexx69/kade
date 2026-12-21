//! Simulation core of the game: physics, player, people, active ragdolls, snapshot writer.
//! The wasm module exports plain C functions (see `SimExports` in src/shared/contract.ts) and imports nothing.
#![allow(clippy::too_many_arguments, clippy::needless_range_loop, dead_code)]

#[allow(dead_code, non_upper_case_globals)]
pub mod contract {
    include!(concat!(env!("OUT_DIR"), "/contract.rs"));
}

mod actors;
pub mod anim;
pub mod mocap;
pub mod crowd;
pub mod person;
pub mod phys;
pub mod player;
pub mod props;
pub mod ragdoll;
pub mod rig;
pub mod sim;
pub mod street;
pub mod util;
pub mod world;
pub mod wound;

pub use sim::Sim;

use std::alloc::{alloc, dealloc, Layout};
use std::cell::RefCell;
use std::collections::BTreeMap;

thread_local! {
    // Only host staging allocations are legal arguments to the chunk ABI.
    static STAGING: RefCell<BTreeMap<Ptr, u32>> = const { RefCell::new(BTreeMap::new()) };
}

/// Pointer-sized integer as it crosses the C boundary (wasm32 pointers are u32).
#[cfg(target_arch = "wasm32")]
pub type Ptr = u32;
#[cfg(not(target_arch = "wasm32"))]
pub type Ptr = usize;

static mut SIM: Option<Box<Sim>> = None;

#[allow(static_mut_refs)]
fn sim_mut() -> Option<&'static mut Sim> {
    // The module is single threaded; the host never re-enters it.
    unsafe { SIM.as_deref_mut() }
}

/// Reads `count` records of `per` words from `ptr`. None if the request cannot possibly be valid.
unsafe fn words<'a>(ptr: Ptr, count: u32, per: usize) -> Option<&'a [u32]> {
    let n = (count as usize).checked_mul(per)?;
    if n == 0 {
        return Some(&[]);
    }
    let bytes = n.checked_mul(std::mem::size_of::<u32>())?;
    if !STAGING.with(|allocations| {
        allocations.borrow().get(&ptr).is_some_and(|&size| bytes <= size as usize)
    }) {
        return None;
    }
    Some(std::slice::from_raw_parts(ptr as *const u32, n))
}

#[no_mangle]
pub extern "C" fn sim_contract_version() -> u32 {
    contract::CONTRACT_VERSION as u32
}

#[no_mangle]
pub extern "C" fn sim_init(seed: u32) {
    #[allow(static_mut_refs)]
    unsafe {
        SIM = Some(Sim::new(seed));
    }
}

#[no_mangle]
pub extern "C" fn sim_alloc(bytes: u32) -> Ptr {
    if bytes == 0 {
        return 0;
    }
    let Ok(layout) = Layout::from_size_align(bytes as usize, 16) else { return 0 };
    let ptr = unsafe { alloc(layout) as usize as Ptr };
    if ptr != 0 {
        STAGING.with(|allocations| allocations.borrow_mut().insert(ptr, bytes));
    }
    ptr
}

#[no_mangle]
pub extern "C" fn sim_free(ptr: Ptr, bytes: u32) {
    if ptr == 0 || bytes == 0 {
        return;
    }
    let Ok(layout) = Layout::from_size_align(bytes as usize, 16) else { return };
    let owned = STAGING.with(|allocations| {
        let mut allocations = allocations.borrow_mut();
        if allocations.get(&ptr) != Some(&bytes) {
            return false;
        }
        allocations.remove(&ptr);
        true
    });
    if owned {
        unsafe { dealloc(ptr as usize as *mut u8, layout) }
    }
}

/// Malformed chunk data is rejected (whole chunk when counts or pointers are impossible, single records when their
/// values are). Nothing here panics.
#[no_mangle]
pub extern "C" fn sim_add_chunk(
    cx: i32,
    cz: i32,
    colliders: Ptr,
    collider_count: u32,
    nodes: Ptr,
    node_count: u32,
    edges: Ptr,
    edge_count: u32,
) {
    let Some(sim) = sim_mut() else { return };
    let (c, n, e) = unsafe {
        (
            words(colliders, collider_count, contract::COLLIDER_WORDS),
            words(nodes, node_count, contract::NODE_WORDS),
            words(edges, edge_count, 2),
        )
    };
    let (Some(c), Some(n), Some(e)) = (c, n, e) else { return };
    let _ = sim.add_chunk(cx, cz, c, n, e);
}

#[no_mangle]
pub extern "C" fn sim_set_actors(cx: i32, cz: i32, actors: Ptr, actor_count: u32) {
    if let (Some(sim), Some(records)) = (sim_mut(), unsafe { words(actors, actor_count, contract::ACTOR_WORDS) }) {
        sim.set_actors(cx, cz, records);
    }
}

#[no_mangle]
pub extern "C" fn sim_load_clips(ptr: Ptr, bytes: u32) -> u32 {
    if bytes == 0 || bytes % 4 != 0 || bytes > 64 * 1024 * 1024 {
        return 0;
    }
    let (Some(sim), Some(data)) = (sim_mut(), unsafe { words(ptr, bytes / 4, 1) }) else { return 0 };
    u32::from(sim.load_clips(data))
}

#[no_mangle]
pub extern "C" fn sim_remove_chunk(cx: i32, cz: i32) {
    if let Some(sim) = sim_mut() {
        sim.remove_chunk(cx, cz);
    }
}

#[no_mangle]
pub extern "C" fn sim_spawn(x: f32, y: f32, z: f32, yaw: f32) {
    if let Some(sim) = sim_mut() {
        sim.spawn(x, y, z, yaw);
    }
}

#[no_mangle]
pub extern "C" fn sim_review(active: u32, x: f32, y: f32, z: f32, yaw: f32, pitch: f32, era: u32, subject: u32) {
    if let Some(sim) = sim_mut() {
        sim.review(active != 0, util::V3::new(x, y, z), yaw, pitch, era, subject != 0);
    }
}

#[no_mangle]
pub extern "C" fn sim_input() -> Ptr {
    match sim_mut() {
        Some(s) => s.input.as_mut_ptr() as usize as Ptr,
        None => 0,
    }
}

#[no_mangle]
pub extern "C" fn sim_step() {
    if let Some(sim) = sim_mut() {
        sim.step();
    }
}

#[no_mangle]
pub extern "C" fn sim_snapshot() -> Ptr {
    match sim_mut() {
        Some(s) => s.snap.as_ptr() as usize as Ptr,
        None => 0,
    }
}
