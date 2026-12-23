// @ts-nocheck
import { shoreGain, stepBuffers } from "./harbor-audio.ts";
// ---- sound: wind and sea always, the engine when it runs
export function sound() { const A = new AudioContext(), out = A.createGain(); out.gain.value = .8; out.connect(A.destination); const nb = A.createBuffer(1, A.sampleRate * 4, A.sampleRate), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .97 + (Math.random() * 2 - 1) * .03; d[i] = b * 9; }
  const noise = (f, q, type, to = out) => { const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const l = A.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = A.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(to); s.start(0, Math.random() * 3); return [g, l]; };
  const waterPan = A.createStereoPanner(), waterLow = A.createBiquadFilter();
  waterLow.type = "lowpass"; waterLow.frequency.value = 2900;
  waterPan.connect(waterLow).connect(out);
  const [surge] = noise(230, .45, "lowpass", waterPan), [wash] = noise(730, .58, "bandpass", waterPan);
  const steps = stepBuffers(A), stepPan = A.createStereoPanner();
  stepPan.connect(out);
  let currentStep = null, stepNumber = 0;
  const [w1, wf] = noise(420, .6, "bandpass"), [air, af] = noise(900, .4, "bandpass"), [tyre] = noise(1500, .8, "bandpass"); const eng = A.createGain(), ef = A.createBiquadFilter(); eng.gain.value = 0; ef.type = "lowpass"; ef.frequency.value = 500; const ws = A.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.4); ws.curve = cv; ws.connect(ef).connect(eng).connect(out); const os = [[1, "sawtooth", .34], [.5, "sawtooth", .42], [1.5, "triangle", .22], [2.02, "sawtooth", .12]].map(([m, t, g]) => { const o = A.createOscillator(), q = A.createGain(); o.type = t; q.gain.value = g; o.connect(q).connect(ws); o.start(); return [o, m]; });
  const siren = A.createOscillator(), sirenGain = A.createGain();
  siren.type = "triangle"; sirenGain.gain.value = 0; siren.connect(sirenGain).connect(out); siren.start();
  const impacts = {
    scrape: { frequency: 1800, duration: .19, gain: .24 },
    impact: { frequency: 450, duration: .34, gain: .65 },
    glass: { frequency: 3200, duration: .24, gain: .28 },
    explosion: { frequency: 185, duration: .68, gain: 1.12 },
  };
  return { context: A, out, siren(level, phase) {
    const now = A.currentTime;
    siren.frequency.setTargetAtTime(670 + 340 * Math.sin(phase * 7), now, .04);
    sirenGain.gain.setTargetAtTime(level * .12, now, .08);
  }, vol: { engine: 1, city: 1 }, pause() { currentStep?.stop(); currentStep = null; A.suspend(); }, resume() { A.resume(); }, bump(k = .5) { const s = A.createBufferSource(), g = A.createGain(), l = A.createBiquadFilter(); s.buffer = nb; l.type = "lowpass"; l.frequency.value = 260; g.gain.setValueAtTime(k, A.currentTime); g.gain.exponentialRampToValueAtTime(.001, A.currentTime + .45); s.connect(l).connect(g).connect(out); s.start(0, Math.random() * 2, .5); },
    step(surface, damp, foot, speed) {
      if (A.state !== "running" || this.vol.city === 0 || out.gain.value === 0) return;
      const now = A.currentTime;
      const source = A.createBufferSource(), gain = A.createGain();
      source.buffer = steps[damp && surface !== "grass" ? "wet" : surface][stepNumber++ % 4];
      gain.gain.value = Math.min(.64, .27 + speed * .064) * this.vol.city;
      stepPan.pan.setValueAtTime(foot === 0 ? -.22 : .22, now);
      source.connect(gain).connect(stepPan);
      currentStep?.stop();
      currentStep = source;
      source.onended = () => { if (currentStep === source) currentStep = null; };
      source.start();
    },
    vehicle(kind, strength) {
      const tone = impacts[kind], level = tone.gain * strength * this.vol.city;
      if (level < .002 || A.state !== "running") return;
      const source = A.createBufferSource(), filter = A.createBiquadFilter(), gain = A.createGain();
      source.buffer = nb;
      filter.type = kind === "scrape" || kind === "glass" ? "highpass" : "lowpass";
      filter.frequency.value = tone.frequency;
      gain.gain.setValueAtTime(level, A.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, A.currentTime + tone.duration);
      source.connect(filter).connect(gain).connect(out);
      source.start(0, Math.random() * 2, tone.duration);
    },
    set(car, t, shoreDistance = Infinity, sheltered = false, shorePan = 0) {
      const now = A.currentTime, rpm = car?.rpm ?? 0, load = car?.driveLoad ?? 0, speed = car?.roadSpeed ?? 0;
      const volume = this.vol.engine;
      const city = this.vol.city, water = shoreGain(shoreDistance, sheltered) * city;
      const wave = .55 + .28 * Math.sin(t * .74) + .17 * Math.sin(t * 1.19 + .8);
      surge.gain.setTargetAtTime(water * (.12 + wave * .23), now, .6);
      wash.gain.setTargetAtTime(water * (.09 + wave * .35), now, .55);
      waterPan.pan.setTargetAtTime(shorePan * .65, now, .28);
      waterLow.frequency.setTargetAtTime(sheltered ? 580 : 2900, now, .42);
      w1.gain.setTargetAtTime((.055 + .03 * Math.sin(t * .4)) * city * (sheltered ? .24 : 1), now, .5);
      wf.frequency.setTargetAtTime(380 + 160 * Math.sin(t * .23), now, .8);
      const frequency = 34 + rpm * 118;
      for (const [oscillator, harmonic] of os) oscillator.frequency.setTargetAtTime(frequency * harmonic, now, .03);
      ef.frequency.setTargetAtTime(260 + rpm * 1500 + load * 700, now, .06);
      eng.gain.setTargetAtTime(car ? (.10 + load * .07) * volume : 0, now, .12);
      air.gain.setTargetAtTime(Math.min(.30, speed * speed * .00022) * volume, now, .1);
      af.frequency.setTargetAtTime(500 + speed * 26, now, .1);
      tyre.gain.setTargetAtTime(car?.slide > 2.2 ? .22 * volume : 0, now, .06);
    }
  };
}
