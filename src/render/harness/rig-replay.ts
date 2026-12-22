import { BONE, FLAG, I, INSTANCE_WORDS } from "../../shared/contract.ts";

const HEADER_WORDS = 5;
const FRAME_WORDS = HEADER_WORDS + BONE.COUNT * INSTANCE_WORDS;
const phases = ["idle", "walk", "brake", "turn", "sprint", "stop"] as const;
const recording = import.meta.glob<string>("./fixtures/*.rig", { query: "?url", import: "default", eager: true });

function separation(words: Float32Array, base: number): number {
  const head = base + BONE.HEAD * INSTANCE_WORDS + I.POS;
  const torso = base + BONE.TORSO * INSTANCE_WORDS + I.POS;
  return Math.hypot(words[head] - words[torso], words[head + 1] - words[torso + 1], words[head + 2] - words[torso + 2]);
}

/** Replay records contain the simulation's exact instance words. Only the global origin and facing are rebased. */
export class RigReplay {
  readonly duration: number;
  readonly restSeparation: number;
  private readonly words: Uint32Array;
  private readonly floats: Float32Array;
  private readonly count: number;
  private readonly originTime: number;
  private readonly originGround: number;
  private readonly cosine: number;
  private readonly sine: number;
  private readonly halfCosine: number;
  private readonly halfSine: number;
  private cursor = 0;

  private constructor(data: ArrayBuffer) {
    if (!data.byteLength || data.byteLength % (FRAME_WORDS * 4)) throw Error("Invalid portrait rig recording");
    this.words = new Uint32Array(data);
    this.floats = new Float32Array(data);
    this.count = this.words.length / FRAME_WORDS;
    this.originTime = this.floats[1];
    this.originGround = this.floats[3];
    this.duration = this.floats[(this.count - 1) * FRAME_WORDS + 1] - this.originTime;
    const yaw = Math.PI - this.floats[2];
    this.cosine = Math.cos(yaw);
    this.sine = Math.sin(yaw);
    this.halfCosine = Math.cos(yaw * .5);
    this.halfSine = Math.sin(yaw * .5);
    let total = 0;
    let count = 0;
    for (let i = 0; i < this.count; i++) {
      const start = i * FRAME_WORDS;
      if (this.words[start + 4] !== 0) break;
      total += separation(this.floats, start + HEADER_WORDS);
      count++;
    }
    if (!count) throw Error("The rig recording needs idle samples for its standing check");
    this.restSeparation = total / count;
    for (let i = 0; i < this.count; i++) {
      const start = i * FRAME_WORDS;
      const phase = this.words[start + 4];
      if (phase !== 0 && phase !== 3 && phase !== 5) continue;
      this.checkStanding(this.floats, start + HEADER_WORDS, this.words[start], phase);
    }
  }

  static async load(): Promise<RigReplay | undefined> {
    const url = recording["./fixtures/standing-turn.rig"];
    if (!url) return undefined;
    const response = await fetch(url);
    if (!response.ok) throw Error("Could not load the portrait rig recording");
    return new RigReplay(await response.arrayBuffer());
  }

  write(seconds: number, output: Uint32Array, positions: Float32Array, start: number): number {
    const time = Math.min(Math.max(seconds, 0), this.duration) + this.originTime;
    let cursor = this.cursor;
    while (cursor > 0 && this.floats[cursor * FRAME_WORDS + 1] > time) cursor--;
    while (cursor + 1 < this.count && this.floats[(cursor + 1) * FRAME_WORDS + 1] <= time) cursor++;
    const first = cursor * FRAME_WORDS;
    const source = first + HEADER_WORDS;
    const originX = this.floats[source + I.POS];
    const originZ = this.floats[source + I.POS + 2];
    const cut = Math.abs(cursor - this.cursor) > 2;
    for (let bone = 0; bone < BONE.COUNT; bone++) {
      const from = source + bone * INSTANCE_WORDS;
      const to = start + bone * INSTANCE_WORDS;
      for (let word = 0; word < INSTANCE_WORDS; word++) output[to + word] = this.words[from + word];
      const x = this.floats[from + I.POS] - originX;
      const z = this.floats[from + I.POS + 2] - originZ;
      positions[to + I.POS] = this.cosine * x + this.sine * z;
      positions[to + I.POS + 1] -= this.originGround;
      positions[to + I.POS + 2] = this.cosine * z - this.sine * x;
      const qx = this.floats[from + I.ROT], qy = this.floats[from + I.ROT + 1];
      const qz = this.floats[from + I.ROT + 2], qw = this.floats[from + I.ROT + 3];
      positions[to + I.ROT] = this.halfCosine * qx + this.halfSine * qz;
      positions[to + I.ROT + 1] = this.halfCosine * qy + this.halfSine * qw;
      positions[to + I.ROT + 2] = this.halfCosine * qz - this.halfSine * qx;
      positions[to + I.ROT + 3] = this.halfCosine * qw - this.halfSine * qy;
      if (cut) output[to + I.FLAGS] |= FLAG.NO_INTERPOLATE;
    }
    this.cursor = cursor;
    const tick = this.words[first];
    const phase = this.words[first + 4];
    if (phase === 0 || phase === 3 || phase === 5) this.checkStanding(positions, start, tick, phase);
    return tick;
  }

  private checkStanding(words: Float32Array, base: number, tick: number, phase: number): void {
    const gap = separation(words, base);
    if (Math.abs(gap - this.restSeparation) <= .02) return;
    throw Error("Standing rig at tick " + tick + " (" + phases[phase] + "): head–torso distance "
      + gap.toFixed(4) + " m, idle " + this.restSeparation.toFixed(4) + " m");
  }
}
