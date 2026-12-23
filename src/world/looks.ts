export type Tint = readonly [number, number, number];

export const HERO_MODELS = { vera: "woman_4", kade: "player" } as const;
export const CLERK_MODELS = { grocery: "woman_2", arms: "man_1" } as const;
export const PEER_MODELS = ["woman_1", "man_2", "woman_3", "man_3"] as const;

export const HERO_OUTFITS = {
  original: { label: "Original", tint: [1, 1, 1] },
  plum: { label: "Plum", tint: [1.63, .72, 1.12] },
  slate: { label: "Slate", tint: [.67, 1.29, 1.54] },
} as const satisfies Record<string, { label: string; tint: Tint }>;
export type HeroOutfit = keyof typeof HERO_OUTFITS;

export function heroOutfit(value: unknown): HeroOutfit {
  return typeof value === "string" && Object.hasOwn(HERO_OUTFITS, value) ? value as HeroOutfit : "original";
}

function appearanceSeed(id: string) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return hash >>> 0;
}

export const WARDROBE_UV_OFFSET = 32;
export const HEADWEAR = { none: 0, beanie: 1, cap: 2, headwrap: 3 } as const;
export const ACCESSORY = { none: 0, apron: 4, patch: 8, satchel: 12 } as const;
type Look = { tint: Tint; gear: number };
export type AppearanceRole = "civilian" | "bench" | "grocery" | "arms" | "peer" | "rider" | "officer" | "hero";

const plain: Tint = [1, 1, 1];
const palette = {
  original: plain,
  brick: [1.32, .81, .74],
  denim: [.68, .87, 1.29],
  olive: [.82, 1.13, .71],
  tobacco: [1.23, 1.06, .72],
  plum: [.89, .76, 1.18],
} as const satisfies Record<string, Tint>;
const everyday = Object.values(palette);
const knitwear = [palette.original, palette.brick, palette.plum, palette.denim];
const workwear = [palette.original, palette.denim, palette.olive, palette.tobacco];
const leather = [palette.original, palette.brick, palette.olive, palette.tobacco];
export const headwearFits = new Set<string>([
  ...PEER_MODELS, CLERK_MODELS.grocery, CLERK_MODELS.arms, "man_4", "man_7", "man_8", "man_9",
]);
export const satchelFits = new Set<string>(["woman_1", "woman_3", "man_2", "man_3", "man_7", "man_9"]);

export function personScale(kind: string, role: AppearanceRole, id: string, height: number) {
  if (role !== "civilian" && role !== "rider") return 1;
  if (!(height > 0) || !Number.isFinite(height)) return 1;
  // Keep the measured differences between models, with a stable spread in
  // metres within each model. Cabin poses stay inside the authored rig size.
  const fraction = ((appearanceSeed(id + "/" + kind) >>> 8) & 0xffff) / 0xffff;
  const offset = role === "rider" ? -.11 * fraction : -.145 + .27 * fraction;
  return Math.max(.91, Math.min(role === "rider" ? 1 : 1.07, (height + offset) / height));
}

export function personLook(kind: string, role: AppearanceRole, id: string, outfit: HeroOutfit = "original"): Look {
  if (role === "hero") return { tint: HERO_OUTFITS[outfit].tint, gear: 0 };
  if (role === "officer") return { tint: plain, gear: 0 };
  const seed = appearanceSeed(kind + "/" + id);
  if (role === "grocery") return { tint: leather[seed % leather.length], gear: HEADWEAR.headwrap + ACCESSORY.apron };
  if (role === "arms") return { tint: workwear[seed % workwear.length], gear: HEADWEAR.cap + ACCESSORY.patch };
  const head = headwearFits.has(kind) && (seed >>> 7) % 5 < 2 ? 1 + (seed >>> 16) % 2 : HEADWEAR.none;
  const bag = role !== "rider" && satchelFits.has(kind) && (seed >>> 20) % 4 === 0;
  const colors = bag ? leather : head === HEADWEAR.beanie ? knitwear : head === HEADWEAR.cap ? workwear : everyday;
  return { tint: colors[(seed >>> 1) % colors.length], gear: head + (bag ? ACCESSORY.satchel : ACCESSORY.none) };
}
