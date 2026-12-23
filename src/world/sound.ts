// @ts-nocheck
// ---- sound: wind and sea always, the engine when it runs
export function sound() { const A = new AudioContext(), out = A.createGain(); out.gain.value = .8; out.connect(A.destination); const nb = A.createBuffer(1, A.sampleRate * 4, A.sampleRate), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .97 + (Math.random() * 2 - 1) * .03; d[i] = b * 9; }
  const noise = (f, q, type) => { const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const l = A.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = A.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(out); s.start(0, Math.random() * 3); return [g, l]; };
  const [w1, wf] = noise(420, .6, "bandpass"), [air, af] = noise(900, .4, "bandpass"), [tyre] = noise(1500, .8, "bandpass"); const eng = A.createGain(), ef = A.createBiquadFilter(); eng.gain.value = 0; ef.type = "lowpass"; ef.frequency.value = 500; const ws = A.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.4); ws.curve = cv; ws.connect(ef).connect(eng).connect(out); const os = [[1, "sawtooth", .34], [.5, "sawtooth", .42], [1.5, "triangle", .22], [2.02, "sawtooth", .12]].map(([m, t, g]) => { const o = A.createOscillator(), q = A.createGain(); o.type = t; q.gain.value = g; o.connect(q).connect(ws); o.start(); return [o, m]; });
  const siren = A.createOscillator(), sirenGain = A.createGain();
  siren.type = "triangle"; sirenGain.gain.value = 0; siren.connect(sirenGain).connect(out); siren.start();
  return { context: A, out, siren(level, phase) {
    const now = A.currentTime;
    siren.frequency.setTargetAtTime(670 + 340 * Math.sin(phase * 7), now, .04);
    sirenGain.gain.setTargetAtTime(level * .12, now, .08);
  }, vol: { engine: 1, city: 1 }, pause() { A.suspend(); }, resume() { A.resume(); }, bump(k = .5) { const s = A.createBufferSource(), g = A.createGain(), l = A.createBiquadFilter(); s.buffer = nb; l.type = "lowpass"; l.frequency.value = 260; g.gain.setValueAtTime(k, A.currentTime); g.gain.exponentialRampToValueAtTime(.001, A.currentTime + .45); s.connect(l).connect(g).connect(out); s.start(0, Math.random() * 2, .5); },
    set(car, t) {
      const now = A.currentTime, rpm = car?.rpm ?? 0, load = car?.driveLoad ?? 0, speed = car?.roadSpeed ?? 0;
      const volume = this.vol.engine;
      w1.gain.setTargetAtTime((.055 + .03 * Math.sin(t * .4)) * this.vol.city, now, .5);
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
