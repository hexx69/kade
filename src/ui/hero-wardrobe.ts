import type { Hero } from "../world/hero.ts";
import { HERO_OUTFITS, heroOutfit } from "../world/looks.ts";

export function heroWardrobe(cast: HTMLElement, selectedHero: () => Hero) {
  const select = cast.querySelector<HTMLSelectElement>("#hero-outfit")!;
  for (const [id, outfit] of Object.entries(HERO_OUTFITS)) select.add(new Option(outfit.label, id));

  select.onchange = () => {
    const hero = selectedHero();
    const outfit = heroOutfit(select.value);
    hero.setOutfit(outfit);
    try { localStorage.setItem(hero.vera ? "kade.outfit.vera" : "kade.outfit.kade", outfit); }
    catch { /* The selection still applies to this session. */ }
  };

  return {
    paint(switching: boolean) {
      select.disabled = switching;
      select.value = selectedHero().outfit;
    },
    dispose() { select.onchange = null; },
  };
}
