//! Simulation core of the game: physics, player, people, active ragdolls, snapshot writer.
//! The wasm module exports plain C functions (see `SimExports` in src/shared/contract.ts) and imports nothing.
#![allow(clippy::too_many_arguments, clippy::needless_range_loop, dead_code)]

#[allow(dead_code, non_upper_case_globals)]
pub mod contract {
    include!(concat!(env!("OUT_DIR"), "/contract.rs"));
}

pub mod anim;
pub mod crowd;
pub mod person;
pub mod phys;
pub mod player;
pub mod props;
pub mod ragdoll;
pub mod rig;
pub mod sim;
pub mod util;
pub mod world;

pub use sim::Sim;

use std::alloc::{alloc, dealloc, Layout};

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
    if ptr == 0 || ptr % 4 != 0 || n > (1 << 24) {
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
    unsafe { alloc(layout) as usize as Ptr }
}

#[no_mangle]
pub extern "C" fn sim_free(ptr: Ptr, bytes: u32) {
    if ptr == 0 || bytes == 0 {
        return;
    }
    let Ok(layout) = Layout::from_size_align(bytes as usize, 16) else { return };
    unsafe { dealloc(ptr as usize as *mut u8, layout) }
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
