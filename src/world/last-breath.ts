// A single quiet exhale on death. Filtered noise shaped by falling vocal formants. No samples, no speech.
export function lastBreath(ctx: AudioContext, output: AudioNode, vera: boolean): void {
  const t = ctx.currentTime;
  // Vera's voice sits slightly higher and the breath is shorter
  const base = vera ? 320 : 220;
  const dur = vera ? 0.55 : 0.7;

  // Shared noise buffer — one second is more than enough for a single breath
  const len = ctx.sampleRate;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  let b = 0;
  for (let i = 0; i < len; i++) { b = b * 0.96 + (Math.random() * 2 - 1) * 0.04; ch[i] = b * 8; }

  const src = ctx.createBufferSource();
  src.buffer = buf;

  // Two formant bandpasses that drift downward as the lungs empty
  const f1 = ctx.createBiquadFilter();
  f1.type = "bandpass"; f1.frequency.value = base; f1.Q.value = 4;
  const f2 = ctx.createBiquadFilter();
  f2.type = "bandpass"; f2.frequency.value = base * 2.6; f2.Q.value = 6;

  // Envelope: quick onset, slow release — like air leaving without effort
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(vera ? 0.07 : 0.09, t + 0.04);
  env.gain.exponentialRampToValueAtTime(0.001, t + dur);

  // Formants fall as pressure drops
  f1.frequency.linearRampToValueAtTime(base * 0.55, t + dur);
  f2.frequency.linearRampToValueAtTime(base * 1.3, t + dur);

  // High-cut keeps it muffled and close
  const cut = ctx.createBiquadFilter();
  cut.type = "lowpass"; cut.frequency.value = 1800; cut.Q.value = 0.5;

  // Noise through both formants summed into the envelope
  const g1 = ctx.createGain(); g1.gain.value = 0.6;
  const g2 = ctx.createGain(); g2.gain.value = 0.25;

  src.connect(f1); f1.connect(g1); g1.connect(env);
  src.connect(f2); f2.connect(g2); g2.connect(env);
  env.connect(cut); cut.connect(output);

  src.start(t);
  src.stop(t + dur + 0.05);

  // Disconnect everything once the sound is done so nothing leaks
  src.onended = () => {
    src.disconnect(); f1.disconnect(); f2.disconnect();
    g1.disconnect(); g2.disconnect(); env.disconnect();
    cut.disconnect();
  };
}
