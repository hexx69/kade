import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const input = process.argv[2];
if (!input) throw new Error("Pass the directory with the CC0 Freesound previews, named by sound ID.");
const out = fileURLToPath(new URL("../../public/audio/", import.meta.url));
const sampleRate = 24000;
const specs = [
  // name, Freesound ID, trim start, trim length, channels, filter, seam overlap
  ["city", 805343, 4, 29, 2, "highpass=f=90,lowpass=f=3400", 2],
  ["rain", 607228, 13, 29, 2, "highpass=f=210,lowpass=f=7900", 2],
  ["rain-roof", 577507, 17, 12, 2, "highpass=f=300,lowpass=f=6900", 1.5],
  ["step-0", 778501, 0, .63, 1, "highpass=f=110,lowpass=f=8800", 0],
  ["step-1", 778501, .025, .42, 1, "highpass=f=74,lowpass=f=6200", 0],
  ["step-2", 778501, .008, .46, 1, "highpass=f=82,lowpass=f=3500", 0],
  ["step-3", 778501, .018, .60, 1, "highpass=f=150,lowpass=f=7600", 0],
  ["step-grass", 521587, .078, .32, 1, "highpass=f=115", 0],
  ["step-metal", 463666, 1.86, .45, 1, "highpass=f=115", 0],
  ["cloth", 495390, 1.4, .51, 1, "highpass=f=200", 0],
  ["shot", 536630, 0, .85, 1, "highpass=f=55", 0],
  ["pass", 452756, 1, 8, 1, "highpass=f=60,lowpass=f=6200", 0]
];

function ffmpeg(args, inputBytes) {
  const process = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", ...args],
    { input: inputBytes, maxBuffer: 8_000_000 });
  if (process.status !== 0) throw process.error ?? new Error(process.stderr.toString());
  return process.stdout;
}

for (const [name, id, start, length, channels, filter, overlap] of specs) {
  const raw = ffmpeg(["-ss", String(start), "-i", resolve(input, `${id}.mp3`), "-t", String(length),
    "-ar", String(sampleRate), "-ac", String(channels), "-af", filter, "-f", "f32le", "pipe:1"]);
  const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / Float32Array.BYTES_PER_ELEMENT);
  const count = samples.length / channels;
  if (count < sampleRate * length * .98) throw new Error(`Short source for ${name}`);
  const seam = Math.round(overlap * sampleRate);
  const frames = count - seam;
  let peak = 0, energy = 0;
  for (let frame = 0; frame < frames; frame++) {
    const at = frame * channels;
    for (let ch = 0; ch < channels; ch++) {
      if (frame < seam) {
        const t = frame / seam * Math.PI / 2;
        samples[at + ch] = samples[at + ch] * Math.sin(t) + samples[at + ch + frames * channels] * Math.cos(t);
      } else if (!overlap) {
        const attacking = Math.min(1, frame / (sampleRate * (name === "shot" ? .001 : .012)));
        const releasing = Math.min(1, (frames - frame - 1) / (sampleRate * (name === "pass" ? .7 : .065)));
        samples[at + ch] *= Math.min(attacking, releasing);
      }
      if (overlap) {
        const edge = Math.min(frame, frames - frame - 1);
        const taper = sampleRate * .009;
        if (edge < taper) samples[at + ch] *= .5 - .5 * Math.cos(Math.PI * edge / taper);
      }
      const value = samples[at + ch];
      peak = Math.max(peak, Math.abs(value));
      energy += value ** 2;
    }
  }
  const used = frames * channels;
  const rms = Math.sqrt(energy / used);
  if (!Number.isFinite(rms) || rms < .0004) throw new Error(`Bad level for ${name}: ${rms}`);
  const gain = Math.min(.79 / peak, (overlap ? .125 : .18) / rms);
  for (let i = 0; i < used; i++) samples[i] *= gain;
  for (const [format, options] of [
    ["webm", ["-c:a", "libopus", "-b:a", channels === 1 ? "34k" : "55k"]],
    ["m4a", ["-c:a", "aac", "-b:a", channels === 1 ? "44k" : "64k"]]
  ]) {
    ffmpeg(["-y", "-f", "f32le", "-ar", String(sampleRate), "-ac", String(channels), "-i", "pipe:0",
      ...options, out + name + "." + format], raw.subarray(0, used * Float32Array.BYTES_PER_ELEMENT));
  }
  console.log(`${name}: ${(frames / sampleRate).toFixed(2)}s, RMS ${(20 * Math.log10(rms * gain)).toFixed(1)} dBFS`);
}
