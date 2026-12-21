import { readFileSync, mkdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const score = JSON.parse(readFileSync(root + "story/score.json", "utf8"));
const out = root + "public/audio";
mkdirSync(out, { recursive: true });
const rate = 24000;
const tau = 2 * Math.PI;
let seed = 24234;
function noise() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 2147483648 - 1;
}

function bounce(notes, bpm, future) {
  const beat = 60 / bpm;
  const frames = Math.round(rate * beat * score.bars * score.beatsPerBar);
  const samples = new Float32Array(frames * 2);
  for (const [instrument, onset, note, duration, velocity] of notes) {
    const start = Math.round(onset * beat * rate);
    const held = duration * beat;
    const release = future ? .82 : .34;
    const length = Math.ceil((held + release) * rate);
    const frequency = 440 * 2 ** ((note - 69) / 12);
    const gainLeft = instrument === "keys" ? .85 : 1;
    let brush = 0;
    for (let frame = 0; frame < length; frame++) {
      const t = frame / rate;
      const decay = Math.max(0, 1 - Math.max(0, t - held) / release) ** 2;
      const attack = Math.min(1, t / (future ? .15 : .006));
      const p = tau * frequency * t;
      let sample;
      if (instrument === "bass") {
        sample = Math.sin(p) + Math.sin(p * 2.002) * .34 * Math.exp(-t * 2.7) + Math.sin(p * 3.005) * .12 * Math.exp(-t * 8);
        sample *= future ? .23 : .24 * Math.exp(-t * .94);
      } else if (instrument === "keys") {
        if (future) {
          const vibrato = .24 * Math.sin(tau * 4.2 * t);
          sample = .13 * Math.sin(p + vibrato) + .066 * Math.sin(p * 2.012 - vibrato) + .035 * Math.sin(p * 2.731 + vibrato);
        } else {
          const hammer = .024 * noise() * Math.exp(-t * 135);
          sample = .13 * (Math.sin(p) + .55 * Math.sin(p * 1.0016)) * Math.exp(-t * 1.8)
            + .1 * Math.sin(p * 2.008) * Math.exp(-t * 4.9) + .047 * Math.sin(p * 3.04) * Math.exp(-t * 9) + hammer;
        }
      } else {
        const input = noise();
        brush += .15 * (input - brush);
        const sweep = Math.sin(Math.PI * Math.min(1, t / held)) ** 1.5;
        const wire = future ? Math.sin(tau * 206 * t) * Math.exp(-t * 9) * .02 : 0;
        sample = (input - brush) * sweep * .12 + brush * Math.exp(-t * 14) * .28 + wire;
      }
      const offset = ((start + frame) % frames) * 2;
      const value = sample * decay * attack * velocity;
      samples[offset] += value * gainLeft;
      samples[offset + 1] += value * (2 - gainLeft);
      if (instrument === "keys") {
        const reflection = (offset + (future ? 4910 : 2726)) % samples.length;
        samples[reflection] += value * .09;
        samples[reflection + 1] -= value * .12;
      }
    }
  }
  // Give lossy encoders a short, smooth boundary at their padding frames.
  const taper = Math.round(rate * .009);
  for (let i = 0; i < taper; i++) {
    const gain = .5 - .5 * Math.cos(Math.PI * i / taper);
    samples[2 * i] *= gain;
    samples[2 * i + 1] *= gain;
    samples[samples.length - 2 - 2 * i] *= gain;
    samples[samples.length - 1 - 2 * i] *= gain;
  }
  return Buffer.from(samples.buffer);
}

function encode(name, samples) {
  for (const [extension, options] of [
    ["webm", ["-c:a", "libopus", "-b:a", "52k"]],
    ["m4a", ["-c:a", "aac", "-b:a", "56k", "-movflags", "+faststart"]],
  ]) {
    const result = spawnSync("ffmpeg", ["-v", "error", "-y", "-f", "f32le", "-ar", String(rate),
      "-ac", "2", "-i", "pipe:0", ...options, `${out}/${name}.${extension}`], { input: samples, stdio: ["pipe", "inherit", "inherit"] });
    if (result.status !== 0) throw result.error ?? new Error(`${name} encode failed`);
  }
}

for (const [era, bpm] of Object.entries(score.beatsPerMinute)) {
  for (const [cue, notes] of Object.entries(score.cues)) {
    if (cue === "title" && era !== "2026") continue;
    encode(cue === "title" ? cue : `score-${era}-${cue}`, bounce(notes, bpm, era === "2226"));
  }
}
const ending = score.theme.map((note, i) => ["keys", 1 + 2.5 * i, note, 2.1, .54]);
encode("ending", bounce(ending, 61, true));
console.log("Rendered 8 street cues, title and ending in WebM and M4A.");
