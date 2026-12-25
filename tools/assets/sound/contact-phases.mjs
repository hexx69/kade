// Reads the shipped motion data and emits normalized stance intervals for residents and the hound.
import { readFileSync } from "node:fs";
import { AnimationMixer, PropertyBinding, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";

async function rig(path) {
  const glb = readFileSync(path);
  const oldLength = glb.readUInt32LE(12);
  const doc = JSON.parse(glb.toString("utf8", 20, 20 + oldLength));
  for (const node of doc.nodes) { delete node.mesh; delete node.skin; }
  for (const field of ["meshes", "images", "textures", "materials"]) delete doc[field];
  doc.extensionsRequired = doc.extensionsRequired?.filter(name => name === "EXT_meshopt_compression");
  const json = Buffer.from(JSON.stringify(doc));
  const paddedLength = (json.length + 3) & ~3;
  const head = Buffer.alloc(20 + paddedLength, " ");
  glb.copy(head, 0, 0, 20);
  head.writeUInt32LE(paddedLength + glb.length - oldLength, 8);
  head.writeUInt32LE(paddedLength, 12);
  json.copy(head, 20);
  const bytes = Uint8Array.from(Buffer.concat([head, glb.subarray(20 + oldLength)]));
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes.buffer, "");
}

const framesPerCycle = 120;
const point = new Vector3();
function intervalMasks(root, names, pose, plantedDistance) {
  const feet = names.map(name => root.getObjectByName(PropertyBinding.sanitizeNodeName(name)));
  const heights = feet.map(() => new Float32Array(framesPerCycle));
  for (let frame = 0; frame < framesPerCycle; frame++) {
    pose(frame / framesPerCycle);
    root.updateMatrixWorld(true);
    feet.forEach((foot, index) => { heights[index][frame] = foot.getWorldPosition(point).y; });
  }
  const floor = heights.map(foot => Math.min(...foot) + plantedDistance);
  return Array.from({ length: framesPerCycle }, (_, frame) => heights.reduce(
    (mask, foot, index) => mask | (Number(foot[frame] <= floor[index]) << index), 0,
  ).toString(16)).join("");
}

const hound = await rig("lab/public/hound.glb");
const paws = ["Digits.L", "Digits.R", "Toes.L", "Toes.R"];
const result = { dog: {} };
const mixer = new AnimationMixer(hound.scene);
for (const clip of hound.animations.filter(clip => ["Walk", "Trot", "Gallop"].includes(clip.name))) {
  const action = mixer.clipAction(clip).play();
  result.dog[clip.name] = intervalMasks(hound.scene, paws, phase => mixer.setTime(phase * clip.duration), .022);
  action.stop();
}

const data = Uint8Array.from(readFileSync("src/kade/assets/life/motion.bin")).buffer;
const length = new DataView(data).getUint32(0, true);
const bank = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, length)));
const frames = new Int16Array(data, 4 + length);
const axis = new Vector3();
for (const body of ["female", "male"]) {
  const { scene } = await rig(`src/kade/assets/life/${body}.glb`);
  const { names, clips } = bank[body], stride = names.length * 4 + 1;
  const joints = names.map(name => scene.getObjectByName(name));
  const pelvis = joints[clips.idle.pelvis], rest = pelvis.position.clone();
  result[body] = {};
  for (const name of ["walk", "run", "carry"]) {
    const clip = clips[name];
    axis.fromArray(clip.axis);
    result[body][name] = intervalMasks(scene, ["foot_l", "foot_r"], phase => {
      const offset = clip.offset + Math.round(phase * (clip.frames - 1)) * stride;
      joints.forEach((joint, index) => { joint.quaternion.fromArray(frames, offset + index * 4).normalize(); });
      pelvis.position.copy(rest).addScaledVector(axis, frames[offset + stride - 1] / 1000);
    }, .025);
  }
}
console.log(JSON.stringify(result, null, 2));
