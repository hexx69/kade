// Keyboard, mouse and pad become commands, once per drawn frame. Nothing else in the game reads a device.
import data from "./data/input.json" with { type: "json" };
import type { Commands } from "./commands.ts";
import { createPad } from "./pad.ts";

export type Hooks = { playing(): boolean; pause(): void; resume(): void; stats(): void; record(): void };
export function createInput(canvas: HTMLCanvasElement, hooks: Hooks) {
  const down = new Set<string>(), pad = createPad(), keys = data.keys;
  let jump = false, swap = false, film = false, slow = false, dx = 0, dy = 0, locked = false, dragging = false;
  const held = (list: string[]) => { for (let i = 0; i < list.length; i++) if (down.has(list[i])) return true; return false; };
  const release = () => { down.clear(); jump = swap = film = false; dx = dy = 0; dragging = false; };

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (keys.stats.includes(e.code)) { e.preventDefault(); if (!e.repeat) hooks.stats(); return; }
    if (keys.record.includes(e.code)) { e.preventDefault(); if (!e.repeat) hooks.record(); return; }
    if (keys.pause.includes(e.code)) { if (!e.repeat) (hooks.playing() ? hooks.pause : hooks.resume)(); return; }
    if (!hooks.playing()) return;
    // Tab would move focus and Space would scroll.
    e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    if (keys.jump.includes(e.code)) jump = true;
    if (keys.switch.includes(e.code)) swap = true;
    if (keys.cinema.includes(e.code)) film = true;
    if (keys.walk.includes(e.code)) slow = !slow;
  });
  window.addEventListener("keyup", (e) => down.delete(e.code));
  window.addEventListener("blur", release);
  canvas.addEventListener("mousedown", () => {
    if (!hooks.playing()) return;
    dragging = true; lock();
  });
  window.addEventListener("mouseup", () => { dragging = false; });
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
      if (!hooks.playing()) {
        if (stick.pause || stick.jump) hooks.resume();
        c.moveX = c.moveY = 0; c.run = false;
        return;
      }
      if (stick.pause) return hooks.pause();
      let x = Number(held(keys.right)) - Number(held(keys.left)) + stick.moveX;
      let y = Number(held(keys.forward)) - Number(held(keys.back)) + stick.moveY;
      const length = Math.hypot(x, y);
      if (length > 1) { x /= length; y /= length; }
      c.moveX = x; c.moveY = y;
      c.run = held(keys.run) || stick.run;
      c.walk = slow;
      // Added, not set: a fast screen may read input several times between two steps.
      c.jump ||= jump || stick.jump; c.switch ||= swap || stick.switch; c.cinema ||= film || stick.cinema;
      c.lookX += dx * data.mouse.yaw + stick.yaw; c.lookY += dy * data.mouse.pitch + stick.pitch;
      jump = swap = film = false; dx = dy = 0;
    },
  };
}
