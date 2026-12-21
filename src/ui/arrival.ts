import lines from "../../story/lines.json" with { type: "json" };
import { TITLE } from "./title.ts";
import { blockReviewPose } from "../stream/block/viewpoints.ts";

export const OPENING_LINES = lines.filter((line) => line.scene === "opening");
export const OPENING_STILL = { ...blockReviewPose(1), z: 13.95, fov: 42 * Math.PI / 180 };
export const MENU_POSES = [
  OPENING_STILL,
  { x: 25.65, y: 1.82, z: 17.13, yaw: -2.92, pitch: -.025, fov: .79 },
  { x: 32.02, y: 1.86, z: 15.58, yaw: -3.12, pitch: .028, fov: .87 },
] as const;

export function fillTitle(container: HTMLElement): void {
  document.title = TITLE;
  const [first, middle, last] = TITLE.split(" ");
  const late = document.createElement("span");
  late.className = "title-late";
  late.textContent = middle;
  container.replaceChildren(first + " ", late, " " + last);
}
