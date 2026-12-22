import source from "./corner-source.json" with { type: "json" };
import { ACTOR_WORDS, CLIP, ERA, INSTANCE_WORDS, LIGHT_WORDS, NODE_WORDS } from "../../shared/contract.ts";
import { approval, BlockSource } from "./source.ts";
import { blockReviewPose } from "./viewpoints.ts";
import { touchesCollider } from "../spawn.ts";

function require(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const generator = new BlockSource();
const chunk = generator.load(0, 0);
const regen = generator.load(0, 0);
for (const key of ["instances", "colliders", "lights", "nodes", "edges", "actors"] as const) {
  const a = new Uint8Array(chunk[key]!), b = new Uint8Array(regen[key]!);
  require(a.length === b.length && a.every((word, i) => word === b[i]), "Unstable " + key);
}
const actorF = new Float32Array(chunk.actors!), actorU = new Uint32Array(chunk.actors!);
const actors = actorF.length / ACTOR_WORDS;
const cast = approval.places.flatMap(place => place.actors ?? []);
require(cast.length >= 10 && cast.length <= 14, "Authored cast exceeds the approval block size");
require(actors === cast.filter(actor => !actor.requires).length, "Unexpected actor count before asset loading");
for (let o = 0; o < actorF.length; o += ACTOR_WORDS) {
  require(actorU[o + 4] < CLIP.COUNT && actorU[o + 6] === ERA.PRESENT, "Invalid actor record");
  require(actorF.subarray(o, o + 4).every(Number.isFinite), "Invalid actor position");
}
const nodes = new Float32Array(chunk.nodes), links = new Uint32Array(chunk.edges);
const nodeCount = nodes.length / NODE_WORDS;
const visited = new Set<number>([0]);
while (true) {
  const previous = visited.size;
  for (let i = 0; i < links.length; i += 2) {
    if (visited.has(links[i])) visited.add(links[i + 1]);
    if (visited.has(links[i + 1])) visited.add(links[i]);
  }
  if (visited.size === previous) break;
}
require(visited.size === nodeCount, "Walk graph must be connected");
for (let i = 0; i < nodes.length; i += NODE_WORDS) {
  const x = nodes[i], z = nodes[i + 2];
  require(!touchesCollider(chunk.colliders, x, z, .23, .17, 1.8), `Walk point inside solid at ${x.toFixed(2)}, ${z.toFixed(2)}`);
}
const [spawnX, , spawnZ] = generator.spawn();
require(!touchesCollider(chunk.colliders, spawnX, spawnZ, .42, .13, 1.8), "Spawn intersects solid");
for (let i = 1; i <= 6; i++) {
  const pose = blockReviewPose(i);
  require(!touchesCollider(chunk.colliders, pose.x, pose.z, .1, pose.y - .1, pose.y + .1), `Shot ${i} inside solid`);
  if (pose.subject) require(!touchesCollider(chunk.colliders,
    pose.x - Math.sin(pose.yaw) * 1.5, pose.z - Math.cos(pose.yaw) * 1.5, .31, .11, 1.8), "Portrait stand-in intersects solid");
}
require(generator.load(1, 0).instances.byteLength === 0, "Approval block must not grow on roaming");
console.log(`Cinder Corner · ${source.buildings.length} source buildings / ${source.trees.length} census trees`);
console.log(`${chunk.instances.byteLength / INSTANCE_WORDS / 4} layout instances, ${chunk.lights.byteLength / LIGHT_WORDS / 4} lights, ${actors} cast, ${nodeCount} connected walk nodes, six clear cameras`);
