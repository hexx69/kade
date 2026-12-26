import { setMaxListeners } from "node:events";
import test from "node:test";
import assert from "node:assert/strict";
import data from "../../src/kade/data/input.json" with { type: "json" };
import { commands } from "../../src/kade/commands.ts";
import { createInput } from "../../src/kade/input.ts";
import { CONTROLS, createHints, keyText, padText } from "../../src/kade/menu.ts";

const rows = CONTROLS.flatMap((group) => group.rows);
// What each line of the controls page must do when its key or button is pressed.
const does = {
  "Move": "move", "Run": "run", "Walk or jog": "jog", "Jump, vault, climb": "jump", "Dive": "dive", "Swim up": "ascend", "Climb out": "ascend",
  "Draw or sheathe": "draw", "Light cut": "light", "Heavy cut": "heavy", "Thrust or running cut": "light", "Rising cut": "light", "Guard and parry": "guard", "Dodge": "dodge",
  "Jump in a fight": "jump", "Lock on": "target", "Finish": "takedown",
  "Look around": "look", "Cinematic camera": "cinema", "Switch hero": "switch", "Switch in a fight": "switch", "Talk, take, or use": "use", "Open or close Kade’s notebook": "notebook",
  "Pause": "pause", "Frame numbers": "stats", "Record frames": "record",
};
const fights = new Set(["draw", "light", "heavy", "guard", "dodge", "target", "takedown"]);

const page = new EventTarget();
// Every case makes its own input on this one page, so many listeners are expected here.
globalThis.window = page;
globalThis.document = Object.assign(new EventTarget(), { pointerLockElement: null });
setMaxListeners(0, page, globalThis.document);
let held = [];
const gamepad = () => ({ axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: held.includes(i) })) });
Object.defineProperty(globalThis, "navigator", { value: { getGamepads: () => [gamepad()] }, configurable: true });
const send = (target, type, extra) => target.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), extra));

/** A fresh input, something done to it, and what the game was told. */
async function press(action, act) {
  const canvas = new EventTarget(), c = commands(), called = new Set();
  held = [];
  const input = createInput(canvas, { playing: () => true, fighting: () => action === "fight", pause: () => called.add("pause"), resume() {}, stats: () => called.add("stats"), record: () => called.add("record"), notebook: () => { called.add("notebook"); return true; } });
  await act(canvas);
  input.read(c, .016);
  return (name) => name === "move" ? !!(c.moveX || c.moveY) : name === "jog" ? !c.walk : called.has(name) || !!c[name];
}
const mode = (name) => fights.has(name) ? "fight" : "walk";

test("every key on the controls page exists in the input and does what the line says", async () => {
  for (const row of rows) {
    const name = does[row.label];
    assert.ok(name, `no check for "${row.label}"`);
    assert.ok(keyText(row) && padText(row));
    for (const code of row.codes) {
      const told = await press(mode(name), () => send(page, "keydown", { code }));
      assert.ok(told(name), `${row.label}: ${code}`);
    }
  }
});

test("every controller button on the page does what the line says", async () => {
  for (const row of rows) {
    const name = does[row.label], kind = row.label === "Switch in a fight" || row.label === "Jump in a fight" ? "fight" : mode(name);
    // Pause, and the frame keys, have no button of their own to check here.
    for (const list of row.chord ? [row.pad] : row.pad.map((i) => [i])) {
      const told = await press(kind, () => { held = list; });
      if (name === "pause") assert.deepEqual(list, data.pad.pause);
      else assert.ok(told(name), `${row.label}: button ${list}`);
    }
  }
});

test("Shift and Space jump during a fight while Space alone dodges", async () => {
  const jump = await press("fight", () => {
    send(page, "keydown", { code: "ShiftLeft" });
    send(page, "keydown", { code: "Space" });
  });
  assert.ok(jump("jump"));
  assert.equal(jump("dodge"), false);
  const dodge = await press("fight", () => send(page, "keydown", { code: "Space" }));
  assert.ok(dodge("dodge"));
  assert.equal(dodge("jump"), false);
});

test("the mouse lines are true", async () => {
  const light = await press("fight", (canvas) => { send(canvas, "mousedown", { button: 0 }); send(page, "mouseup", { button: 0 }); });
  assert.ok(light("light"));
  const heavy = await press("fight", async (canvas) => { send(canvas, "mousedown", { button: 0 }); await new Promise((r) => setTimeout(r, 300)); });
  assert.ok(heavy("heavy"));
  const guard = await press("fight", (canvas) => send(canvas, "mousedown", { button: 2 }));
  assert.ok(guard("guard"));
});

const hero = (name, z = 0, move = "idle") => ({ name, pos: { x: 0, y: 4, z }, fight: { move, time: 0 } });
const world = (z = 0) => ({ active: 0, heroes: [hero("kade", z), hero("halvar", z + 1)], guards: [], fight: { mode: "quiet", turn: -1 } });
const memory = () => { const kept = new Map(); return { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }; };

test("help shows once, for six seconds or until done, and can be switched off for good", () => {
  const store = memory(), hints = createHints(() => store);
  assert.equal(hints.update(world(3), .1), "", "not away from the stairs");
  assert.match(hints.update(world(), .1), /Tab.*Halvar/);
  assert.ok(hints.update(world(), 5.8));
  assert.equal(hints.update(world(), .3), "");
  assert.equal(createHints(() => store).update(world(), .1), "", "once, also after a reload");
  hints.reset();
  assert.ok(hints.update(world(), .1), "a new game is taught again");
  assert.equal(hints.update({ ...world(), active: 1 }, .1), "", "done");

  const fight = world();
  fight.active = 1; fight.fight = { mode: "active", turn: 0 }; fight.guards = [hero("halvar", 0, "guardCut")];
  assert.match(hints.update(fight, .1), /last moment/);
  fight.heroes[1].fight.move = "guard"; fight.guards[0].fight.time = 9;
  assert.equal(hints.update(fight, .1), "");

  hints.reset(); hints.toggle();
  assert.equal(hints.update(world(), .1), "");
  assert.equal(createHints(() => store).on, false);
});

test("refused storage does not stop the help", () => {
  const hints = createHints(() => { throw Error("private window"); });
  assert.ok(hints.update(world(), .1));
  hints.toggle();
  assert.equal(hints.on, false);
});

test("the keys walk until C or Shift says otherwise, and never slow a fight", async () => {
  assert.ok((await press("walk", () => send(page, "keydown", { code: "KeyW" })))("walk"));
  assert.ok(!(await press("fight", () => send(page, "keydown", { code: "KeyW" })))("walk"));
});
