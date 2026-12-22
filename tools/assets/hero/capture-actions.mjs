import { NodeIO } from "@gltf-transform/core";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Object3D, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack } from "three";

const [folder, output] = process.argv.slice(2);
const io = new NodeIO();

async function read(id) {
  const document = (await io.read(join(folder, id + ".glb"))).getRoot();
  const nodes = new Map();
  for (const node of document.listNodes()) {
    const o = new Object3D();
    o.position.fromArray(node.getTranslation());
    o.quaternion.fromArray(node.getRotation());
    nodes.set(node.getName(), o);
  }
  for (const node of document.listNodes()) for (const child of node.listChildren()) {
    nodes.get(node.getName()).add(nodes.get(child.getName()));
  }
  const animation = document.listAnimations()[0];
  const tracks = animation.listChannels().map(c => {
    const sampler = c.getSampler();
    const node = nodes.get(c.getTargetNode().getName());
    const rotation = c.getTargetPath() === "rotation";
    const Track = rotation ? QuaternionKeyframeTrack : VectorKeyframeTrack;
    const times = sampler.getInput().getArray();
    return {
      duration: times.at(-1),
      interpolant: new Track("value", times, sampler.getOutput().getArray()).createInterpolant(),
      target: rotation ? node.quaternion : node.position,
    };
  });
  const right = new Vector3(), up = new Vector3(), forward = new Vector3();
  const centre = new Vector3(), a = new Vector3(), b = new Vector3();
  const root = nodes.get("root");
  const rootRotation = new Quaternion();
  const identity = new Vector3(0, 1, 0);
  const cores = [
    ["lhumerus", "lradius", "lwrist"],
    ["rhumerus", "rradius", "rwrist"],
    ["lfemur", "ltibia", "lfoot"],
    ["rfemur", "rtibia", "rfoot"],
  ];
  const sequence = [];
  for (let f = 0; f <= Math.floor(tracks[0].duration * 60); f++) {
    const time = f / 60;
    for (const t of tracks) t.target.fromArray(t.interpolant.evaluate(time));
    root.updateMatrixWorld(true);
    nodes.get("lhumerus").getWorldPosition(a);
    nodes.get("rhumerus").getWorldPosition(b);
    right.subVectors(a, b).normalize();
    centre.addVectors(a, b).multiplyScalar(.5);
    root.getWorldPosition(a);
    up.subVectors(centre, a).normalize();
    forward.crossVectors(right, up).normalize();
    up.crossVectors(forward, right).normalize();
    const segments = [];
    const hands = [];
    for (const [shoulder, elbow, wrist] of cores) {
      nodes.get(elbow).getWorldPosition(a);
      nodes.get(shoulder).getWorldPosition(b);
      b.subVectors(a, b).normalize();
      segments.push(b.dot(right), b.dot(up), b.dot(forward));
      nodes.get(wrist).getWorldPosition(b);
      a.subVectors(b, a).normalize();
      segments.push(a.dot(right), a.dot(up), a.dot(forward));
      hands.push(b.sub(centre).dot(forward));
    }
    root.getWorldQuaternion(rootRotation);
    sequence.push({ time, segments, hands, height: root.position.y, upright: a.copy(identity).applyQuaternion(rootRotation).y });
  }
  return sequence;
}

const raw = await read("02_05");
const rolls = await read("127_24");
const swimming = await read("125_06");
function strikes(side) {
  return raw.filter((p, i) => {
    if (i < 25 || i > raw.length - 25) return false;
    const reach = p.hands[side];
    if (reach < .29 || raw[i - 12].hands[side] > reach - .11) return false;
    return raw.slice(i - 10, i + 11).every(other => reach >= other.hands[side]);
  }).sort((a, b) => b.hands[side] - a.hands[side]);
}
const left = strikes(0), right = strikes(1);
if (!right.length) throw new Error("No clean strike extension in the CMU take");
const packed = {};
const frames = 41;
function pack(name, sequence, from, to, mask, source, mirrored = false) {
  const pose = [];
  for (let i = 0; i < frames; i++) {
    const time = from + (to - from) * i / (frames - 1);
    const frame = sequence[Math.min(sequence.length - 1, Math.max(0, Math.round(time * 60)))];
    const order = mirrored ? [1, 0, 3, 2] : [0, 1, 2, 3];
    for (const index of order) for (let axis = 0; axis < 6; axis++) {
      const sign = mirrored && axis % 3 === 0 ? -1 : 1;
      pose.push(+(frame.segments[6 * index + axis] * sign).toFixed(5));
    }
  }
  packed[name] = { pose, frames, mask, source, from, to, mirrored };
}
const leftContact = left[0]?.time ?? right[0].time;
pack("punch_left", raw, leftContact - .23, leftContact + .34, 3, "02_05", !left.length);
pack("punch_right", raw, right[0].time - .27, right[0].time + .35, 3, "02_05");
const heavy = right.find(v => Math.abs(v.time - right[0].time) > .6) ?? right[0];
pack("punch_heavy", raw, heavy.time - .43, heavy.time + .55, 3, "02_05");
const tumbling = rolls.reduce((best, frame) => frame.upright < best.upright ? frame : best);
pack("roll", rolls, tumbling.time - .49, tumbling.time + .43, 12, "127_24");
const horizontal = swimming.map((frame, i) => ({ frame, i })).filter(({ frame, i }) =>
  i > 240 && i < swimming.length - 240 && frame.upright < .42 && frame.hands[0] > .17);
const stroke = horizontal.find(({ i }) => swimming[i - 1].hands[0] < swimming[i].hands[0] &&
  swimming[i + 1].hands[0] < swimming[i].hands[0])?.frame;
if (stroke) {
  pack("swim_forward", swimming, stroke.time - .22, stroke.time + 1.28, 15, "125_06");
  pack("swim_fast", swimming, stroke.time - .22, stroke.time + 1.28, 15, "125_06");
}
const path = join(output, "motion.json");
const library = JSON.parse(await readFile(path, "utf8"));
library.capture = packed;
await writeFile(path, JSON.stringify(library));
await writeFile(join(output, "action-sources.json"), JSON.stringify(Object.fromEntries(
  Object.entries(packed).map(([name, { source, from, to, mirrored }]) => [name, { source, from, to, mirrored }]),
), null, 2) + "\n");
for (const [name, take] of Object.entries(packed)) console.log(name, take.source, take.from.toFixed(3), take.to.toFixed(3));
