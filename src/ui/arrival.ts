import lines from "../../story/lines.json" with { type: "json" };
import { TITLE } from "./title.ts";
import { setCamera } from "../stream/block/viewpoints.ts";

export const OPENING_LINES = lines.filter((line) => line.scene === "opening");
export const OPENING_STILL = setCamera([48.1, 1.32, 19.4], [24.3, 2.16, 26.1], 37);
export const OPENING_MOVE = setCamera([47.38, 1.43, 19.58], [24.3, 2.13, 26], 38);
export const MENU_POSES = [
  { ...setCamera([43.8, .92, 22.72], [19, 1.22, 20.23], 39), focus: 6.5 },
  { ...setCamera([44.28, .96, 22.61], [17.33, 1.3, 20.26], 41), focus: 8 },
  { ...setCamera([43.54, .9, 22.72], [23.8, 1.24, 20.72], 38), focus: 6.1 },
] as const;

export function fillTitle(container: HTMLElement): void {
  document.title = TITLE;
  const [first, middle, last] = TITLE.split(" ");
  const late = document.createElement("span");
  late.className = "title-late";
  late.textContent = middle;
  container.replaceChildren(first + " ", late, " " + last);
}
