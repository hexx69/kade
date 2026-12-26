import { SOUNDS, type Sound } from "../fight/state.ts";

const actionTakes: Record<Sound, number> = {
  bell: 1, draw: 3, warn: 3, swing: 3, body: 3, heavy: 3, guard: 3, parry: 3, stone: 3, dodge: 3, fall: 3,
  bark: 3, crabStep: 3, crabClaw: 3, crabTile: 3, crabBubble: 3, pickup: 3, repair: 3, notebook: 3,
};
export const actionLevels: Record<Sound, number> = {
  bell: 1.2, draw: .55, warn: .72, swing: .62, body: .85, heavy: 1.1, guard: .85, parry: 1, stone: .65,
  dodge: .48, fall: .85, bark: .67, crabStep: .80, crabClaw: .9, crabTile: .66, crabBubble: .36,
  pickup: .46, repair: .67, notebook: .5,
};

export const actionClips = {} as Record<Sound, readonly string[]>;
for (const sound of SOUNDS) {
  const name = sound.replace(/[A-Z]/g, letter => "-" + letter.toLowerCase());
  actionClips[sound] = Array.from({ length: actionTakes[sound] }, (_, i) => `/kade-audio/${name}-${i + 1}.m4a`);
}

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
