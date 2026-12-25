// Retarget the Quaternius takes to the two outfit skeletons, without shipping the mannequin.
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { NodeIO } from "@gltf-transform/core";
import { Quaternion, QuaternionLinearInterpolant, LinearInterpolant, Vector3 } from "three";

const [free, output] = process.argv.slice(2);
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });
const read = async path => (await io.read(path)).getRoot();
const universal = (pack, n) => {
  const dir = join(free, pack, "files");
  return join(dir, readdirSync(dir)[0], "Unreal-Godot", `UAL${n}_Standard.glb`);
};
const one = await read(universal("universal-animation-library", 1));
const two = await read(universal("universal-animation-library-2", 2));
const fish = await read(join(free, "mesh2motion/app/static/assets/human/animations/fishing-reel.glb"));
const clips = [
  ["idle", one, "Idle_Loop"], ["walk", one, "Walk_Loop"], ["run", one, "Jog_Fwd_Loop"],
  ["carry", two, "Walk_Carry_Loop"], ["basket", one, "Push_Loop"], ["sit", one, "Sitting_Idle_Loop"],
  ["goods", one, "Interact"], ["call", two, "Idle_Rail_Call"], ["greet", one, "Idle_Talking_Loop"],
  ["chop", two, "TreeChopping_Loop"], ["fish", fish, "Fishing_Reel"], ["hide", one, "Crouch_Idle_Loop"],
];
const quat = q => new Quaternion().fromArray(q);
const vec = v => new Vector3().fromArray(v);
const leaves = new Map();
for (const side of ["l", "r"]) {
  for (const [a, b] of [["upperarm", "lowerarm"], ["lowerarm", "hand"], ["thigh", "calf"], ["calf", "foot"]])
    leaves.set(a + "_" + side, b + "_" + side);
}
const detail = name => !/leaf|twist|ik_|index|middle|pinky|ring|thumb/i.test(name);
const data = [], header = {};
let offset = 0;
for (const body of ["female", "male"]) {
  const target = await read(join(output, body + ".glb"));
  const bones = target.listSkins()[0].listJoints().filter(n => detail(n.getName()));
  const names = bones.map(b => b.getName());
  const entry = header[body] = { names, clips: {} };
  const pelvis = bones.findIndex(b => b.getName() === "pelvis");
  for (const [name, source, clipName] of clips) {
    const clip = source.listAnimations().find(a => a.getName() === clipName);
    if (!clip) throw Error(clipName);
    const tracks = new Map(), rest = new Map();
    let seconds = 0;
    for (const n of source.listNodes()) {
      const parent = n.getParentNode();
      rest.set(n.getName().toLowerCase(), { name: n.getName().toLowerCase(), parent: parent?.getName().toLowerCase(),
        local: quat(n.getRotation()), world: quat(n.getWorldRotation()), point: vec(n.getWorldTranslation()), q: new Quaternion() });
    }
    for (const c of clip.listChannels()) {
      const sampler = c.getSampler(), time = sampler.getInput().getArray(), value = sampler.getOutput().getArray();
      const kind = c.getTargetPath(), key = c.getTargetNode().getName().toLowerCase();
      if (kind !== "rotation" && !(kind === "translation" && key === "pelvis")) continue;
      const Track = kind === "rotation" ? QuaternionLinearInterpolant : LinearInterpolant;
      tracks.set(key + kind, new Track(time, value, kind === "rotation" ? 4 : 3));
      seconds = Math.max(seconds, time.at(-1));
    }
    const frames = Math.max(2, Math.round(seconds * 20) + 1);
    const block = new Int16Array(frames * (bones.length * 4 + 1));
    const match = bones.map(b => {
      const key = b.getName().toLowerCase(), src = rest.get(key);
      const child = leaves.get(key), sourceChild = rest.get(child), targetChild = bones.find(n => n.getName() === child);
      const align = new Quaternion();
      if (src && sourceChild && targetChild)
        align.setFromUnitVectors(vec(targetChild.getWorldTranslation()).sub(vec(b.getWorldTranslation())).normalize(),
          sourceChild.point.clone().sub(src.point).normalize());
      return { key, src, rest: quat(b.getWorldRotation()), align, parent: bones.indexOf(b.getParentNode()), desired: new Quaternion() };
    });
    // Mesh2Motion’s compressed fishing clip applies an X-up root correction in its keys.
    const basis = name === "fish" ? new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2) : new Quaternion();
    const hipSource = source.listNodes().find(n => n.getName() === "pelvis");
    const hipTrack = tracks.get("pelvistranslation");
    const up = quat(hipSource.getParentNode().getWorldRotation()).invert();
    const dstUp = quat(bones[pelvis].getParentNode().getWorldRotation()).invert();
    const delta = new Vector3(), hip = vec(hipSource.getTranslation());
    const upWorld = new Vector3(0, 1, 0).applyQuaternion(up), axis = new Vector3(0, 1, 0).applyQuaternion(dstUp);
    for (let f = 0; f < frames; f++) {
      const t = f / (frames - 1) * seconds, done = new Set();
      const pose = n => {
        if (done.has(n)) return n.q;
        const track = tracks.get(n.name + "rotation");
        n.q.copy(track ? quat(track.evaluate(t)) : n.local);
        const parent = rest.get(n.parent);
        if (parent) n.q.premultiply(pose(parent));
        done.add(n);
        return n.q;
      };
      for (const m of match) {
        m.desired.copy(m.rest);
        if (m.src) m.desired.premultiply(m.align).premultiply(m.src.world.clone().invert()).premultiply(pose(m.src)).premultiply(basis);
      }
      let at = f * (bones.length * 4 + 1);
      for (const m of match) {
        const q = m.desired.clone();
        if (m.parent >= 0) q.premultiply(match[m.parent].desired.clone().invert());
        else q.premultiply(quat(bones[match.indexOf(m)].getParentNode()?.getWorldRotation() ?? [0, 0, 0, 1]).invert());
        for (const value of q.normalize().toArray()) block[at++] = Math.round(value * 32767);
      }
      const y = hipTrack ? delta.fromArray(hipTrack.evaluate(t)).sub(hip).dot(upWorld) : 0;
      block[at] = Math.round(y * 1000);
    }
    entry.clips[name] = { frames, seconds, offset, pelvis, axis: axis.toArray() };
    data.push(Buffer.from(block.buffer));
    offset += block.length;
  }
}
const meta = Buffer.from(JSON.stringify(header));
const prefix = Buffer.alloc(4 + Math.ceil(meta.length / 4) * 4, " ");
prefix.writeUInt32LE(prefix.length - 4);
meta.copy(prefix, 4);
writeFileSync(join(output, "motion.bin"), Buffer.concat([prefix, ...data]));
