import { crabOn } from "../crab/state.ts";
import type { World } from "../world.ts";
import type { voicePool } from "./voices.ts";

type Mood = "explore" | "fight" | "boss" | "ending";
type Track = { source: AudioBufferSourceNode; gain: GainNode; mood: Mood };
const volume: Record<Mood, number> = { explore: .43, fight: .49, boss: .70, ending: .56 };

export function musicChoice(value: string | null) {
  return value === "2" ? 2 : value === "3" ? 3 : 1;
}

const musicURL = (mood: Mood, choice: number) => `/kade-audio/music-${mood === "ending" ? mood : `${mood}-${choice}`}.m4a`;
export const musicURLs = (choice: number) => (["explore", "fight", "boss", "ending"] as const).map(mood => musicURL(mood, choice));

export function musicPlayer(
  w: World, ctx: AudioContext, route: AudioNode, choice: number,
  buffers: ReadonlyMap<string, AudioBuffer>, pool: ReturnType<typeof voicePool>,
) {
  let current: Track | undefined, hero = w.active, endingPlayed = false, nextExplore = NaN;
  const tracks = new Set<Track>();
  const stopAll = () => { for (const track of tracks) pool.stop(track.source); };

  function fade(track: Track, now: number) {
    const param = track.gain.gain;
    if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
    else {
      const held = param.value;
      param.cancelScheduledValues(now);
      param.setValueAtTime(held, now);
    }
    param.linearRampToValueAtTime(0, now + 1.15);
    track.source.stop(now + 1.18);
    if (current === track) current = undefined;
  }

  function start(mood: Mood, now: number) {
    const buffer = buffers.get(musicURL(mood, choice));
    if (!buffer) return false;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = mood === "fight" || mood === "boss";
    gain.gain.value = 0;
    gain.gain.linearRampToValueAtTime(volume[mood], now + (source.loop ? .24 : .09));
    if (!source.loop) {
      gain.gain.setValueAtTime(volume[mood], now + buffer.duration - .45);
      gain.gain.linearRampToValueAtTime(0, now + buffer.duration);
    }
    source.connect(gain).connect(route);
    const track: Track = { source, gain, mood };
    tracks.add(track);
    current = track;
    pool.play(source, volume[mood] * .18, () => {
      gain.disconnect();
      tracks.delete(track);
      if (current === track) current = undefined;
    }, now);
    return true;
  }

  return {
    reset() {
      stopAll();
      hero = w.active;
      nextExplore = NaN;
    },
    update() {
      const now = ctx.currentTime;
      if (w.active !== hero) {
        stopAll();
        hero = w.active;
      }
      const ending = w.story.card > 0;
      if (!ending) endingPlayed = false;
      if (w.fight.mode === "lost" || w.heroes[w.active].fight.hp <= 0) {
        stopAll();
        nextExplore = NaN;
        return;
      }
      const mood = ending ? "ending" : crabOn(w.crab) ? "boss" : w.fight.mode === "active" ? "fight" : "explore";
      if (current && current.mood !== mood) fade(current, now);
      if (mood === "explore") {
        if (Number.isNaN(nextExplore)) nextExplore = now + 120 + Math.random() * 120;
        if (!current && now >= nextExplore && start("explore", now)) nextExplore = NaN;
        return;
      }
      nextExplore = NaN;
      if (current || (mood === "ending" && endingPlayed)) return;
      if (start(mood, now) && mood === "ending") endingPlayed = true;
    },
  };
}
