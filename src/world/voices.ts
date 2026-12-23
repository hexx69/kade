// @ts-nocheck
import lines from "../../story/barks.json" with { type: "json" };
const NATURES = ["weary", "wary", "hothead", "wisecrack"];
export class Voices {
  constructor(camera, base = "/audio/") { this.camera = camera; this.base = base; this.last = new WeakMap(); this.lastHurt = new WeakMap(); this.busy = 0; this.until = 0; this.text = ""; this.active = new Set(); this.epoch = 0; this.master = this.volume = this.city = 1; }
  /** After the first click, when the browser allows sound. */
  async start() {
    if (this.ctx) return this.resume();
    const ctx = this.ctx = new AudioContext();
    this.out = ctx.createGain();
    this.speech = ctx.createGain();
    this.horns = ctx.createGain();
    this.speech.connect(this.out);
    this.horns.connect(this.out);
    this.out.connect(ctx.destination);
    this.mix(this.master, this.volume, this.city);
    const codec = document.createElement("audio").canPlayType('audio/webm; codecs="opus"') ? "webm" : "aac";
    this.codec = codec;
    try {
      [this.index, this.bank] = await Promise.all([
        fetch(this.base + "voice-index.json").then(r => r.json()),
        fetch(`${this.base}voice-${codec}.bin`).then(r => r.arrayBuffer()),
      ]);
    } catch (e) { console.warn("no voices", e); }
  }

  mix(master, voices, city) {
    this.master = master;
    this.volume = voices;
    this.city = city;
    if (!this.ctx) return;
    this.out.gain.value = this.paused ? 0 : master;
    this.speech.gain.value = voices;
    this.horns.gain.value = city;
  }

  pause() {
    this.paused = true;
    this.epoch++;
    this.until = 0;
    for (const source of this.active) source.stop();
    // Silence a horn already underway while its envelope finishes.
    if (this.out) this.out.gain.value = 0;
  }

  resume() {
    this.paused = false;
    this.mix(this.master, this.volume, this.city);
    if (this.ctx?.state === "suspended") return this.ctx.resume();
  }
  get subtitle() {
    return performance.now() < this.until ? this.text : "";
  }

  caption(text, kind, distance, seconds) {
    // A distant conversation should not cut off a nearby reaction.
    const now = performance.now();
    const priority = (kind === "HURT" ? 2 : kind === "CHAT" ? 0 : 1) - distance / 24;
    if (now < this.until && priority <= this.priority) return;
    this.priority = priority;
    this.text = text;
    this.until = now + Math.max(1600, text.length * 56, seconds * 1000 + 250);
  }

  async say(kind, who, x, z, loud = 1) {
    const e = this.camera.position, d = Math.hypot(x - e.x, z - e.z);
    if (this.paused || d > 24 || this.busy >= 4) return;
    const now = performance.now();
    const recent = kind === "HURT" ? this.lastHurt : this.last;
    if ((recent.get(who) ?? -Infinity) > now - (kind === "HURT" ? 850 : 4000)) return;
    who.nature ??= NATURES[Math.floor(Math.random() * NATURES.length)];
    const phrases = lines[kind]?.[who.nature];
    if (!phrases?.length) return;
    this.last.set(who, now);
    if (kind === "HURT") recent.set(who, now);
    // One roll selects both the recording and its transcript.
    const number = Math.floor(Math.random() * phrases.length);
    const text = phrases[number];
    const at = this.index?.[kind + "." + who.nature + "." + number]?.[this.codec];
    if (!this.bank || !at || this.ctx?.state !== "running" || this.master === 0 || this.volume === 0) {
      this.caption(text, kind, d, 0);
      return;
    }
    const epoch = this.epoch;
    this.busy++;
    try {
      const b = await this.ctx.decodeAudioData(this.bank.slice(at[0], at[0] + at[1]));
      if (epoch !== this.epoch) { this.busy--; return; }
      const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner();
      const m = this.camera.matrixWorld.elements;
      p.pan.value = Math.max(-.8, Math.min(.8, ((x - e.x) * m[0] + (z - e.z) * m[2]) / (d + 1.5)));
      g.gain.value = Math.min(1, 3.8 / (2 + d)) * Math.max(0, 1 - (d / 24) ** 2) * loud;
      s.buffer = b;
      s.playbackRate.value = who.woman ? 1.03 : .97;
      s.connect(g).connect(p).connect(this.speech);
      s.onended = () => { this.active.delete(s); this.busy--; };
      s.start();
      this.active.add(s);
      this.caption(text, kind, d, b.duration / s.playbackRate.value);
    } catch {
      this.busy--;
      if (epoch === this.epoch) this.caption(text, kind, d, 0);
    }
  }
  horn(x, z, pitch = 1, long = .35) { if (this.paused || this.ctx?.state !== "running" || !this.master || !this.city) return; const e = this.camera.position, d = Math.hypot(x - e.x, z - e.z); if (d > 90) return; const t = this.ctx.currentTime, g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 2400 / (1 + d / 40); const v = .16 / (1 + d / 9); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + .02); g.gain.setValueAtTime(v, t + long); g.gain.linearRampToValueAtTime(0, t + long + .06); g.connect(f).connect(this.horns); for (const h of [392, 494]) { const o = this.ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = h * pitch; o.connect(g); o.start(t); o.stop(t + long + .1); } }
}
