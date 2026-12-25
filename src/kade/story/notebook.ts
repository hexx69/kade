import data from "../data/story/regulator.json" with { type: "json" };
import { has, parts, task, type Part } from "./mission.ts";
import type { World } from "../world.ts";

const sketches = {
  spool: "M29 20q25-10 48 0v7l-8 4v28l8 4v7q-24 9-48 0v-7l8-4V31l-8-4zM39 37l28 5m-28 1 28 5m-28 1 28 5m-28 1 28 5",
  gear: "M47 11h12l2 8 8 2 6-5 8 8-4 7 4 7 8 1v12l-8 2-4 7 4 7-8 8-7-4-7 3-2 8H47l-2-8-8-3-7 4-8-8 4-7-4-7-8-2V39l8-1 4-7-4-7 8-8 6 5 9-2zM53 32a14 14 0 1 0 .1 28 14 14 0 1 0-.1-28",
  lever: "M22 69 70 25l9-11 11-2-7 13-48 47-12 6-8-3zm11 0 43-42m-51 51 8-6",
  ring: "M81 24C62 4 29 19 20 39c-9 19 1 35 21 37 27 3 56-28 40-52ZM69 32C56 21 34 31 29 46c-6 16 9 22 23 16 13-5 26-21 17-30ZM24 63q19 21 48-6",
  table: "M14 36 72 27l24 16-63 13zm19 20-2 29m59-41-1 29M21 42l-2 30m60-22-1 24M42 40l24-5m-19 8 31-6",
  bell: "M46 22c-5-12 14-13 12 0M24 61c17-16 9-39 27-39s13 23 32 39ZM23 61l1 6h60l-1-6m-37 6q8 21 15 0M52 76l-5 14",
  roof: "M11 51 51 17l44 32-11 6H21zm10 4-7 14 11 12 6-17m49-8 11 12-8 15-13-18M29 46l18-19m-4 20 9-22m22 24L59 30m-21 7 31 1",
  regulator: "M20 38 35 23h44l11 13-2 34-11 10H30L18 67Zm0 0 69-2m-59 44 2-38m45 38 1-41M42 31h28m-27 21h25v16H43zm6 5h13m-13 5h8",
};

function sketch(name: keyof typeof sketches) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 108 94"); svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", sketches[name]); svg.append(path);
  return svg;
}
const items = Object.entries(parts) as [Part, number][];
export function createNotebook(w: World, close: () => void) {
  const book = document.querySelector<HTMLElement>("#notebook")!;
  const closeButton = book.querySelector("button")!;
  closeButton.addEventListener("click", close);
  return {
    open() {
      const leaf = data.tasks[task(w)];
      book.querySelector("#task-note")!.textContent = leaf.note;
      book.querySelector("#task-sketch")!.replaceChildren(sketch(leaf.sketch as keyof typeof sketches));
      const found = book.querySelector("#found-parts")!;
      found.replaceChildren();
      for (const [id, bit] of items) {
        if (!has(w, bit)) continue;
        const row = document.createElement("li"), copy = document.createElement("div"), title = document.createElement("strong"), note = document.createElement("p");
        title.textContent = data.parts[id].name;
        note.textContent = data.parts[id].note;
        copy.append(title, note);
        row.append(sketch(id), copy);
        found.append(row);
      }
      if (!found.childElementCount) {
        const empty = document.createElement("li");
        empty.textContent = "Nothing in my pockets yet.";
        found.append(empty);
      }
      book.hidden = false; closeButton.focus({ preventScroll: true });
    },
    close() { book.hidden = true; closeButton.blur(); },
  };
}
