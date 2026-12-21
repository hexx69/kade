import { BARK } from "../shared/contract.ts";
import barks from "../../story/barks.json";

const temperaments = ["weary", "wary", "hothead", "wisecrack"] as const;
export const streetLines: string[][] = [];
export const streetKeys: string[][] = [];
for (const name of Object.keys(barks) as (keyof typeof barks)[]) {
  const lines: string[] = [], keys: string[] = [];
  for (const mood of temperaments) {
    for (const [i, line] of barks[name][mood].entries()) {
      lines.push(line);
      keys.push(`${name}.${mood}.${i}`);
    }
  }
  streetLines[BARK[name]] = lines;
  streetKeys[BARK[name]] = keys;
}

export const beds = ["city", "rain", "rain-roof"] as const;
export const cues = ["calm", "watched", "chase", "aftermath"] as const;
export const scoreNames = cues.map((cue) => `score-2026-${cue}`);
export const effects = ["step-0", "step-1", "step-2", "step-3", "cloth", "shot", "pass"] as const;
export const streetAssets = [...beds, ...effects, "title", ...scoreNames];
