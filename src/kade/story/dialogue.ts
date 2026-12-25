import voices from "../data/story/voices.json" with { type: "json" };
import { STEP } from "../loop.ts";
import type { V } from "../physics.ts";
import type { Resident } from "../life/people.ts";
import type { World } from "../world.ts";

export type Person = keyof typeof voices;
export type Mood = "first" | "later" | "guards" | "end";
export const voice = (id: Person, mood: Mood) => voices[id][mood];
export const names = voices;
export function dialogue() {
  return { person: null as Resident | null, speaker: "", lines: [] as readonly string[],
    line: 0, left: 0, hero: -1, automatic: false, nextSpeaker: "" };
}
export function closeSpeech(w: World) {
  const d = w.speech;
  d.person = null; d.speaker = ""; d.left = 0;
}
export function speak(w: World, speaker: string, lines: readonly string[], person: Resident | null = null, automatic = false, nextSpeaker = "") {
  Object.assign(w.speech, { person, speaker, lines, line: 0, left: 4.5, hero: w.active, automatic, nextSpeaker });
}
export function nextLine(w: World) {
  const d = w.speech;
  if (++d.line >= d.lines.length) closeSpeech(w);
  else {
    d.left = 4.5;
    if (d.nextSpeaker) { d.speaker = d.nextSpeaker; d.nextSpeaker = ""; }
  }
}
export function nearby(w: World) {
  const from = w.heroes[w.active].pos;
  let best = 2.25, found: Resident | null = null;
  for (const p of w.life.people) {
    const distance = gap(from, p.pos);
    if (p.hidden || distance >= best || Math.abs(from.y - p.pos.y) > 1) continue;
    found = p; best = distance;
  }
  return found;
}
const gap = (a: V, b: V) => Math.hypot(a.x - b.x, a.z - b.z);
export function speechStep(w: World, danger: boolean) {
  const d = w.speech, p = w.heroes[w.active].pos;
  if (!d.speaker) return;
  if (danger || d.hero !== w.active || (d.person && (gap(p, d.person.pos) > 2.8 || Math.abs(p.y - d.person.pos.y) > 1.1))) closeSpeech(w);
  else if (d.automatic && (d.left -= STEP) <= 0) nextLine(w);
}
