// Run from the project root with Node 24 after pnpm sim.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BONE, C, CHUNK_SIZE, CLIP, CLIP_FRAME_WORDS, CLIP_HEADER_WORDS, COLLIDER_WORDS, CONTRACT_VERSION, ERA, FLAG, H, I, IN,
  INPUT_WORDS, INSTANCE_WORDS, NODE_WORDS, SHAPE, SNAP_HEADER_WORDS,
} from "../../../src/shared/contract.ts";

const bytes = await readFile(new URL("../../../public/sim.wasm", import.meta.url));
const module = await WebAssembly.compile(bytes);
assert.deepEqual(WebAssembly.Module.imports(module), []);
const exports = WebAssembly.Module.exports(module).map(entry => entry.name);
const functions = [
  "sim_contract_version", "sim_init", "sim_alloc", "sim_free", "sim_add_chunk",
  "sim_remove_chunk", "sim_set_actors", "sim_load_clips", "sim_spawn", "sim_review", "sim_input", "sim_step", "sim_snapshot",
];
assert.deepEqual(exports.sort(), ["memory", ...functions].sort());

function addChunk(sim, cx, cz) {
  const colliders = new Uint32Array(COLLIDER_WORDS);
  const floats = new Float32Array(colliders.buffer);
  floats.set([cx * CHUNK_SIZE + 32, 8, cz * CHUNK_SIZE + 32], C.POS);
  colliders[C.SHAPE] = SHAPE.BOX;
  floats[C.ROT + 3] = 1;
  floats.set([10, 8, 10], C.HALF);
  colliders[C.ERA] = ERA.BOTH;
  const nodes = new Uint32Array(17 * 17 * NODE_WORDS);
  const positions = new Float32Array(nodes.buffer);
  const edges = [];
  for (let z = 0; z < 17; z++) {
    for (let x = 0; x < 17; x++) {
      const idx = z * 17 + x;
      positions.set([cx * CHUNK_SIZE + x * 4, 0, cz * CHUNK_SIZE + z * 4], idx * NODE_WORDS);
      const inside = Math.abs(x - 8) < 3 && Math.abs(z - 8) < 3;
      if (inside) continue;
      nodes[idx * NODE_WORDS + 3] = ERA.BOTH;
      if (x > 0 && !(Math.abs(x - 9) < 3 && Math.abs(z - 8) < 3)) edges.push(idx - 1, idx);
      if (z > 0 && !(Math.abs(z - 9) < 3 && Math.abs(x - 8) < 3)) edges.push(idx - 17, idx);
    }
  }
  const buffers = [colliders, nodes, Uint32Array.from(edges)];
  const addresses = buffers.map(buffer => {
    const address = sim.sim_alloc(buffer.byteLength);
    assert(address);
    new Uint32Array(sim.memory.buffer, address, buffer.length).set(buffer);
    return address;
  });
  sim.sim_add_chunk(cx, cz, addresses[0], 1, addresses[1], nodes.length / NODE_WORDS, addresses[2], edges.length / 2);
  for (let i = 0; i < buffers.length; i++) sim.sim_free(addresses[i], buffers[i].byteLength);
}

function syntheticClips() {
  const entries = [CLIP.IDLE, CLIP.WALK, CLIP.RUN, CLIP.SPRINT];
  const frames = 24;
  const samples = 2 + entries.length * CLIP_HEADER_WORDS;
  const words = new Uint32Array(samples + entries.length * frames * CLIP_FRAME_WORDS);
  const floats = new Float32Array(words.buffer);
  words[0] = 0x314e414b;
  words[1] = entries.length;
  for (let i = 0; i < entries.length; i++) {
    const header = 2 + i * CLIP_HEADER_WORDS;
    const offset = samples + i * frames * CLIP_FRAME_WORDS;
    words.set([entries[i], frames, 0, 1, 0, offset, 0, 0], header);
    floats[header + 2] = 24;
    floats[header + 4] = i * 1.4;
    for (let f = 0; f < frames; f++) {
      const at = offset + f * CLIP_FRAME_WORDS;
      floats[at + 1] = i ? -0.045 : 0;
      for (let bone = 0; bone < BONE.COUNT; bone++) {
        const swing = Math.sin(f / frames * Math.PI * 2);
        const angle = bone === BONE.ULEG_L ? i * swing * 0.19 : bone === BONE.ULEG_R ? -i * swing * 0.19 : 0;
        floats[at + 3 + bone * 4] = Math.sin(angle * 0.5);
        floats[at + 6 + bone * 4] = Math.cos(angle * 0.5);
      }
    }
  }
  return new Uint8Array(words.buffer);
}

const mocapPath = process.argv[2];
const clips = mocapPath ? await readFile(mocapPath) : syntheticClips();

function loadClips(sim) {
  const ptr = sim.sim_alloc(clips.byteLength);
  assert(ptr);
  const staging = new Uint8Array(sim.memory.buffer, ptr, clips.byteLength);
  staging.set(clips);
  assert.equal(sim.sim_load_clips(ptr, clips.byteLength), 1, "animation pack rejected");
  new Uint8Array(sim.memory.buffer, ptr, 1)[0] = 0;
  assert.equal(sim.sim_load_clips(ptr, clips.byteLength), 0, "invalid magic accepted");
  sim.sim_free(ptr, clips.byteLength);
}

function setup(crowd) {
  const { exports: sim } = new WebAssembly.Instance(module);
  assert.equal(sim.sim_contract_version(), CONTRACT_VERSION);
  sim.sim_init(7);
  loadClips(sim);
  new Int32Array(sim.memory.buffer, sim.sim_input(), INPUT_WORDS)[IN.CROWD] = crowd;
  for (let z = 0; z < 3; z++) {
    for (let x = 0; x < 3; x++) addChunk(sim, x, z);
  }
  sim.sim_spawn(8, 0, 8, 0);
  for (let i = 0; i < 120; i++) sim.sim_step();
  return sim;
}

console.log(`Node ${process.version}, ${process.arch}, wasm ${bytes.length} bytes, 0 imports, exact contract exports, ${mocapPath ? "production" : "synthetic"} mocap`);
for (const crowd of [60, 300]) {
  const sim = setup(crowd);
  let elapsed = 0;
  let worst = 0;
  let minPeople = crowd;
  let maxPeople = crowd;
  const inputAddress = sim.sim_input();
  for (let k = 0; k < 1200; k++) {
    if (k % 180 === 0) {
      const input = new Int32Array(sim.memory.buffer, inputAddress, INPUT_WORDS);
      input[IN.MOVE_X] = k % 360 === 0 ? 1000 : -1000;
    }
    const t = performance.now();
    sim.sim_step();
    const duration = performance.now() - t;
    elapsed += duration;
    worst = Math.max(worst, duration);
    const snapshot = new Uint32Array(sim.memory.buffer, sim.sim_snapshot(), SNAP_HEADER_WORDS);
    minPeople = Math.min(minPeople, snapshot[H.PEOPLE]);
    maxPeople = Math.max(maxPeople, snapshot[H.PEOPLE]);
  }
  const snapshot = new Uint32Array(sim.memory.buffer, sim.sim_snapshot());
  assert.equal(snapshot[H.PEOPLE], crowd);
  for (let bone = 0; bone < BONE.COUNT; bone++) {
    const word = SNAP_HEADER_WORDS + bone * INSTANCE_WORDS;
    assert(snapshot[word + I.FLAGS] & FLAG.PERSON);
    assert.equal(snapshot[word + I.ENTITY], bone + 1);
  }
  console.log(`${crowd} people (${minPeople}–${maxPeople}), 1200 steps, avg ${(elapsed / 1200).toFixed(3)} ms, worst ${worst.toFixed(3)} ms`);
  if (crowd === 60) assert(elapsed / 1200 < 5 && worst < 8, "60-person step budget");
}
