// Retargets the movements to Kade's Bip01 skeleton and packs them into one file for the game.
//   node tools/assets/motion/bake.mjs <downloads> [--out file] [--compare] [--swim-only|--walk-only --append-to file]
// <downloads> holds kade-build/after-kade/free/universal-animation-library[-2] and m2m/*.glb (see README.md).
import { readFileSync, writeFileSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { AnimationMixer, Matrix4, Quaternion, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder as threeMeshopt } from "three/addons/libs/meshopt_decoder.module.js";

globalThis.self ??= globalThis;
const [downloads, ...rest] = process.argv.slice(2);
if (!downloads) throw Error("usage: node tools/assets/motion/bake.mjs <downloads> [--out file] [--compare] [--swim-only --append-to file]");
const option = (name, fallback) => { const i = rest.indexOf(name); return i < 0 ? fallback : rest[i + 1]; };
const out = option("--out", "src/kade/assets/moves.bin"), compare = rest.includes("--compare");
const FPS = 30, Y = new Vector3(0, 1, 0);

// ---- Kade's skeleton, read from the model so that a new model of the same rig needs no change here.
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const model = (await io.read("lab/public/kade.glb")).getRoot();
const nodes = model.listNodes(), parentOf = new Map();
for (const n of nodes) for (const child of n.listChildren()) parentOf.set(child, n);
const FINGERS = ["0", "01", "02", "1", "11", "12", "2", "21", "22", "3", "31", "32", "4", "41", "42"];
const BODY = ["Pelvis", "Spine", "Spine1", "Spine2", "Neck", "Head"];
const LIMBS = ["Clavicle", "UpperArm", "Forearm", "Hand", "Thigh", "Calf", "Foot", "Toe0"];
const wanted = new Set(["Bip01", ...BODY.map((n) => "Bip01_" + n)]);
for (const s of ["L", "R"]) for (const n of [...LIMBS, ...FINGERS.map((f) => "Finger" + f)]) wanted.add(`Bip01_${s}_${n}`);
/** Parents before children. */
const skeleton = [];
(function walk(node, parent) {
  const keep = node.getName() === "Bip01" || parent >= 0;
  let index = -1;
  if (keep && wanted.has(node.getName())) {
    index = skeleton.length;
    skeleton.push({ name: node.getName(), parent, t: node.getTranslation(), q: node.getRotation() });
  }
  for (const child of node.listChildren()) walk(child, index >= 0 ? index : parent);
})(nodes.find((n) => n.getName() === "Bip01"), -1);
const above = [];
for (let n = parentOf.get(nodes.find((x) => x.getName() === "Bip01")); n; n = parentOf.get(n)) above.unshift(n);
for (const n of above) if (n.getRotation().some((v, i) => Math.abs(v - (i === 3 ? 1 : 0)) > 1e-6)) throw Error("Bip01 has a rotated parent");
const index = new Map(skeleton.map((b, i) => [b.name, i]));

// Rest pose in model space.
const restQ = [], restP = [];
for (const b of skeleton) {
  const q = new Quaternion().fromArray(b.q), p = new Vector3().fromArray(b.t);
  if (b.parent >= 0) { p.applyQuaternion(restQ[b.parent]).add(restP[b.parent]); q.premultiply(restQ[b.parent]); }
  restQ.push(q.normalize()); restP.push(p);
}
const at = (name) => restP[index.get(name)];
/** Sole points in each foot's own space: under the heel, and the ball of the foot. The model stands on y = 0. */
const sole = ["L", "R"].map((s) => {
  const i = index.get(`Bip01_${s}_Foot`), inverse = restQ[i].clone().invert(), ankle = restP[i], toe = at(`Bip01_${s}_Toe0`);
  const local = (x, y, z) => new Vector3(x, y, z).sub(ankle).applyQuaternion(inverse);
  return { foot: i, heel: local(ankle.x, 0, ankle.z - .06), ball: local(toe.x, 0, toe.z + .02) };
});

// ---- Sources. Each names its bones differently; `map` says which source bone drives which of ours.
const library = (name) => {
  const map = new Map([["Bip01_Pelvis", "pelvis"], ["Bip01_Spine", "pelvis"], ["Bip01_Spine1", "spine_01"], ["Bip01_Spine2", "spine_03"], ["Bip01_Neck", "neck_01"], ["Bip01_Head", name]]);
  for (const s of ["L", "R"]) {
    const l = s.toLowerCase();
    for (const [ours, theirs] of [["Clavicle", "clavicle"], ["UpperArm", "upperarm"], ["Forearm", "lowerarm"], ["Hand", "hand"], ["Thigh", "thigh"], ["Calf", "calf"], ["Foot", "foot"], ["Toe0", "ball"]]) map.set(`Bip01_${s}_${ours}`, `${theirs}_${l}`);
    ["thumb", "index", "middle", "ring", "pinky"].forEach((finger, f) => {
      for (let j = 0; j < 3; j++) map.set(`Bip01_${s}_Finger${f}${j ? j : ""}`, `${finger}_0${j + 1}_${l}`);
    });
  }
  return map;
};
const rocketbox = new Map(skeleton.slice(1).map((b) => [b.name, b.name]));

const loader = new GLTFLoader().setMeshoptDecoder(threeMeshopt);
const sources = new Map();
async function source(path) {
  if (sources.has(path)) return sources.get(path);
  const gltf = await loader.parseAsync(Uint8Array.from(readFileSync(path)).buffer, "");
  gltf.scene.updateMatrixWorld(true);
  const bone = (n) => gltf.scene.getObjectByName(n);
  const map = bone("Bip01_Pelvis") ? rocketbox : library(bone("Head") ? "Head" : "head");
  const hip = bone(map.get("Bip01_Pelvis"));
  const restWorld = new Map(), restPos = new Map();
  gltf.scene.traverse((o) => { restWorld.set(o.name, o.getWorldQuaternion(new Quaternion())); restPos.set(o.name, o.getWorldPosition(new Vector3())); });
  const s = { gltf, map, hip, restWorld, restPos, bone, mixer: new AnimationMixer(gltf.scene) };
  sources.set(path, s);
  return s;
}

// ---- Rest pose difference. A limb is turned until it lies like the source limb; the torso keeps Kade's own stoop.
const frame = (dir, side) => {
  const x = dir.clone().normalize(), z = new Vector3().crossVectors(x, side).normalize(), y = new Vector3().crossVectors(z, x);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
};
const AXIS = { x: new Vector3(1, 0, 0), z: new Vector3(0, 0, 1) };
function align(s, ours) {
  const limb = ours.match(/^Bip01_([LR])_(UpperArm|Forearm|Hand|Thigh|Calf|Finger(\d)(\d?))$/);
  if (!limb) return new Quaternion();
  const [, side, part, finger, joint] = limb, B = (n) => `Bip01_${side}_${n}`;
  let from, to, across;
  if (finger !== undefined) {
    // The last joint of a finger has no child of its own: it continues the one before.
    const j = Number(joint || 0), a = B("Finger" + finger + (j === 2 ? "1" : j ? String(j) : "")), b = B("Finger" + finger + (j === 0 ? "1" : "2"));
    from = a; to = b; across = [B("Finger4"), B("Finger1")];
  } else {
    from = ours;
    to = B({ UpperArm: "Forearm", Forearm: "Hand", Hand: "Finger2", Thigh: "Calf", Calf: "Foot" }[part]);
    across = part === "Hand" ? [B("Finger4"), B("Finger1")] : part === "Thigh" || part === "Calf" ? AXIS.x : AXIS.z;
  }
  const theirs = (n) => s.restPos.get(s.map.get(n));
  const sideOf = (get) => Array.isArray(across) ? get(across[1]).clone().sub(get(across[0])) : across;
  const ourFrame = frame(at(to).clone().sub(at(from)), sideOf(at));
  const theirFrame = frame(theirs(to).clone().sub(theirs(from)), sideOf(theirs));
  return theirFrame.multiply(ourFrame.invert());
}

/** Kade's pose while the source stands at `time`: model-space rotations, and how far the hips moved. */
function retarget(s, clip, time, offsets) {
  s.mixer.stopAllAction();
  const action = s.mixer.clipAction(clip).play();
  action.clampWhenFinished = true;
  s.mixer.setTime(Math.min(time, clip.duration - 1e-4));
  s.gltf.scene.updateMatrixWorld(true);
  const q = [], turned = new Quaternion();
  for (let i = 0; i < skeleton.length; i++) {
    const b = skeleton[i], theirs = s.map.get(b.name);
    if (theirs) {
      s.bone(theirs).getWorldQuaternion(turned);
      q.push(turned.clone().multiply(s.restWorld.get(theirs).clone().invert()).multiply(offsets[i]).multiply(restQ[i]).normalize());
    } else q.push(b.parent < 0 ? restQ[i].clone() : q[b.parent].clone().multiply(new Quaternion().fromArray(b.q)));
  }
  const hips = s.hip.getWorldPosition(new Vector3()).sub(s.restPos.get(s.hip.name)).multiplyScalar(at("Bip01_Pelvis").y / s.restPos.get(s.hip.name).y);
  // How far the body has turned about the vertical since rest, from the line across the hips.
  const left = s.bone(s.map.get("Bip01_L_Thigh")).getWorldPosition(new Vector3()).sub(s.bone(s.map.get("Bip01_R_Thigh")).getWorldPosition(new Vector3()));
  return { q, hips, yaw: Math.atan2(-left.z, left.x) };
}

/** Where each foot's heel and ball are, from a finished pose. */
function soles(pose) {
  const p = [];
  for (let i = 0; i < skeleton.length; i++) {
    const b = skeleton[i];
    if (b.parent < 0) p.push(new Vector3().fromArray(b.t).add(pose.hips));
    else p.push(new Vector3().fromArray(b.t).applyQuaternion(pose.q[b.parent]).add(p[b.parent]));
  }
  return sole.map((f) => ({ heel: f.heel.clone().applyQuaternion(pose.q[f.foot]).add(p[f.foot]), ball: f.ball.clone().applyQuaternion(pose.q[f.foot]).add(p[f.foot]) }));
}

async function bake([name, path, clipName, o = {}]) {
  const s = await source(path), clip = clipName ? s.gltf.animations.find((a) => a.name === clipName) : s.gltf.animations[0];
  if (!clip) throw Error(`${path} has no clip ${clipName}`);
  const offsets = skeleton.map((b) => (s.map.has(b.name) ? align(s, b.name) : new Quaternion()));
  const [from, to] = o.trim ?? [0, clip.duration], seconds = to - from;
  const count = Math.max(2, Math.round(seconds * FPS) + 1);
  let times = Array.from({ length: count }, (_, i) => from + seconds * i / (count - 1));

  if (o.by) {
    // Turns and climbs are read by how far they have come, not by the clock: the physics sets the pace.
    const fine = Array.from({ length: 121 }, (_, i) => { const t = from + seconds * i / 120, p = retarget(s, clip, t, offsets); return { t, v: o.by === "yaw" ? p.yaw : p.hips.y }; });
    for (let i = 1; i < fine.length; i++) if (o.by === "yaw") fine[i].v = fine[i - 1].v + Math.atan2(Math.sin(fine[i].v - fine[i - 1].v), Math.cos(fine[i].v - fine[i - 1].v));
    const start = fine[0].v, span = fine.at(-1).v - start;
    let most = 0;
    const done = fine.map((f) => (most = Math.max(most, Math.min(1, (f.v - start) / span))));
    times = Array.from({ length: o.frames }, (_, i) => fine[done.findIndex((d) => d >= i / (o.frames - 1) - 1e-6)].t);
  }
  const poses = times.map((t) => retarget(s, clip, t, offsets));

  if (o.by === "yaw") {
    const start = poses[0].yaw;
    for (const p of poses) {
      const back = new Quaternion().setFromAxisAngle(Y, -Math.atan2(Math.sin(p.yaw - start), Math.cos(p.yaw - start)));
      for (const q of p.q) q.premultiply(back);
      p.hips.applyQuaternion(back);
    }
  }
  // The game moves the body, so only the sway of the hips stays: no travel.
  const centre = new Vector3();
  if (o.loop) { for (const p of poses) centre.add(p.hips); centre.divideScalar(poses.length); } else centre.copy(poses[0].hips);
  for (const p of poses) { p.hips.x -= centre.x; p.hips.z -= centre.z; if (o.by) p.hips.x = p.hips.z = 0; if (o.by === "rise") p.hips.y = 0; }

  if (o.swimLift) {
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), o.swimPitch ?? 0);
    for (const p of poses) {
      for (const q of p.q) q.premultiply(tilt);
      p.hips.y += o.swimLift;
    }
  }

  // Over an obstacle the physics lifts the body, so the clip must not lift the feet as well: in every frame
  // the lower sole sits at the body's foot point and the legs only fold.
  if (o.tuck) for (const p of poses) p.hips.y -= Math.min(...soles(p).flatMap((f) => [f.heel.y, f.ball.y]));
  // Feet meet the ground: the lowest sole of the whole clip lies on it.
  else if (!o.air) {
    let low = Infinity;
    for (const p of poses) for (const f of soles(p)) low = Math.min(low, f.heel.y, f.ball.y);
    for (const p of poses) p.hips.y -= low;
  }

  // Which foot carries: low, and in a gait moving back under the body at the speed of the ground.
  const points = poses.map(soles), dt = seconds / (count - 1);
  let contact = points.map((feet, i) => feet.reduce((bits, f, side) => {
    const key = f.heel.y < f.ball.y ? "heel" : "ball", low = f[key].y;
    if (low > (o.speed ? .05 : .04)) return bits;
    if (o.speed) {
      const n = points.length - 1, a = points[(i - 1 + n) % n][side][key], b = points[(i + 1) % n][side][key];
      if (Math.abs((b.z - a.z) / (2 * dt) + o.speed) > o.speed * .5 + .25) return bits;
    }
    return bits | 1 << side;
  }, 0));
  if (o.speed) {
    // A one-frame gap or blip is noise, not a step.
    const n = contact.length - 1;
    for (let side = 0; side < 2; side++) for (let i = 0; i < n; i++) {
      const bit = 1 << side, before = contact[(i - 1 + n) % n] & bit, after = contact[(i + 1) % n] & bit;
      if (before === after) contact[i] = (contact[i] & ~bit) | before;
    }
    // Every gait starts where the left foot lands, so that they can be blended at one phase.
    let strike = 0;
    for (let i = 0; i < n; i++) if (contact[i] & 1 && !(contact[(i - 1 + n) % n] & 1)) { strike = i; break; }
    const turn = (list) => [...list.slice(strike, n), ...list.slice(0, strike), list[strike]];
    contact = turn(contact); poses.splice(0, poses.length, ...turn(poses));
  }
  if (o.loop) { poses[poses.length - 1] = poses[0]; contact[contact.length - 1] = contact[0]; }
  return { name, poses, contact, seconds, speed: o.speed, loop: !!o.loop };
}

const free = `${downloads}/kade-build/after-kade/free`;
const UAL1 = `${free}/universal-animation-library/files/Universal Animation Library[Standard]/Unreal-Godot/UAL1_Standard.glb`;
const UAL2 = `${free}/universal-animation-library-2/files/Universal Animation Library 2[Standard]/Unreal-Godot/UAL2_Standard.glb`;
const PEOPLE = "public/city/people/motions.glb", M2M = (n) => `${downloads}/m2m/${n}.glb`;
const loop = { loop: true }, gait = (speed) => ({ loop: true, speed });
const swims = [
  ["swimIdle", UAL1, "Swim_Idle_Loop", { loop: true, air: true, swimLift: 1.47 }],
  ["swimForward", UAL1, "Swim_Fwd_Loop", { loop: true, air: true, swimLift: 1.49, swimPitch: -.22 }],
];
const walking = ["walk", PEOPLE, "walk_hurried_m", gait(1.486)];
const list = rest.includes("--swim-only") ? swims : rest.includes("--walk-only") ? [walking] : [
  ...swims,
  ["idle", PEOPLE, "idle_1", loop],
  walking,
  ["jog", PEOPLE, "run", gait(3.189)],
  ["sprint", PEOPLE, "sprint", gait(5.025)],
  ["turnLeft", PEOPLE, "turn_l", { by: "yaw", frames: 17 }],
  ["turnRight", PEOPLE, "turn_r", { by: "yaw", frames: 17 }],
  ["turnAround", M2M("turn-left-180"), "", { by: "yaw", frames: 25 }],
  ["jumpStart", UAL1, "Jump_Start", { trim: [.3, .7], air: true }],
  ["jumpLoop", UAL1, "Jump_Loop", { loop: true, air: true }],
  ["jumpLand", UAL1, "Jump_Land", { trim: [.12, .72] }],
  ["vault", UAL2, "ClimbUp_1m", { tuck: true }],
  ["climb", M2M("ledge-climb-up"), "", { by: "rise", frames: 31, tuck: true }],
  // Ready for later work: no key asks for these yet.
  ["crouchIdle", UAL1, "Crouch_Idle_Loop", loop],
  ["crouchWalk", UAL1, "Crouch_Fwd_Loop", loop],
  ["roll", UAL1, "Roll"],
  ["slide", UAL2, "Slide_Start"],
  ["push", UAL1, "Push_Loop", loop],
  ["kneel", UAL1, "Fixing_Kneeling"],
  ["swordA", UAL2, "Sword_Regular_A"],
  ["swordB", UAL2, "Sword_Regular_B"],
  ["swordC", UAL2, "Sword_Regular_C"],
  ["block", UAL2, "Sword_Block"],
  ["hit", UAL1, "Hit_Chest"],
  ["death", UAL1, "Death01"],
  ["swordHeavy", UAL2, "Sword_Heavy_Combo", { trim: [0, .47] }],
  ["swordFinish", UAL2, "Sword_Dash"],
  ["swordDraw", M2M("weapon-draw"), ""],
  ["shieldIdle", UAL2, "Idle_Shield_Loop", loop],
  ["dodgeBack", M2M("dodge-back"), ""],
  ["dodgeLeft", M2M("dodge-left"), ""],
  ["dodgeRight", M2M("dodge-right"), ""],
];
// The hand-made game gaits, only to be compared with the recorded ones by eye.
if (compare) list.push(["libWalk", UAL1, "Walk_Loop", gait(1.45)], ["libJog", UAL1, "Jog_Fwd_Loop", gait(3.0)], ["libSprint", UAL1, "Sprint_Loop", gait(5.1)]);

const clips = {}, data = [];
let offset = 0;
const mm = (v) => Math.round(v * 1000);
for (const item of list) {
  const c = await bake(item);
  if (c.name === "walk") {
    // Both takes start on the same heel. Keep the recorded 1.49 m/s footwork and put a calmer
    // walk through the shoulders and hands at that phase.
    const neutral = await bake(["neutralWalk", PEOPLE, "walk_m", gait(1.031)]);
    c.poses.forEach((p, frame) => {
      if (frame === c.poses.length - 1) return; // The closing pose is the same object as the opening pose.
      const time = frame * (neutral.poses.length - 1) / (c.poses.length - 1);
      const from = neutral.poses[Math.floor(time)].q, to = neutral.poses[Math.ceil(time)].q;
      const original = p.q.map(q => q.clone()), amount = time % 1;
      for (const [i, b] of skeleton.entries()) {
        if (!/Spine[12]|Neck|Head|Clavicle|Arm|Forearm|Hand|Finger/.test(b.name)) continue;
        const parent = b.parent;
        const neutralParent = from[parent].clone().slerp(to[parent], amount);
        const neutralLocal = neutralParent.invert().multiply(from[i].clone().slerp(to[i], amount));
        p.q[i].copy(original[parent].clone().invert().multiply(original[i]).slerp(neutralLocal, .73));
        p.q[i].premultiply(p.q[parent]);
      }
    });
  }
  const stride = skeleton.length * 4 + 3, block = new Int16Array(c.poses.length * stride);
  c.poses.forEach((p, f) => {
    let k = f * stride;
    for (let i = 0; i < skeleton.length; i++) {
      const b = skeleton[i], q = b.parent < 0 ? p.q[i].clone() : p.q[b.parent].clone().invert().multiply(p.q[i]);
      q.normalize();
      // Neighbouring frames must lie on the same side, or blending takes the long way round.
      if (f && q.x * block[k - stride] + q.y * block[k - stride + 1] + q.z * block[k - stride + 2] + q.w * block[k - stride + 3] < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      block[k++] = Math.round(q.x * 32767); block[k++] = Math.round(q.y * 32767); block[k++] = Math.round(q.z * 32767); block[k++] = Math.round(q.w * 32767);
    }
    block[k++] = mm(skeleton[0].t[0] + p.hips.x); block[k++] = mm(skeleton[0].t[1] + p.hips.y); block[k] = mm(skeleton[0].t[2] + p.hips.z);
  });
  clips[c.name] = { seconds: +c.seconds.toFixed(4), frames: c.poses.length, offset, loop: c.loop, speed: c.speed, contact: c.contact.join("") };
  data.push(Buffer.from(block.buffer));
  offset += block.length;
}
const r = (v) => +v.toFixed(5);
const appendTo = option("--append-to", "");
if (appendTo) {
  const packed = readFileSync(appendTo), start = 4 + packed.readUInt32LE(0);
  const old = JSON.parse(packed.subarray(4, start));
  if (old.skeleton.length !== skeleton.length || old.skeleton.some((bone, i) => bone.name !== skeleton[i].name))
    throw Error("Cannot append poses made for a different rig");
  const stride = skeleton.length * 4 + 3;
  for (const [name, clip] of Object.entries(old.clips)) {
    if (clips[name]) continue;
    const first = start + clip.offset * 2, length = clip.frames * stride;
    clips[name] = { ...clip, offset };
    data.push(packed.subarray(first, first + length * 2));
    offset += length;
  }
}
const header = Buffer.from(JSON.stringify({
  skeleton: skeleton.map((b) => ({ name: b.name, parent: b.parent, t: b.t.map(r), q: b.q.map(r) })),
  sole: sole.map((f) => ({ heel: f.heel.toArray().map(r), ball: f.ball.toArray().map(r) })),
  clips,
}));
const prefix = Buffer.alloc(4 + Math.ceil(header.length / 4) * 4, " ");
prefix.writeUInt32LE(prefix.length - 4);
header.copy(prefix, 4);
const file = Buffer.concat([prefix, ...data]);
writeFileSync(out, file);
console.log(`${out}: ${list.length} clips, ${skeleton.length} bones, ${(file.length / 1e6).toFixed(2)} MB`);
for (const [name, c] of Object.entries(clips)) console.log(name.padEnd(11), String(c.seconds).padEnd(7), String(c.frames).padEnd(4), c.speed ?? "", c.speed ? c.contact : "");
