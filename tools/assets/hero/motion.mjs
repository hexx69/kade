import { NodeIO } from "@gltf-transform/core";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Object3D, Quaternion, Vector3, QuaternionKeyframeTrack, VectorKeyframeTrack } from "three";
import { BVHLoader } from "three/addons/loaders/BVHLoader.js";

const [input, model, oldMotion, output] = process.argv.slice(2);
const io = new NodeIO();
const yAxis = new Vector3(0, 1, 0);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const joints = ["Bip01", "Bip01_Pelvis", "Bip01_Spine", "Bip01_Spine1", "Bip01_Spine2", "Bip01_Neck", "Bip01_Head"];
const mapped = new Map([
  ["Bip01", "Hips"], ["Bip01_Spine", "Chest"], ["Bip01_Spine1", "Chest2"], ["Bip01_Spine2", "Chest4"],
  ["Bip01_Neck", "Neck"], ["Bip01_Head", "Head"],
]);
for (const side of ["Left", "Right"]) {
  for (const [target, source] of Object.entries({
    Clavicle: "Collar", UpperArm: "Shoulder", Forearm: "Elbow", Hand: "Wrist",
    Thigh: "Hip", Calf: "Knee", Foot: "Ankle", Toe0: "Toe",
  })) {
    const name = "Bip01_" + side[0] + "_" + target;
    joints.push(name);
    mapped.set(name, side + source);
  }
}
const sourceModel = (await io.read(model)).getRoot();
const objects = new Map();
for (const n of sourceModel.listNodes()) {
  const o = new Object3D();
  o.name = n.getName();
  o.position.fromArray(n.getTranslation());
  o.quaternion.fromArray(n.getRotation());
  o.scale.fromArray(n.getScale());
  objects.set(o.name, o);
}
for (const n of sourceModel.listNodes()) {
  for (const c of n.listChildren()) objects.get(n.getName()).add(objects.get(c.getName()));
}
const rig = objects.get("motion_root");
const bones = joints.map(n => objects.get(n));
const rest = bones.map(n => n.quaternion.clone());
const restWorld = bones.map(n => n.getWorldQuaternion(new Quaternion()));
const feet = ["L", "R"].map(s => objects.get("Bip01_" + s + "_Toe0"));
const footFloor = median(feet.map(n => n.getWorldPosition(new Vector3()).y));
const old = (await io.read(oldMotion)).getRoot();
const bind = () => {
  rig.position.y = 0;
  bones.forEach((b, i) => b.quaternion.copy(rest[i]));
};
const frames = 49;
const takes = {};
const provenance = {};

function encode(name, sample, cycle, speed, source, loop = true) {
  const { first, other, last, contacts } = cycle;
  const poses = [];
  for (let i = 0; i < frames; i++) {
    const phase = i / (frames - 1);
    const time = phase < .5 ? first + phase * 2 * (other - first) :
      other + (phase - .5) * 2 * (last - other);
    poses.push(sample(time));
  }
  if (loop) {
    // Close the split at the stance with a small correction on both sides.
    for (let i = 0; i < poses.length; i++) {
      const weight = Math.max(0, 1 - Math.min(i, poses.length - 1 - i) / 6) * .5;
      if (!weight) continue;
      const end = poses[i < 6 ? poses.length - 1 : 0];
      if (i === poses.length - 1) { poses[i] = poses[0].slice(); break; }
      for (let k = 1; k < poses[i].length; k += 4) {
        const q = new Quaternion().fromArray(poses[i], k);
        q.slerp(new Quaternion().fromArray(end, k), weight).toArray(poses[i], k);
      }
      poses[i][0] += (end[0] - poses[i][0]) * weight;
    }
  }
  takes[name] = { seconds: +(last - first).toFixed(4), speed, contacts, frames,
    pose: poses.flat().map(n => +n.toFixed(6)) };
  provenance[name] = { source, seconds: takes[name].seconds, speed, first, other, last, contacts };
}

function rocket(name, source, speed, contact, phase = 0, loop = true) {
  const animation = old.listAnimations().find(a => a.getName() === source);
  const curves = new Map();
  let seconds = 0;
  for (const channel of animation.listChannels()) {
    const sampler = channel.getSampler();
    const times = sampler.getInput().getArray(), data = sampler.getOutput().getArray();
    const Track = channel.getTargetPath() === "rotation" ? QuaternionKeyframeTrack : VectorKeyframeTrack;
    const key = channel.getTargetNode().getName();
    curves.set(key, new Track(key, times, data).createInterpolant());
    seconds = Math.max(seconds, times.at(-1));
  }
  const sample = time => {
    const t = loop ? (time + seconds * phase) % seconds : time;
    const values = [curves.get("motion_root").evaluate(t)[1]];
    for (let i = 0; i < joints.length; i++) values.push(...(curves.get(joints[i])?.evaluate(t) ?? rest[i].toArray()));
    return values;
  };
  if (speed > 0 && loop) {
    const scan = [];
    for (let i = 0; i < 96; i++) {
      const p = sample(i * seconds / 96);
      for (let j = 0; j < bones.length; j++) bones[j].quaternion.fromArray(p, 1 + j * 4);
      rig.position.y = p[0];
      const points = feet.map(foot => foot.getWorldPosition(new Vector3()));
      scan.push(points);
    }
    const peak = scan.reduce((best, points, i) => points[0].z - 1.8 * points[0].y >
      scan[best][0].z - 1.8 * scan[best][0].y ? i : best, 0);
    phase = (phase + peak / scan.length) % 1;
  }
  encode(name, sample, { first: 0, other: seconds / 2, last: seconds, contacts: [contact, contact] }, speed, source, loop);
}

function inspect(bvh) {
  const root = bvh.skeleton.bones[0];
  const source = new Map();
  root.traverse(n => source.set(n.name, n));
  const curves = new Map(bvh.clip.tracks.map(t => [t.name, t.createInterpolant()]));
  const h = new Vector3(), q = new Quaternion(), right = new Vector3();
  function pose(t) {
    for (const b of bvh.skeleton.bones) {
      const p = curves.get(b.name + ".position"), rotation = curves.get(b.name + ".quaternion");
      if (p) b.position.fromArray(p.evaluate(t));
      if (rotation) b.quaternion.fromArray(rotation.evaluate(t));
    }
    root.updateMatrixWorld(true);
  }
  const scan = [];
  for (let i = 0; i < bvh.clip.duration * 60; i++) {
    const time = i / 60;
    pose(time);
    root.getWorldQuaternion(q);
    right.set(1, 0, 0).applyQuaternion(q);
    scan.push({
      time, root: root.getWorldPosition(h).clone().multiplyScalar(.01),
      yaw: Math.atan2(-right.z, right.x),
      feet: ["Left", "Right"].map(side => source.get(side + "Toe").getWorldPosition(new Vector3()).multiplyScalar(.01)),
    });
  }
  return { root, source, pose, scan };
}

function cycles(scan, kind) {
  const strikes = [[], []];
  for (let i = 4; i < scan.length - 4; i++) {
    const now = scan[i];
    const speed = now.root.distanceTo(scan[i - 4].root) * 15;
    if (speed < .55 || speed > 8) continue;
    for (let foot = 0; foot < 2; foot++) {
      const a = now.feet[foot], behind = scan[i - 4].feet[foot], ahead = scan[i + 4].feet[foot];
      if (a.y > .19 || behind.y - a.y < .01 || a.distanceTo(ahead) > .048) continue;
      if (i - (strikes[foot].at(-1) ?? -100) > 22) strikes[foot].push(i);
    }
  }
  const result = [];
  for (let a = 0; a < strikes[0].length - 1; a++) {
    const first = strikes[0][a], last = strikes[0][a + 1], span = last - first;
    if (span < 28 || span > 103) continue;
    const other = strikes[1].find(i => i > first + span * .35 && i < last - span * .35);
    if (!other) continue;
    const s = scan[first], e = scan[last], x = e.root.x - s.root.x, z = e.root.z - s.root.z;
    const heading = Math.atan2(x, z);
    const relative = Math.atan2(Math.sin(heading - s.yaw), Math.cos(heading - s.yaw));
    const target = kind === "BW" ? Math.PI : kind === "SW" ? Math.PI / 2 : 0;
    if (Math.abs(Math.abs(relative) - target) > .58) continue;
    const speed = Math.hypot(x, z) * 60 / span;
    if (speed < .55) continue;
    const turn = Math.abs(Math.sin(e.yaw - s.yaw));
    if (turn > .45) continue;
    const contacts = [first, other].map((start, foot) => {
      let i = start + 5;
      while (i < start + span * .76 && scan[i]?.feet[foot].y < scan[start].feet[foot].y + .053) i++;
      return +clamp((i - start) / span, .31, .69).toFixed(3);
    });
    result.push({ first: first / 60, other: other / 60, last: last / 60, speed, sign: Math.sign(relative), contacts, turn });
  }
  return result;
}

const available = {};
for (const kind of ["FW", "FR", "BW", "SW", "ID", "TR1"]) {
  const file = "Neutral_" + kind + ".bvh";
  const data = await readFile(join(input, file), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return "";
  });
  if (!data) continue;
  available[kind] = inspect(new BVHLoader().parse(data));
  available[kind].cycles = cycles(available[kind].scan, kind);
  console.log(kind, available[kind].cycles.length,
    available[kind].cycles.map(c => [c.first, +c.speed.toFixed(2), c.sign]));
}

function captured(name, kind, desired, sign = 0) {
  const recording = available[kind];
  if (!recording) return false;
  const { scan, source, pose, cycles: candidates } = recording;
  const rank = c => Math.abs(c.speed - desired) + 2 * c.turn;
  let cycle = candidates.filter(c => !sign || c.sign === sign).sort((a, b) => rank(a) - rank(b))[0];
  if (kind === "ID") {
    const first = 4, last = Math.min(12, scan.at(-1).time - 2);
    if (last > first) cycle = { first, other: (first + last) / 2, last, speed: 0, contacts: [1, 1] };
  }
  if (!cycle || (kind === "FR" && Math.abs(cycle.speed - desired) > 1.25)) return false;
  const q = new Quaternion(), inverse = new Quaternion(), combined = new Quaternion(), heading = new Quaternion();
  const rootY = median(scan.slice(Math.round(cycle.first * 60), Math.round(cycle.last * 60)).map(p => p.root.y));
  const sample = time => {
    bind();
    pose(time);
    const point = scan[Math.min(scan.length - 1, Math.round(time * 60))];
    heading.setFromAxisAngle(yAxis, -point.yaw);
    for (let i = 0; i < bones.length; i++) {
      const from = source.get(mapped.get(joints[i]));
      if (!from) continue;
      from.getWorldQuaternion(q).premultiply(heading);
      bones[i].parent.getWorldQuaternion(inverse).invert();
      bones[i].quaternion.copy(combined.copy(inverse).multiply(q).multiply(restWorld[i]));
    }
    const floor = Math.min(...feet.map(f => f.getWorldPosition(new Vector3()).y));
    return [Math.max(point.root.y - rootY, footFloor - floor - .012), ...bones.flatMap(b => b.quaternion.toArray())];
  };
  encode(name, sample, cycle, +cycle.speed.toFixed(3), "100STYLE Neutral_" + kind);
  return true;
}

if (process.argv.includes("--vera")) {
  const library = JSON.parse(await readFile(join(output,"motion.json"),"utf8"));
  rocket("walk", "walk_confident_f", 1.101, .56);
  rocket("fastWalk", "walk_hurried_f", 1.595, .56);
  Object.assign(library.takes, takes);
  await writeFile(join(output,"vera.json"), JSON.stringify(library));
  process.exit(0);
}
rocket("idle", "idle_2", 0, 1);
rocket("walk", "walk_m", 1.031, .56);
rocket("fastWalk", "walk_hurried_m", 1.486, .56);
if (!captured("jog", "FR", 3.2)) rocket("jog", "run", 3.189, .4);
if (!captured("run", "FR", 4.8)) rocket("run", "sprint", 5.025, .39);
if (!captured("sprint", "FR", 6.8)) rocket("sprint", "sprint", 5.025, .35);
if (!captured("back", "BW", 1.3)) {
  const walk = takes.walk;
  const width = 1 + joints.length * 4;
  takes.back = { ...walk, pose: Array.from({ length: frames }, (_, i) =>
    walk.pose.slice((frames - i - 1) * width, (frames - i) * width)).flat() };
  provenance.back = { source: "Reversed walk", speed: walk.speed };
}
// The source arm axes do not correspond to the Rocketbox shoulders and hands.
if (provenance.back.source.startsWith("100STYLE")) {
  const width = 1 + joints.length * 4;
  for (let frame = 0; frame < frames; frame++) {
    for (let j = 2; j < joints.length; j++) {
      if (/(Thigh|Calf|Foot|Toe0)$/.test(joints[j])) continue;
      const index = frame * width + 1 + j * 4;
      const from = ((frame + 24) % 48) * width + 1 + j * 4;
      for (let k = 0; k < 4; k++) takes.back.pose[index + k] = takes.walk.pose[from + k];
    }
  }
  provenance.back.source += " lower body + Rocketbox walk upper body";
}
for (const [name, sign] of [["sideLeft", -1], ["sideRight", 1]]) {
  if (!captured(name, "SW", 1.35, sign)) {
    takes[name] = takes.walk;
    provenance[name] = { source: "Forward walk with lateral procedural adjustment", speed: takes.walk.speed };
  }
}
for (const [name, source] of [["turnLeft", "turn_l"], ["turnRight", "turn_r"], ["enterCar", "sit_down"], ["exitCar", "sit_stand_up"]]) {
  rocket(name, source, 0, .5, 0, false);
}
await writeFile(join(output, "motion.json"), JSON.stringify({ joints, takes }));
await writeFile(join(output, "motion-sources.json"), JSON.stringify(provenance, null, 2) + "\n");
