import type { World } from "../world.ts";
import { SEA } from "../swim.ts";
import type { Sound } from "./state.ts";

const mix: Record<Sound, readonly [number, number, number, number]> = {
  crabStep: [104, 64, .17, .11], crabClaw: [380, 112, .24, .26],
  crabTile: [1320, 375, .29, .24], crabBubble: [134, 310, .22, .1],
  bell: [620, 602, .94, .19], draw: [2050, 580, .24, .18], warn: [130, 83, .22, .18],
  swing: [870, 160, .15, .25], body: [119, 46, .19, .43], heavy: [101, 35, .30, .50],
  guard: [590, 145, .23, .36], parry: [1160, 710, .30, .28], stone: [2150, 980, .16, .23],
  dodge: [550, 115, .25, .14], bark: [257, 111, .19, .27],
};

export function createFightSound(w: World, setting: HTMLInputElement) {
  let ctx: AudioContext | undefined, output: GainNode, master: DynamicsCompressorNode, record: MediaStreamAudioDestinationNode | undefined, noise: AudioBuffer, read = 0;
  try { setting.value = localStorage.getItem("afterkade.fight.volume") ?? ".65"; } catch { /* Storage may be disabled. */ }
  setting.addEventListener("input", () => {
    if (ctx && output) output.gain.setTargetAtTime(setting.valueAsNumber, ctx.currentTime, .035);
    try { localStorage.setItem("afterkade.fight.volume", setting.value); } catch { /* The live setting still works. */ }
  });
  let lastWater = "", splashAt = 0, heartAt = 0;
  function voice(at: number, route: AudioNode, from: number, to: number, length: number, volume: number, type: OscillatorType) {
    const c = ctx!, oscillator = c.createOscillator(), envelope = c.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length * .76);
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.linearRampToValueAtTime(volume, at + .018);
    envelope.gain.exponentialRampToValueAtTime(.001, at + length);
    oscillator.connect(envelope).connect(route); oscillator.start(at); oscillator.stop(at + length);
  }
  return {
    resume() {
      if (!ctx) {
        if (!globalThis.AudioContext) return;
        ctx = new AudioContext();
        output = ctx.createGain(); output.gain.value = setting.valueAsNumber;
        master = ctx.createDynamicsCompressor();
        output.connect(master).connect(ctx.destination);
        noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * .5), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        let seed = 2391;
        for (let i = 0; i < samples.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; samples[i] = seed / 2147483648 - 1; }
      }
      read = w.fight.serial; lastWater = w.heroes[w.active].water.mode;
      void ctx.resume();
    },
    pause() { void ctx?.suspend(); },
    capture() {
      if (!ctx) return undefined;
      if (!record) { record = ctx.createMediaStreamDestination(); master.connect(record); }
      return record.stream.getAudioTracks()[0];
    },
    update() {
      const f = w.fight, c = ctx;
      if (!c || c.state !== "running") return;
      const h = w.heroes[w.active];
      const at = c.currentTime, water = h.water.mode;
      const submerged = water === "swim" && h.pos.y + h.height < SEA - .09;
      if (submerged && h.water.breath < 10 && at >= heartAt) {
        voice(at, output, 71, 38, .18, .26, "sine");
        voice(at + .19, output, 64, 32, .14, .17, "sine");
        heartAt = at + .54 + h.water.breath * .045;
      }
      if (water && !submerged && (water !== lastWater || (h.anim.speed > .4 && at >= splashAt))) {
        const source = c.createBufferSource(), filter = c.createBiquadFilter(), envelope = c.createGain();
        const entry = water !== lastWater, tail = entry ? .34 : .19;
        source.buffer = noise; filter.type = "bandpass"; filter.Q.value = .52;
        filter.frequency.setValueAtTime(entry ? 1350 : 880, at);
        filter.frequency.exponentialRampToValueAtTime(285, at + tail);
        envelope.gain.setValueAtTime(entry ? .26 : .10, at);
        envelope.gain.exponentialRampToValueAtTime(.001, at + tail);
        source.connect(filter).connect(envelope).connect(output);
        source.start(at); source.stop(at + tail);
        splashAt = at + (water === "swim" ? .53 : .35);
      }
      lastWater = water;
      for (read = Math.max(read, f.serial - f.cue.length); read < f.serial; read++) {
        const e = f.cue[read % f.cue.length], [low, end, seconds, volume] = mix[e.sound];
        const at = c.currentTime, pan = c.createStereoPanner(), gain = c.createGain();
        const x = e.x - h.pos.x, z = e.z - h.pos.z;
        pan.pan.value = Math.max(-.8, Math.min(.8, (-x * Math.cos(w.camera.yaw) + z * Math.sin(w.camera.yaw)) / 4));
        gain.gain.value = 1 / (1 + Math.hypot(x, z) * .12);
        pan.connect(gain).connect(output);
        if (e.sound === "bell" || e.sound === "parry" || e.sound === "guard" || e.sound === "stone") {
          voice(at, pan, low, end, seconds, volume * .46, "sine");
          voice(at, pan, low * 2.31, end * 2.31, seconds * .64, volume * .18, "sine");
          voice(at, pan, low * 3.24, end * 3.17, seconds * .37, volume * .12, "triangle");
        } else if (e.sound === "crabStep" || e.sound === "crabClaw" || e.sound === "crabBubble" || e.sound === "body" || e.sound === "heavy" || e.sound === "bark" || e.sound === "warn") {
          voice(at, pan, low, end, seconds, volume * .66, "triangle");
          voice(at + .025, pan, low * 1.56, end * 1.56, seconds * .69, volume * .26, "sawtooth");
        }
        const source = c.createBufferSource(), tone = c.createBiquadFilter(), envelope = c.createGain();
        const tail = Math.min(.42, seconds), hiss = e.sound === "bell" ? .025 : volume * .52;
        source.buffer = noise; tone.type = "bandpass"; tone.Q.value = .75;
        tone.frequency.setValueAtTime(Math.max(260, low * 2.3), at);
        tone.frequency.exponentialRampToValueAtTime(Math.max(120, end * 1.8), at + tail);
        envelope.gain.setValueAtTime(hiss, at); envelope.gain.exponentialRampToValueAtTime(.001, at + tail);
        source.connect(tone).connect(envelope).connect(pan); source.start(at); source.stop(at + tail);
      }
    },
  };
}
