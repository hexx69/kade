// The player's picture settings: contrast, saturation and depth of field, kept in this browser.
export const LOOK = { contrast: 1, saturation: 1, depth: 0 };
export type Look = typeof LOOK;
const SLOT = "afterkade.look", LIMITS: Record<keyof Look, [number, number]> = { contrast: [.7, 1.4], saturation: [0, 1.6], depth: [0, 1] };
const names = Object.keys(LOOK) as (keyof Look)[];

/** Anything missing or damaged falls back to the picture as it was drawn. */
export function readLook(text: string | null): Look {
  const look = { ...LOOK };
  try {
    const saved = JSON.parse(text ?? "null");
    for (const n of names) {
      const value = saved?.[n];
      if (Number.isFinite(value)) look[n] = Math.max(LIMITS[n][0], Math.min(LIMITS[n][1], value));
    }
  } catch { /* Keep the defaults. */ }
  return look;
}

export function createLook(change: (look: Look) => void) {
  let look = { ...LOOK };
  try { look = readLook(localStorage.getItem(SLOT)); } catch { /* Storage may be refused. */ }
  const slider = (n: keyof Look) => document.getElementById(`look-${n}`) as HTMLInputElement;
  const show = () => { for (const n of names) slider(n).value = String(look[n]); };
  const apply = () => {
    change(look);
    try { localStorage.setItem(SLOT, JSON.stringify(look)); } catch { /* It still holds until the page closes. */ }
  };
  for (const n of names) slider(n).addEventListener("input", () => { look[n] = slider(n).valueAsNumber; apply(); });
  document.getElementById("look-reset")!.addEventListener("click", () => { look = { ...LOOK }; show(); apply(); });
  show(); change(look);
}
