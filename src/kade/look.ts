// The player's picture settings: quality, contrast, saturation and depth of field, kept in this browser.
export const LOOK = { quality: 0, contrast: 1, saturation: 1, depth: .6 };
/** Quality 0 finds the sharpest picture that stays smooth; the others hold what was asked for. */
export const QUALITY = [
  { name: "Automatic", ratio: 0, shadow: 2048 }, { name: "Low", ratio: 1, shadow: 1024 }, { name: "Medium", ratio: 1.3, shadow: 2048 },
  { name: "High", ratio: 1.7, shadow: 2048 }, { name: "Best", ratio: 2, shadow: 4096 },
];
export type Look = typeof LOOK;
const SLOT = "afterkade.look", LIMITS: Record<keyof Look, [number, number]> = { quality: [0, QUALITY.length - 1], contrast: [.7, 1.4], saturation: [0, 1.6], depth: [0, 1] };
const names = Object.keys(LOOK) as (keyof Look)[];

/** Anything missing or damaged falls back to the picture as it was drawn. */
export function readLook(text: string | null): Look {
  const look = { ...LOOK };
  try {
    const saved = JSON.parse(text ?? "null");
    for (const n of names) {
      const value = saved?.[n];
      if (Number.isFinite(value)) look[n] = Math.max(LIMITS[n][0], Math.min(LIMITS[n][1], value));
      if (n === "quality") look[n] = Math.round(look[n]);
    }
  } catch { /* Keep the defaults. */ }
  return look;
}

export function createLook(change: (look: Look) => void) {
  let look = { ...LOOK };
  try { look = readLook(localStorage.getItem(SLOT)); } catch { /* Storage may be refused. */ }
  const slider = (n: keyof Look) => document.getElementById(`look-${n}`) as HTMLInputElement;
  const label = () => {
    const name = QUALITY[look.quality].name;
    document.getElementById("quality-name")!.textContent = name; slider("quality").setAttribute("aria-valuetext", name);
  };
  const show = () => { for (const n of names) slider(n).value = String(look[n]); label(); };
  const apply = () => {
    change(look);
    try { localStorage.setItem(SLOT, JSON.stringify(look)); } catch { /* It still holds until the page closes. */ }
  };
  for (const n of names) slider(n).addEventListener("input", () => { look[n] = slider(n).valueAsNumber; label(); apply(); });
  document.getElementById("look-reset")!.addEventListener("click", () => { look = { ...LOOK }; show(); apply(); });
  show(); change(look);
}
