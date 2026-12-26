import fightData from "./data/fight.json" with { type: "json" };
// Keyboard, mouse and pad become commands, once per drawn frame. Nothing else in the game reads a device.
import data from "./data/input.json" with { type: "json" };
import type { Commands } from "./commands.ts";
import { createPad } from "./pad.ts";

export type Hooks = { playing(): boolean; pause(): void; resume(): void; stats(): void; record(): void; notebook?(): boolean; bookOpen?(): boolean; fighting?(): boolean; inWater?(): boolean };
export function createInput(canvas: HTMLCanvasElement, hooks: Hooks) {
  const down = new Set<string>(), pad = createPad(), keys = data.keys;
  let jump = false, swap = false, film = false, hurry = false, dx = 0, dy = 0, locked = false, dragging = false;
  let light = false, heavy = false, guard = false, draw = false, target = false, takedown = false, use = false, leftAt = -1;
  let bookChord = false;
  const held = (list: string[]) => { for (let i = 0; i < list.length; i++) if (down.has(list[i])) return true; return false; };
  const release = () => { down.clear(); jump = swap = film = false; dx = dy = 0; dragging = light = heavy = guard = draw = target = takedown = use = false; leftAt = -1; };

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (keys.stats.includes(e.code)) { e.preventDefault(); if (!e.repeat) hooks.stats(); return; }
    if (keys.record.includes(e.code)) { e.preventDefault(); if (!e.repeat) hooks.record(); return; }
    if (keys.pause.includes(e.code)) { if (!e.repeat) (hooks.playing() ? hooks.pause : hooks.resume)(); return; }
    if (keys.notebook.includes(e.code) && hooks.notebook) {
      if (!e.repeat && hooks.notebook()) e.preventDefault();
      return;
    }
    if (!hooks.playing()) return;
    // Tab would move focus and Space would scroll.
    e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    draw ||= e.code === "KeyQ"; target ||= e.code === "KeyT"; takedown ||= e.code === "KeyF"; use ||= keys.use.includes(e.code);
    if (keys.jump.includes(e.code)) jump = true;
    if (keys.switch.includes(e.code)) swap = true;
    if (keys.cinema.includes(e.code)) film = true;
    if (keys.walk.includes(e.code) && !hooks.inWater?.()) hurry = !hurry;
  });
  window.addEventListener("keyup", (e) => down.delete(e.code));
  window.addEventListener("blur", release);
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("mousedown", (e) => {
    if (!hooks.playing()) return;
    if (e.button === data.mouse.use) { e.preventDefault(); use = true; return; }
    if (e.button === 0) leftAt = performance.now();
    if (e.button === 2) guard = true;
    dragging = true; lock();
  });
  window.addEventListener("mouseup", (e) => {
    if (e.button === 0 && leftAt >= 0) { light = true; leftAt = -1; }
    if (e.button === 2) guard = false;
    dragging = false;
  });
  // Dragging looks around too, for when the browser refuses to capture the pointer.
  window.addEventListener("mousemove", (e) => { if (hooks.playing() && (locked || dragging)) { dx += e.movementX; dy += e.movementY; } });
  document.addEventListener("pointerlockchange", () => {
    const now = document.pointerLockElement === canvas;
    // Escape frees the pointer without telling the page about the key.
    if (locked && !now && hooks.playing()) hooks.pause();
    locked = now;
  });
  function lock() {
    if (!locked) (canvas.requestPointerLock?.() as Promise<void> | undefined)?.catch?.(() => {});
  }
  function unlock() { locked = false; if (document.pointerLockElement) document.exitPointerLock(); release(); }

  return {
    lock, unlock,
    read(c: Commands, dt: number) {
      const gamepads = navigator.getGamepads?.();
      let device: Gamepad | null = null;
      for (let i = 0; gamepads && i < gamepads.length && !device; i++) device = gamepads[i];
      const stick = pad(device, dt);
      const combo = !!device && data.pad.notebook.every(button => device.buttons[button]?.pressed);
      const openBook = combo && !bookChord;
      bookChord = combo;
      if (openBook && hooks.notebook?.()) return;
      if (hooks.bookOpen?.()) {
        if (stick.pause) hooks.notebook?.();
        return;
      }
      if (!hooks.playing()) {
        if (stick.pause || stick.jump) hooks.resume();
        c.moveX = c.moveY = 0; c.run = c.dive = c.ascend = false;
        return;
      }
      if (stick.pause) return hooks.pause();
      let x = Number(held(keys.right)) - Number(held(keys.left)) + stick.moveX;
      let y = Number(held(keys.forward)) - Number(held(keys.back)) + stick.moveY;
      const length = Math.hypot(x, y);
      if (length > 1) { x /= length; y /= length; }
      c.moveX = x; c.moveY = y;
      const fighting = hooks.fighting?.() ?? false;
      if (leftAt >= 0 && performance.now() - leftAt >= fightData.hold * 1000) { heavy = true; leftAt = -1; }
      c.run = held(keys.run) || (fighting ? !!device?.buttons[5]?.pressed : stick.run);
      // On keys he walks, as people do; Shift runs and the switch keeps him jogging. A stick says it by how far it is pushed.
      c.walk = !hurry && !fighting && !stick.moveX && !stick.moveY;
      c.dive = held(keys.dive) || !!device?.buttons[data.pad.dive[0]]?.pressed;
      c.ascend = held(keys.ascend) || !!device?.buttons[data.pad.ascend[0]]?.pressed;
      // Added, not set: a fast screen may read input several times between two steps.
      c.jump ||= !fighting && (jump || stick.jump) || fighting && c.run && (jump || stick.dodge);
      c.dodge ||= fighting && !c.run && (jump || stick.dodge);
      c.switch ||= swap || (!fighting && stick.switch) || (fighting && stick.draw && stick.guard);
      c.light ||= light || (fighting && stick.light); c.heavy ||= heavy || (fighting && stick.heavy);
      c.guard = guard || stick.guard; c.draw ||= draw || (stick.draw && !stick.guard); c.target ||= target || stick.target; c.cycleTarget ||= stick.cycleTarget;
      c.takedown ||= takedown || (fighting && stick.takedown); c.use ||= use || (!fighting && stick.use);
      light = heavy = draw = target = takedown = use = false; c.cinema ||= film || (stick.cinema && !combo);
      c.lookX += dx * data.mouse.yaw + stick.yaw; c.lookY += dy * data.mouse.pitch + stick.pitch;
      jump = swap = film = false; dx = dy = 0;
    },
  };
}
