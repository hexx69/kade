const STEP_TONES = {
  pavement: { length: .135, weight: .62, pitch: 96, grit: .18, color: .34 },
  asphalt: { length: .15, weight: .51, pitch: 75, grit: .29, color: .50 },
  grass: { length: .19, weight: .26, pitch: 65, grit: .48, color: .20 },
  gravel: { length: .17, weight: .41, pitch: 105, grit: .59, color: .47 },
  wet: { length: .19, weight: .34, pitch: 88, grit: .68, color: .26 },
} as const;

export type StepSurface = keyof typeof STEP_TONES;

export function shoreGain(distance: number, sheltered: boolean) {
  const reach = Math.max(0, 1 - distance / 110);
  return reach * reach * (3 - 2 * reach) * (sheltered ? .17 : 1);
}

export function stepBuffers(context: AudioContext) {
  const buffers = {} as Record<StepSurface, AudioBuffer[]>;
  let seed = 92377;
  for (const name of Object.keys(STEP_TONES) as StepSurface[]) {
    const { length, weight, pitch, grit, color } = STEP_TONES[name];
    buffers[name] = [];
    for (let i = 0; i < 4; i++) {
      const buffer = context.createBuffer(1, Math.ceil(length * context.sampleRate), context.sampleRate);
      const samples = buffer.getChannelData(0);
      let noise = 0, thud = 0;
      for (let j = 0; j < samples.length; j++) {
        const t = j / context.sampleRate, strike = t - .032 - .002 * i;
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const white = seed / 2 ** 31 - 1;
        noise += (white - noise) * color;
        thud += (noise - thud) * .04;
        const heel = Math.sin(t * (pitch + i * 4) * Math.PI * 2) * Math.exp(-t * 64);
        const sole = strike > 0 ? Math.exp(-strike * 36) * Math.min(1, strike / .007) : 0;
        const texture = name === "wet" ? Math.sin(t * 640 + t * t * 65000) * noise : noise - thud;
        const edge = Math.min(1, t / .003, (length - t) / .014);
        samples[j] = edge * (weight * (heel * .55 + thud * Math.exp(-t * 45)) +
          grit * texture * (.7 * Math.exp(-t * 48) + sole));
      }
      buffers[name].push(buffer);
    }
  }
  return buffers;
}
