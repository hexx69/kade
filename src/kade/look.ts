// The player's picture settings: quality, contrast, saturation and depth of field, kept in this browser.
export const LOOK = { quality: 0, contrast: 1, saturation: 1, depth: .3, distance: 2 };
/** Quality 0 finds the sharpest picture that stays smooth; the others hold what was asked for. */
export const QUALITY = [
  { name: "Automatic", ratio: 0, shadow: 2048 }, { name: "Low", ratio: 1, shadow: 1024 }, { name: "Medium", ratio: 1.3, shadow: 2048 },
  { name: "High", ratio: 1.7, shadow: 2048 }, { name: "Best", ratio: 2, shadow: 4096 },
];
export const DETAIL = [
  { name: "Near", range: 1 }, { name: "Medium", range: 2 },
  { name: "Far", range: 5 }, { name: "Maximum", range: 12 },
];
export type Look = typeof LOOK;
const SLOT = "afterkade.look", LIMITS: Record<keyof Look, [number, number]> = { quality: [0, QUALITY.length - 1], contrast: [.7, 1.4], saturation: [0, 1.6], depth: [0, 1], distance: [0, DETAIL.length - 1] };
const names = Object.keys(LOOK) as (keyof Look)[];

/** Anything missing or damaged falls back to the picture as it was drawn. */
export function readLook(text: string | null): Look {
  const look = { ...LOOK };
  try {
    const saved = JSON.parse(text ?? "null");
    for (const n of names) {
      const value = saved?.[n];
      if (Number.isFinite(value)) look[n] = Math.max(LIMITS[n][0], Math.min(LIMITS[n][1], value));
      if (n === "quality" || n === "distance") look[n] = Math.round(look[n]);
    }
    // Older saves had no distance option and stored the old blur default with every picture setting.
    if (!Number.isFinite(saved?.distance) && saved?.depth === .6) look.depth = LOOK.depth;
  } catch { /* Keep the defaults. */ }
  return look;
}

export function createLook(change: (look: Look) => void) {
  let look = { ...LOOK };
  try { look = readLook(localStorage.getItem(SLOT)); } catch { /* Storage may be refused. */ }
  const slider = (n: keyof Look) => document.getElementById(`look-${n}`) as HTMLInputElement;
  const label = () => {
    for (const [setting, name] of [["quality", QUALITY[look.quality].name], ["distance", DETAIL[look.distance].name]] as const) {
      document.getElementById(`${setting}-name`)!.textContent = name;
      slider(setting).setAttribute("aria-valuetext", name);
    }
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
