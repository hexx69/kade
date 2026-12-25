import type { Sound } from "../fight/state.ts";

export const actionTakes: Partial<Record<Sound, number>> = { parry: 3 };

export const actionClips = Object.fromEntries(
  Object.entries(actionTakes).map(([sound, count]) => [
    sound, Array.from({ length: count }, (_, i) => `/kade-audio/${sound.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase())}-${i + 1}.m4a`),
  ]),
) as Partial<Record<Sound, readonly string[]>>;

const reduction = 10 ** (-4 / 20);
export function duck(gain: AudioParam, at: number) {
  if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(at);
  else {
    const held = gain.value;
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(held, at);
  }
  gain.linearRampToValueAtTime(reduction, at + .014);
  gain.setValueAtTime(reduction, at + .414);
  gain.linearRampToValueAtTime(1, at + .494);
}
