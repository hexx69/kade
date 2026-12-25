import crabData from "../data/crab.json" with { type: "json" };
import { crabOn } from "../crab/state.ts";
import cfg from "../data/fight.json" with { type: "json" };
import { active, type World } from "../world.ts";
import { bellNear } from "./round.ts";

export function createFightHud(w: World) {
  const panel = document.querySelector<HTMLElement>("#fight")!,
    health = document.querySelector<HTMLMeterElement>("#health")!,
    balance = document.querySelector<HTMLMeterElement>("#balance")!,
    charge = document.querySelector<HTMLMeterElement>("#charge")!,
    bell = document.querySelector<HTMLElement>("#ring-bell")!,
    warning = document.querySelector<HTMLElement>("#fight-warning")!,
    fade = document.querySelector<HTMLElement>("#fight-fade")!;
  return (playing: boolean) => {
    const f = w.fight, h = active(w), s = h.fight, shown = playing && f.mode === "active";
    const c = w.crab, boss = shown && crabOn(c);
    panel.hidden = !shown;
    bell.hidden = !playing || f.mode !== "quiet" || w.crab.won || !bellNear(h.pos);
    if (shown) {
      health.max = cfg.health[s.kind]; health.value = s.hp;
      balance.max = cfg.balance[s.kind]; balance.value = s.balance;
      charge.value = s.charge; charge.hidden = s.kind === 0;
    }
    const g = w.guards[f.turn], target = w.guards[f.lock];
    const windup = g?.fight.move === "guardHeavy" && g.fight.time < cfg.attacks.guardHeavy.startup;
    const broken = s.kind === 1 && s.drawn && target?.fight.move === "broken";
    if (boss) {
      const text = c.move === "snap" && c.time < crabData.snap ? "Snap" :
        c.move === "sweep" && c.time < crabData.sweep ? "Big claw · parry" :
        c.move === "tiles" && c.time < crabData.tiles ? "Tiles · block" :
        c.move === "roof" && h.name === "kade" ? "F · Lever" :
        c.move === "tipped" && h.name === "halvar" && s.drawn ? "F · Finish" : "";
      warning.hidden = !text;
      warning.textContent = text;
    } else warning.hidden = !shown || (!windup && !broken);
    if (!boss && shown && (windup || broken)) warning.textContent = windup ? "Heavy cut" : "F · Finish";
    fade.style.opacity = playing && f.mode === "lost" ? String(Math.min(1, Math.max(0, (f.reset - .72) / .55), Math.max(0, (cfg.reset - f.reset) / .28))) : "0";
  };
}
