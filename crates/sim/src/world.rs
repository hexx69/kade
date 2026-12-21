//! Static world: per-chunk colliders with era masks, and the pavement walk graph. Nodes of neighbouring chunks that sit
//! within 0.5 m are the same place and get joined through a spatial hash (never an all-pairs scan).
use crate::phys::*;
use crate::util::*;
use rapier3d::prelude::*;

pub const MAX_NODES: usize = 24_576;
pub const MAX_CHUNKS: usize = 400;
pub const MAX_CHUNK_COLLIDERS: usize = 8_192;
pub const MAX_CHUNK_NODES: usize = 8_192;
pub const MAX_CHUNK_EDGES: usize = 32_768;
pub const MAX_ADJ: usize = 6;
const HASH_SIZE: usize = 1 << 15;
const CELL: f32 = 0.5;
pub const NONE: u32 = u32::MAX;
const COORD_LIMIT: i32 = 100_000;
const WORLD_LIMIT: f32 = 1.0e6;

#[derive(Debug, PartialEq, Eq, Clone, Copy)]
pub enum ChunkError {
    BadCoord,
    TooMany,
    NoSpace,
    Null,
}

#[derive(Clone, Copy)]
pub struct Node {
    pub pos: V3,
    pub era: u8,
    pub live: bool,
    pub gen: u32,
    pub chunk: u16,
    pub adj: [u32; MAX_ADJ],
    pub adj_n: u8,
    hash_next: u32,
}

impl Node {
    const EMPTY: Node =
        Node { pos: V3::ZERO, era: 0, live: false, gen: 0, chunk: 0, adj: [NONE; MAX_ADJ], adj_n: 0, hash_next: NONE };
}

struct Chunk {
    used: bool,
    cx: i32,
    cz: i32,
    colliders: Vec<ColliderHandle>,
    nodes: Vec<u32>,
}

pub struct World {
    pub nodes: Vec<Node>,
    pub live_ids: Vec<u32>,
    live_index: Vec<usize>,
    free: Vec<u32>,
    heads: Vec<u32>,
    chunks: Vec<Chunk>,
    pub live_nodes: usize,
    pub cross_links: usize,
    pub rejected_records: usize,
    pub ground: Option<ColliderHandle>,
}

#[inline]
fn cell_hash(ix: i32, iz: i32) -> usize {
    let h = (ix as u32).wrapping_mul(73_856_093) ^ (iz as u32).wrapping_mul(19_349_663);
    (h ^ (h >> 15)) as usize & (HASH_SIZE - 1)
}

#[inline]
fn cell_of(p: V3) -> (i32, i32) {
    ((p.x / CELL).floor() as i32, (p.z / CELL).floor() as i32)
}

impl World {
    pub fn new() -> World {
        let mut chunks = Vec::with_capacity(MAX_CHUNKS);
        for _ in 0..MAX_CHUNKS {
            chunks.push(Chunk { used: false, cx: 0, cz: 0, colliders: Vec::new(), nodes: Vec::new() });
        }
        World {
            nodes: vec![Node::EMPTY; MAX_NODES],
            live_ids: Vec::with_capacity(MAX_NODES),
            live_index: vec![0; MAX_NODES],
            free: (0..MAX_NODES as u32).rev().collect(),
            heads: vec![NONE; HASH_SIZE],
            chunks,
            live_nodes: 0,
            cross_links: 0,
            rejected_records: 0,
            ground: None,
        }
    }

    pub(crate) fn has_chunk(&self, cx: i32, cz: i32) -> bool {
        self.find_chunk(cx, cz).is_some()
    }

    pub fn chunk_count(&self) -> usize {
        self.chunks.iter().filter(|c| c.used).count()
    }

    /// The large safety plane at y = 0 (top face), present in both eras so that nothing can ever fall out of the world.
    pub fn add_safety_ground(&mut self, phys: &mut Phys) {
        if self.ground.is_some() {
            return;
        }
        let c = ColliderBuilder::new(SharedShape::halfspace(V3::Y))
            .friction(0.9)
            .collision_groups(static_groups(3))
            .build();
        self.ground = Some(phys.colliders.insert(c));
    }

    fn find_chunk(&self, cx: i32, cz: i32) -> Option<usize> {
        self.chunks.iter().position(|c| c.used && c.cx == cx && c.cz == cz)
    }

    /// `colliders`: COLLIDER_WORDS per record (f32 bit patterns as u32). `nodes`: NODE_WORDS per record. `edges`: u32 pairs.
    /// Bad records are skipped, never trusted; nothing here can panic on arbitrary words.
    pub fn add_chunk(
        &mut self,
        phys: &mut Phys,
        cx: i32,
        cz: i32,
        colliders: &[u32],
        nodes: &[u32],
        edges: &[u32],
    ) -> Result<(), ChunkError> {
        use crate::contract::*;
        if cx.unsigned_abs() > COORD_LIMIT as u32 || cz.unsigned_abs() > COORD_LIMIT as u32 {
            return Err(ChunkError::BadCoord);
        }
        let ncol = colliders.len() / COLLIDER_WORDS;
        let nnode = nodes.len() / NODE_WORDS;
        let nedge = edges.len() / 2;
        if ncol > MAX_CHUNK_COLLIDERS || nnode > MAX_CHUNK_NODES || nedge > MAX_CHUNK_EDGES {
            return Err(ChunkError::TooMany);
        }
        if colliders.len() % COLLIDER_WORDS != 0 || nodes.len() % NODE_WORDS != 0 || edges.len() % 2 != 0 {
            return Err(ChunkError::Null);
        }
        let old_slot = self.find_chunk(cx, cz);
        let replaced_nodes = old_slot.map_or(0, |i| self.chunks[i].nodes.iter().filter(|&&id| id != NONE).count());
        if nnode > self.free.len() + replaced_nodes {
            return Err(ChunkError::NoSpace);
        }
        let slot = if let Some(slot) = old_slot {
            self.remove_slot(phys, slot);
            slot
        } else {
            self.chunks.iter().position(|c| !c.used).ok_or(ChunkError::NoSpace)?
        };
        {
            let ch = &mut self.chunks[slot];
            ch.used = true;
            ch.cx = cx;
            ch.cz = cz;
            ch.colliders.clear();
            ch.colliders.reserve(ncol);
            ch.nodes.clear();
            ch.nodes.reserve(nnode);
        }

        // colliders
        for r in 0..ncol {
            let w = &colliders[r * COLLIDER_WORDS..(r + 1) * COLLIDER_WORDS];
            let f = |i: usize| f32::from_bits(w[i]);
            let pos = V3::new(f(c::POS), f(c::POS + 1), f(c::POS + 2));
            let rot = Q::from_xyzw(f(c::ROT), f(c::ROT + 1), f(c::ROT + 2), f(c::ROT + 3));
            let half = V3::new(f(c::HALF), f(c::HALF + 1), f(c::HALF + 2));
            let shape = w[c::SHAPE];
            let era = (w[c::ERA] & 3) as u8;
            let ok = finite3(pos)
                && finiteq(rot)
                && finite3(half)
                && pos.abs().max_element() < WORLD_LIMIT
                && rot.length_squared() > 1e-4
                && era != 0
                && shape <= shape::CYLINDER as u32
                && half.x > 0.0
                && half.y > 0.0
                && half.max_element() < 5000.0
                && (shape == shape::CYLINDER as u32 || half.z > 0.0);
            if !ok {
                self.rejected_records += 1;
                continue;
            }
            let rot = rot.normalize();
            let builder = if shape == shape::BOX as u32 {
                ColliderBuilder::cuboid(half.x, half.y, half.z)
            } else {
                ColliderBuilder::cylinder(half.y, half.x)
            };
            let col = builder
                .position(Pose::from_parts(pos, rot))
                .friction(0.8)
                .restitution(0.0)
                .collision_groups(static_groups(era as u32))
                .build();
            let h = phys.colliders.insert(col);
            self.chunks[slot].colliders.push(h);
        }

        // nodes
        for r in 0..nnode {
            let w = &nodes[r * NODE_WORDS..(r + 1) * NODE_WORDS];
            let pos = V3::new(f32::from_bits(w[0]), f32::from_bits(w[1]), f32::from_bits(w[2]));
            let era = (w[3] & 3) as u8;
            if !finite3(pos) || pos.abs().max_element() > WORLD_LIMIT || era == 0 {
                // keep indices stable: a rejected node is a hole that edges cannot reference
                self.chunks[slot].nodes.push(NONE);
                self.rejected_records += 1;
                continue;
            }
            let id = match self.free.pop() {
                Some(i) => i,
                None => {
                    self.chunks[slot].nodes.push(NONE);
                    continue;
                }
            };
            let n = &mut self.nodes[id as usize];
            let gen = n.gen;
            *n = Node { pos, era, live: true, gen, chunk: slot as u16, adj: [NONE; MAX_ADJ], adj_n: 0, hash_next: NONE };
            self.live_index[id as usize] = self.live_ids.len();
            self.live_ids.push(id);
            self.live_nodes += 1;
            self.chunks[slot].nodes.push(id);
        }
        // local edges
        for e in 0..nedge {
            let (a, b) = (edges[e * 2] as usize, edges[e * 2 + 1] as usize);
            let nl = self.chunks[slot].nodes.len();
            if a >= nl || b >= nl || a == b {
                self.rejected_records += 1;
                continue;
            }
            let (ga, gb) = (self.chunks[slot].nodes[a], self.chunks[slot].nodes[b]);
            if ga == NONE || gb == NONE {
                continue;
            }
            self.link(ga, gb);
        }
        // spatial hash: join with nodes of other chunks that sit at the same place, then insert
        for i in 0..self.chunks[slot].nodes.len() {
            let id = self.chunks[slot].nodes[i];
            if id == NONE {
                continue;
            }
            let (pos, era) = (self.nodes[id as usize].pos, self.nodes[id as usize].era);
            let (ix, iz) = cell_of(pos);
            for dz in -1..=1 {
                for dx in -1..=1 {
                    let mut m = self.heads[cell_hash(ix + dx, iz + dz)];
                    let mut guard = 0;
                    while m != NONE && guard < 4096 {
                        guard += 1;
                        let other = self.nodes[m as usize];
                        let next = other.hash_next;
                        if other.live
                            && other.chunk as usize != slot
                            && (other.era & era) != 0
                            && (other.pos - pos).length_squared() < CELL * CELL
                            && self.link(id, m)
                        {
                            self.cross_links += 1;
                        }
                        m = next;
                    }
                }
            }
            let hb = cell_hash(ix, iz);
            self.nodes[id as usize].hash_next = self.heads[hb];
            self.heads[hb] = id;
        }
        Ok(())
    }

    fn link(&mut self, a: u32, b: u32) -> bool {
        if a == b {
            return false;
        }
        {
            let na = &self.nodes[a as usize];
            if na.adj[..na.adj_n as usize].contains(&b) {
                return false;
            }
            if na.adj_n as usize >= MAX_ADJ || self.nodes[b as usize].adj_n as usize >= MAX_ADJ {
                return false;
            }
        }
        let na = &mut self.nodes[a as usize];
        na.adj[na.adj_n as usize] = b;
        na.adj_n += 1;
        let nb = &mut self.nodes[b as usize];
        nb.adj[nb.adj_n as usize] = a;
        nb.adj_n += 1;
        true
    }

    fn unlink_from(&mut self, from: u32, target: u32) {
        let n = &mut self.nodes[from as usize];
        let cnt = n.adj_n as usize;
        for k in 0..cnt {
            if n.adj[k] == target {
                n.adj[k] = n.adj[cnt - 1];
                n.adj[cnt - 1] = NONE;
                n.adj_n -= 1;
                return;
            }
        }
    }

    fn remove_slot(&mut self, phys: &mut Phys, slot: usize) {
        let nodes = std::mem::take(&mut self.chunks[slot].nodes);
        for &id in &nodes {
            if id == NONE {
                continue;
            }
            let (pos, adj, adj_n) = {
                let n = &self.nodes[id as usize];
                (n.pos, n.adj, n.adj_n as usize)
            };
            // out of the hash chain (only nodes that were inserted are in a chain, removal of an absent id is a no-op)
            let (ix, iz) = cell_of(pos);
            let hb = cell_hash(ix, iz);
            let mut cur = self.heads[hb];
            let mut prev = NONE;
            let mut guard = 0;
            while cur != NONE && guard < 100_000 {
                guard += 1;
                if cur == id {
                    let nx = self.nodes[cur as usize].hash_next;
                    if prev == NONE {
                        self.heads[hb] = nx;
                    } else {
                        self.nodes[prev as usize].hash_next = nx;
                    }
                    break;
                }
                prev = cur;
                cur = self.nodes[cur as usize].hash_next;
            }
            for k in 0..adj_n {
                let m = adj[k];
                if m != NONE {
                    self.unlink_from(m, id);
                }
            }
            let n = &mut self.nodes[id as usize];
            n.live = false;
            n.gen = n.gen.wrapping_add(1);
            n.adj_n = 0;
            n.adj = [NONE; MAX_ADJ];
            n.hash_next = NONE;
            self.free.push(id);
            let dense = self.live_index[id as usize];
            self.live_ids.swap_remove(dense);
            if let Some(&moved) = self.live_ids.get(dense) {
                self.live_index[moved as usize] = dense;
            }
            self.live_nodes -= 1;
        }
        let cols = std::mem::take(&mut self.chunks[slot].colliders);
        for h in cols {
            phys.colliders.remove(h, &mut phys.islands, &mut phys.bodies, &mut phys.soft, false);
        }
        let ch = &mut self.chunks[slot];
        ch.used = false;
        ch.nodes = nodes;
        ch.nodes.clear();
    }

    pub fn remove_chunk(&mut self, phys: &mut Phys, cx: i32, cz: i32) {
        if let Some(i) = self.find_chunk(cx, cz) {
            self.remove_slot(phys, i);
        }
    }

    /// Sum of adjacency entries that point at nodes that are no longer alive (must always be zero).
    pub fn dangling_links(&self) -> usize {
        let mut n = 0;
        for node in self.nodes.iter().filter(|n| n.live) {
            for k in 0..node.adj_n as usize {
                if !self.nodes[node.adj[k] as usize].live {
                    n += 1;
                }
            }
        }
        n
    }
}
