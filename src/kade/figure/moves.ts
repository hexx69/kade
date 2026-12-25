// Reads the clip file made by tools/assets/motion/bake.mjs.
import { AnimationClip, Object3D, QuaternionKeyframeTrack, VectorKeyframeTrack, type KeyframeTrack } from "three";

type Header = {
  skeleton: { name: string; parent: number; t: number[]; q: number[] }[];
  sole: { heel: number[]; ball: number[] }[];
  clips: Record<string, { seconds: number; frames: number; offset: number; loop: boolean; speed?: number; contact: string }>;
};
export type Move = { clip: AnimationClip; seconds: number; frames: number; loop: boolean; speed?: number; contact: Uint8Array };

export function readMoves(buffer: ArrayBuffer) {
  const length = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Header;
  const data = new Int16Array(buffer, 4 + length), bones = head.skeleton, stride = bones.length * 4 + 3;
  const moves: Record<string, Move> = {};
  for (const [name, c] of Object.entries(head.clips)) {
    const times = Float32Array.from({ length: c.frames }, (_, f) => c.seconds * f / (c.frames - 1));
    const tracks: KeyframeTrack[] = bones.map((bone, i) => {
      const values = new Float32Array(c.frames * 4);
      for (let f = 0; f < c.frames; f++) for (let k = 0; k < 4; k++) values[f * 4 + k] = data[c.offset + f * stride + i * 4 + k] / 32767;
      return new QuaternionKeyframeTrack(bone.name + ".quaternion", times, values);
    });
    const root = new Float32Array(c.frames * 3);
    for (let f = 0; f < c.frames; f++) for (let k = 0; k < 3; k++) root[f * 3 + k] = data[c.offset + f * stride + bones.length * 4 + k] / 1000;
    tracks.push(new VectorKeyframeTrack(bones[0].name + ".position", times, root));
    moves[name] = { clip: new AnimationClip(name, c.seconds, tracks), seconds: c.seconds, frames: c.frames, loop: c.loop, speed: c.speed, contact: Uint8Array.from(c.contact, Number) };
  }
  return { skeleton: bones, sole: head.sole, clips: moves };
}
export type Moves = ReturnType<typeof readMoves>;

/** The bare skeleton of the clip file, for tests: the game uses the bones of the loaded model. */
export function skeleton(moves: Moves) {
  const root = new Object3D(), bones = moves.skeleton.map((b) => {
    const bone = new Object3D();
    bone.name = b.name; bone.position.fromArray(b.t); bone.quaternion.fromArray(b.q);
    return bone;
  });
  moves.skeleton.forEach((b, i) => (b.parent < 0 ? root : bones[b.parent]).add(bones[i]));
  return root;
}
