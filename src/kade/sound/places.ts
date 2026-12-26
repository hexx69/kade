import town from "../data/town.json" with { type: "json" };
import { SEA } from "../swim.ts";
import type { World } from "../world.ts";
import { chooseVariant, type voicePool } from "./voices.ts";

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const falloff = (distance: number, range: number) => (1 - clamp(distance / range)) ** 2;
const market = town.awnings[0].at;
const shoreZ = -30 + SEA / .17;

export const placeClips = [
  "sea-bed-1", "sea-bed-2", "wave-1", "wave-2", "wave-3",
  "wind", "wheat", "gull", "swallow", "rope", "wood", "market", "underwater", "bubble",
] as const;
type Clip = typeof placeClips[number];
const url = (clip: Clip) => `/kade-audio/${clip}.m4a`;
export const placeURLs = placeClips.map(url);

export function levelsAt(x: number, y: number, z: number, submerged: boolean) {
  const beachX = clamp(x, 4.3, 39.4);
  const shoreline = x >= 4.3 && x <= 39.4 ? shoreZ : -30;
  const seaDistance = Math.hypot(y - SEA, Math.max(0, z - shoreline));
  const seaAir = (1 + seaDistance / 30) ** -2;
  const beachDistance = Math.hypot(x - beachX, y - SEA, z - shoreZ);
  let boat = town.boats[0], boatDistance = Infinity;
  for (const candidate of town.boats) {
    const [bx, by, bz] = candidate.at;
    const distance = Math.hypot(x - bx, y - by, z - bz);
    if (distance < boatDistance) { boat = candidate; boatDistance = distance; }
  }
  return {
    sea: .39 * seaAir,
    wave: .43 * falloff(beachDistance, 16),
    wind: (.80 + .22 * clamp(y / 6)) * (1 - .10 * seaAir),
    wheat: .30 * falloff(Math.hypot(x + 32, y - 5, z + 4), 23),
    market: .105 * falloff(Math.hypot(x - market[0], (y - .5) * 2, z - market[2]), 14),
    boat: .43 * falloff(boatDistance, 10),
    underwater: submerged ? .43 : 0,
    cutoff: submerged ? 380 : 22_000,
    seaX: clamp(x, -20, 39.4), seaZ: Math.min(shoreline - 4, z - 4),
    boatX: boat.at[0], boatZ: boat.at[2],
  };
}

export function placeSound(
  w: World, ctx: AudioContext, route: AudioNode, underwater: AudioNode, filter: BiquadFilterNode,
  clips: ReadonlyMap<string, AudioBuffer>, voices: ReturnType<typeof voicePool>,
) {
  const beds = [
    { clip: "sea-bed-1", level: "sea", share: .36 },
    { clip: "sea-bed-2", level: "sea", share: .72 },
    { clip: "wind", level: "wind", share: 1 },
    { clip: "market", level: "market", share: 1 },
    { clip: "underwater", level: "underwater", share: 1 },
  ] as const;
  const running = new Map<Clip, { gain: GainNode; pan: StereoPannerNode }>();
  const timers = [-1, -1, -1, -1, -1, -1];
  const wave = ["wave-1", "wave-2", "wave-3"] as const;
  let previousWave = -1, next = 0;

  function start(clip: Clip, volume: number, pan: number, loop = false) {
    const buffer = clips.get(url(clip));
    if (!buffer || volume < .003) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain(), panner = ctx.createStereoPanner();
    source.buffer = buffer; source.loop = loop;
    gain.gain.value = loop ? 0 : volume; panner.pan.value = pan;
    source.connect(gain).connect(panner).connect(
      clip === "underwater" || clip === "bubble" ? underwater : route,
    );
    if (loop) running.set(clip, { gain, pan: panner });
    voices.play(source, volume, () => {
      running.delete(clip); gain.disconnect(); panner.disconnect();
    }, ctx.currentTime, undefined, loop ? Math.random() * buffer.duration : 0);
  }

  return {
    reset() { next = 0; timers.fill(-1); },
    update(submerged: boolean) {
      const now = ctx.currentTime;
      if (now < next || w.area.name !== "terrace") return;
      next = now + .1;
      const { x, y, z } = w.heroes[w.active].pos;
      const levels = levelsAt(x, y, z, submerged);
      const yaw = w.camera.yaw, sin = Math.sin(yaw), cos = Math.cos(yaw);
      const pan = (tx: number, tz: number) => clamp(((x - tx) * cos + (tz - z) * sin) / 12, -.85, .85);
      filter.frequency.setTargetAtTime(levels.cutoff, now, .044);
      const seaPan = pan(levels.seaX, levels.seaZ);
      const marketPan = pan(market[0], market[2]);
      for (const bed of beds) {
        const volume = levels[bed.level] * bed.share;
        const balance = bed.level === "sea" ? seaPan : bed.level === "market" ? marketPan : 0;
        if (!running.has(bed.clip)) start(bed.clip, volume, balance, true);
        const sound = running.get(bed.clip);
        sound?.gain.gain.setTargetAtTime(volume, now, .11);
        sound?.pan.pan.setTargetAtTime(balance, now, .11);
      }
      function due(i: number, min: number, spread: number) {
        if (timers[i] < 0) timers[i] = now + .2 + Math.random() * min;
        if (timers[i] > now) return false;
        timers[i] = now + min + Math.random() * spread;
        return true;
      }
      if (due(0, 2, 4) && levels.wave > .01) {
        previousWave = chooseVariant(wave.length, previousWave);
        start(wave[previousWave], levels.wave, seaPan);
      }
      if (due(1, 2, 8)) start("wheat", levels.wheat, pan(-32, -4));
      if (due(2, 2, 6)) start(Math.random() < .5 ? "rope" : "wood", levels.boat, pan(levels.boatX, levels.boatZ));
      if (due(3, .7, 3)) start("bubble", levels.underwater * .55, Math.random() - .5);
      for (const [kind, timer, wait] of [["gull", 4, 4], ["swallow", 5, 3]] as const) {
        if (!due(timer, wait, 14)) continue;
        let loudest = 0, birdPan = 0;
        for (const bird of w.life.birds) {
          if (bird.spec.kind !== kind) continue;
          const volume = .54 * falloff(Math.hypot(x - bird.pos.x, y - bird.pos.y, z - bird.pos.z), 31);
          if (volume <= loudest) continue;
          loudest = volume; birdPan = pan(bird.pos.x, bird.pos.z);
        }
        start(kind, loudest, birdPan);
      }
    },
  };
}
