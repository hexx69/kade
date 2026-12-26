// The first page of the game: start and pause, the controls sheet, and the one-line help.
// Nothing here touches the document until createMenu is called, so the lists and the help can be tested without one.
import data from "./data/input.json" with { type: "json" };
import movement from "./data/movement.json" with { type: "json" };
import { attackOf } from "./fight/state.ts";
import { active, type World } from "./world.ts";

type Name = keyof typeof data.keys;
/** `codes` and `pad` are what the game really listens to; `key` and `stick` replace them where words say it better. */
export type Control = { label: string; codes: string[]; pad: number[]; key?: string; stick?: string; chord?: boolean };

const keys = data.keys, buttons: Partial<Record<Name, number[]>> = data.pad;
const from = (name: Name, label: string, more: Partial<Control> = {}): Control => ({ label, codes: keys[name], pad: buttons[name] ?? [], ...more });
// The fight keys are written into input.ts and pad.ts, not the data. The test presses every one of them.
const own = (label: string, codes: string[], pad: number[], more: Partial<Control> = {}): Control => ({ label, codes, pad, ...more });

const NAMES: Record<string, string> = { ShiftLeft: "Shift", ShiftRight: "Shift", Escape: "Esc", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
const PADS: Record<number, string> = { 0: "A", 1: "B", 2: "X", 3: "Y", 4: "LB", 5: "RB", 6: "LT", 7: "RT", 8: "View", 9: "Menu", 10: "Left stick click", 11: "Right stick click" };
export function keyName(code: string) { return NAMES[code] ?? code.replace(/^Key/, ""); }

export const CONTROLS: { title: string; rows: Control[] }[] = [
  { title: "Moving", rows: [
    own("Move", [...keys.forward, ...keys.left, ...keys.back, ...keys.right], [], {
      key: [keys.forward, keys.left, keys.back, keys.right].map((list) => keyName(list[0])).join(" ") + " or arrows", stick: "Left stick",
    }),
    from("run", "Run"),
    from("walk", "Walk or jog", { key: "C switches between them", stick: "Push the stick less or more" }),
    from("jump", "Jump, vault, climb"),
  ] },
  { title: "Swimming", rows: [
    from("dive", "Dive", { key: "Hold C, or Shift + W while looking down", stick: "Hold LT" }),
    from("ascend", "Swim up", { key: "Hold Space, or Shift + W while looking up", stick: "Hold RT" }),
    from("ascend", "Climb out", { key: "Hold Space and move toward the edge", stick: "Hold RT and push the left stick toward the edge" }),
  ] },
  { title: "Fighting (Halvar)", rows: [
    own("Draw or sheathe", ["KeyQ"], [10]),
    own("Light cut", [], [2], { key: "Left click" }),
    own("Thrust or running cut", [], [2], { key: "Forward + left click, add Shift for a running cut", stick: "Forward + X, add RB for a running cut" }),
    own("Heavy cut", [], [3], { key: "Hold left click" }),
    own("Guard and parry", [], [4], { key: "Right click" }),
    own("Dodge", keys.jump, [1]),
    own("Rising cut", [], [2], { key: "Left click as the dodge ends", stick: "X as the dodge ends" }),
    own("Jump in a fight", [], [], { key: "Shift + Space", stick: "RB + B" }),
    own("Lock on", ["KeyT"], [11]),
    own("Finish", ["KeyF"], [3]),
  ] },
  { title: "Camera and other", rows: [
    own("Look around", [], [], { key: "Mouse", stick: "Right stick" }),
    from("cinema", "Cinematic camera"),
    from("switch", "Switch hero"),
    own("Switch in a fight", keys.switch, [4, 10], { chord: true }),
    from("use", "Talk, take, or use", { key: "E or middle click" }),
    from("notebook", "Open or close Kade’s notebook", { chord: true }),
    from("pause", "Pause"),
    from("stats", "Frame numbers"),
    from("record", "Record frames"),
  ] },
];

export const keyText = (c: Control) => c.key ?? [...new Set(c.codes.map(keyName))].join(" or ");
export const padText = (c: Control) => c.stick ?? (c.chord ? c.pad.map((i) => PADS[i]).join(" + ") : c.pad.map((i) => PADS[i]).join(", ").replace(/, ([^,]*)$/, " or $1") || "—");

const HELP_SECONDS = 6, OFF = "afterkade.hints", SEEN = "afterkade.hints.seen";
type Store = Pick<Storage, "getItem" | "setItem">;
type Hint = "switch" | "block";
const HINTS: Record<Hint, string> = {
  switch: `${keyName(keys.switch[0])} / ${PADS[data.pad.switch[0]]}: play as Halvar`,
  block: "Right click / LB: block at the last moment",
};
/** Which help fits this moment. */
function fits(w: World): Hint | "" {
  const h = active(w), f = w.fight;
  if (f.mode === "active") {
    const g = w.guards[f.turn], a = g && attackOf(g.fight.move);
    // Only Halvar can parry, so the line waits for him.
    return h.name === "halvar" && a && g.fight.time < a.startup ? "block" : "";
  }
  const other = w.heroes[1 - w.active].pos, p = h.pos;
  // The stairs run down from the terrace, x -3..3 and z -8..0.
  const stairs = Math.abs(p.x) < 4 && p.z > -9 && p.z < 1;
  return h.name === "kade" && stairs && Math.hypot(other.x - p.x, other.y - p.y, other.z - p.z) <= movement.switchRange ? "switch" : "";
}
const done = (w: World, hint: Hint) => hint === "switch" ? active(w).name === "halvar" || w.fight.mode === "active" : active(w).fight.move === "guard";

/** One line at a time, each once, until it is done or its time is up. Storage may be refused, and the game goes on. */
export function createHints(storage: () => Store | undefined = () => globalThis.localStorage) {
  const get = (key: string) => { try { return storage()?.getItem(key) ?? ""; } catch { return ""; } };
  const set = (key: string, value: string) => { try { storage()?.setItem(key, value); } catch { /* It still holds until the page closes. */ } };
  const seen = new Set(get(SEEN).split(","));
  let on = get(OFF) !== "off", showing: Hint | "" = "", left = 0;
  return {
    get on() { return on; },
    toggle() { on = !on; showing = ""; set(OFF, on ? "on" : "off"); },
    /** A new game is taught again. */
    reset() { seen.clear(); showing = ""; set(SEEN, ""); },
    update(w: World, dt: number) {
      if (!on) return "";
      if (showing && ((left -= dt) <= 0 || done(w, showing))) showing = "";
      const next = fits(w);
      if (next && !seen.has(next)) {
        showing = next; left = HELP_SECONDS;
        seen.add(next); set(SEEN, [...seen].join(","));
      }
      return showing && HINTS[showing];
    },
  };
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const element = (tag: string, text = "") => { const e = document.createElement(tag); e.textContent = text; return e; };

export function createMenu(hooks: { resume(): void; started(): boolean }) {
  const menu = $("menu"), front = $("front"), sheet = $("controls"), play = $("play"), open = $("controls-open"), back = $("controls-back");
  const settings = $("settings"), openSettings = $("settings-open"), backSettings = $("settings-back");
  const hints = createHints(), toggle = $("hints"), help = $("help");
  for (const group of CONTROLS) {
    const table = element("table"), head = element("tr");
    head.append(element("th"), element("th", "Keyboard and mouse"), element("th", "Controller"));
    table.append(element("caption", group.title), head);
    for (const c of group.rows) {
      const row = element("tr");
      row.append(element("td", c.label), element("td", keyText(c)), element("td", padText(c)));
      table.append(row);
    }
    $("tables").append(table);
  }
  const label = () => { toggle.textContent = `Hints: ${hints.on ? "on" : "off"}`; };
  label();
  toggle.addEventListener("click", () => { hints.toggle(); label(); });

  const show = (page: HTMLElement) => {
    for (const p of [front, sheet, settings]) p.hidden = p !== page;
    menu.classList.toggle("reading", page !== front); menu.scrollTop = 0;
  };
  const goBack = () => {
    if (!front.hidden) return false;
    const from = settings.hidden ? open : openSettings;
    show(front); from.focus();
    return true;
  };
  open.addEventListener("click", () => { show(sheet); back.focus(); });
  openSettings.addEventListener("click", () => { show(settings); $("look-quality").focus(); });
  back.addEventListener("click", goBack); backSettings.addEventListener("click", goBack);

  /** Up and down through whatever can be chosen on the page in view. */
  const step = (by: number) => {
    const list = [...menu.querySelectorAll<HTMLElement>("button, input")].filter((e) => e.offsetParent !== null || e === document.activeElement);
    const at = list.indexOf(document.activeElement as HTMLElement);
    const next = list[at < 0 ? 0 : (at + by + list.length) % list.length];
    // A pad press is not a key, so the browser has to be told to draw the ring.
    next?.focus({ focusVisible: true } as FocusOptions);
  };
  menu.ownerDocument.addEventListener("keydown", (e) => {
    // On the controls sheet the arrows scroll, as on any page.
    if (menu.hidden || !sheet.hidden || (e.code !== "ArrowUp" && e.code !== "ArrowDown")) return;
    e.preventDefault(); step(e.code === "ArrowUp" ? -1 : 1);
  });

  let before = 0;
  return {
    hints, back: goBack,
    ready(saved: boolean) {
      play.hidden = open.hidden = openSettings.hidden = false; $("fresh").hidden = !saved;
      if (saved) play.textContent = "Continue";
      play.focus();
    },
    pause() {
      show(front); menu.hidden = false; menu.classList.add("paused"); $("paused").hidden = false;
      play.textContent = "Continue"; $("fresh").hidden = false; help.hidden = true; play.focus();
    },
    close() {
      show(front); menu.hidden = true;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    },
    /** The help line, once per drawn frame of play. */
    help(w: World, dt: number) {
      const text = hints.update(w, dt);
      if (help.hidden !== !text) help.hidden = !text;
      if (text && help.textContent !== text) help.textContent = text;
    },
    /** Read every frame so that a button held from play is not taken as a new press; `act` only while the menu is up. */
    pad(act: boolean) {
      const pad = [...(navigator.getGamepads?.() ?? [])].find(Boolean);
      const y = pad?.axes[1] ?? 0, x = pad?.axes[0] ?? 0;
      let bits = 0;
      for (let i = 0; pad && i < pad.buttons.length; i++) if (pad.buttons[i].pressed) bits |= 1 << i;
      // The stick counts as the d-pad once it is pushed well over.
      if (y < -.6) bits |= 1 << 12; if (y > .6) bits |= 1 << 13; if (x < -.6) bits |= 1 << 14; if (x > .6) bits |= 1 << 15;
      const fresh = bits & ~before, hit = (i: number) => !!(fresh & (1 << i));
      before = bits;
      if (!act || !fresh) return;
      const focus = document.activeElement;
      if (hit(9) || hit(1)) {
        // B and Menu are one step back. At the very start only Menu goes on into the game.
        if (!goBack() && (hooks.started() || hit(9))) hooks.resume();
      } else if (hit(0)) {
        if (focus instanceof HTMLButtonElement) focus.click(); else step(0);
      } else if (hit(12) || hit(13)) {
        if (!sheet.hidden) menu.scrollBy(0, hit(12) ? -120 : 120); else step(hit(12) ? -1 : 1);
      } else if ((hit(14) || hit(15)) && focus instanceof HTMLInputElement) {
        if (hit(14)) focus.stepDown(); else focus.stepUp();
        focus.dispatchEvent(new Event("input"));
      }
    },
  };
}
