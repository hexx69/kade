import { BUTTON, IN } from "../shared/contract.ts";

const presses: Readonly<Record<string, number>> = {
  shove: IN.PRESSED_SHOVE, shoot: IN.PRESSED_SHOOT, switch: IN.PRESSED_SWITCH,
  ragdoll: IN.PRESSED_RAGDOLL, jump: IN.PRESSED_JUMP, fly: IN.PRESSED_FLY,
};
const actions: Readonly<Record<string, string>> = {
  KeyF: "shove", KeyR: "ragdoll", Space: "jump", KeyQ: "switch", Tab: "switch", KeyV: "fly",
};
const movement = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ShiftLeft", "ShiftRight", "KeyC"]);
const padButtons = [0, 1, 2, 3, 5, 8, 9] as const;
const padActions = ["jump", "shove", "ragdoll", "switch", "shoot", "fly", "pause"] as const;
const coarse = matchMedia("(pointer: coarse)");
export const touchPreferred = (): boolean => coarse.matches;

export function connectInput(words: Int32Array, canvas: HTMLCanvasElement, active: () => boolean,
  shortcut: (code: string) => boolean, lockChanged: () => void) {
  const keys = new Set<string>();
  const padHeld = new Uint8Array(padButtons.length);
  let mouseAim = false, touchAim = false, touchJump = false, touchX = 0, touchY = 0;
  let moveId = -1, lookId = -1, originX = 0, originY = 0, lastX = 0, lastY = 0;
  let scripted = false, scriptedX = 0, scriptedY = 0, resolveMove: (() => void) | undefined, moveTimer = 0;

  function press(name: string): void {
    const action = name.toLowerCase();
    if (shortcut(action)) return;
    const word = Object.hasOwn(presses, action) ? presses[action] : undefined;
    if (word !== undefined) Atomics.add(words, word, 1);

  }

  function look(dx: number, dy: number): void {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    Atomics.add(words, IN.LOOK_X, Math.round(-dx * 2000));
    Atomics.add(words, IN.LOOK_Y, Math.round(-dy * 2000));
  }

  function stopMove(): void {
    window.clearTimeout(moveTimer);
    scripted = false;
    resolveMove?.();
    resolveMove = undefined;
  }

  function clear(): void {
    keys.clear();
    stopMove();
    mouseAim = touchAim = touchJump = false;
    touchX = touchY = 0;
    moveId = lookId = -1;
    Atomics.store(words, IN.BUTTONS, 0);
    Atomics.store(words, IN.MOVE_X, 0);
    Atomics.store(words, IN.MOVE_Y, 0);
  }

  function capture(): void {
    if (coarse.matches || document.pointerLockElement === canvas || !active()) return;
    canvas.focus({ preventScroll: true });
    void Promise.resolve(canvas.requestPointerLock()).catch(lockChanged);
  }

  function deadzone(value: number): number {
    return Math.sign(value) * Math.max(0, Math.abs(value) - .16) / .84;
  }

  function tick(): boolean {
    const pads = navigator.getGamepads?.();
    let pad: Gamepad | null = null;
    if (pads) for (let i = 0; i < pads.length && !pad; i++) pad = pads[i];
    for (let i = 0; i < padButtons.length; i++) {
      const down = pad?.buttons[padButtons[i]]?.pressed ?? false;
      if (down && !padHeld[i] && (active() || padActions[i] === "pause")) press(padActions[i]);
      padHeld[i] = Number(down);
    }
    if (!active()) return false;
    const padX = deadzone(pad?.axes[0] ?? 0), padY = -deadzone(pad?.axes[1] ?? 0);
    const x = scripted ? scriptedX : Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + padX + touchX;
    const y = scripted ? scriptedY : Number(keys.has("KeyW")) - Number(keys.has("KeyS")) + padY + touchY;
    const normalization = 1000 / Math.max(1, Math.hypot(x, y));
    Atomics.store(words, IN.MOVE_X, Math.round(x * normalization));
    Atomics.store(words, IN.MOVE_Y, Math.round(y * normalization));
    if (pad) look(deadzone(pad.axes[2] ?? 0) * 22, deadzone(pad.axes[3] ?? 0) * 22);
    const aim = mouseAim || touchAim || !!pad?.buttons[6]?.pressed;
    let buttons = aim ? BUTTON.AIM : 0;
    if (keys.has("ShiftLeft") || keys.has("ShiftRight") || pad?.buttons[10]?.pressed) buttons |= BUTTON.SPRINT;
    if (keys.has("KeyC") || pad?.buttons[11]?.pressed) buttons |= BUTTON.CROUCH;
    if (keys.has("Space") || pad?.buttons[0]?.pressed || touchJump) buttons |= BUTTON.JUMP;
    Atomics.store(words, IN.BUTTONS, buttons);
    return aim;
  }

  document.addEventListener("keydown", (e) => {
    if (e.repeat) return;
    const editable = e.target instanceof HTMLElement && e.target.matches("input, textarea, select, [contenteditable]");
    if ((!editable || e.code === "Escape") && shortcut(e.code)) {
      e.preventDefault();
      return;
    }
    if (!active() || editable || (e.code === "Tab" && e.target instanceof HTMLButtonElement)) return;
    const action = actions[e.code];
    if (action) press(action);
    if (action || movement.has(e.code)) {
      keys.add(e.code);
      e.preventDefault();
    }
  });
  document.addEventListener("keyup", (e) => keys.delete(e.code));
  document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement !== canvas) clear();
    lockChanged();
  });
  document.addEventListener("pointerlockerror", lockChanged);
  window.addEventListener("blur", clear);
  document.addEventListener("mousemove", (e) => {
    if (active() && document.pointerLockElement === canvas) look(e.movementX, e.movementY);
  });
  canvas.addEventListener("pointerdown", (e) => {
    if (!active() || e.pointerType === "touch") return;
    if (document.pointerLockElement !== canvas) {
      capture();
      return;
    }
    if (e.button === 0) press("shoot");
    if (e.button === 2) mouseAim = true;
  });
  window.addEventListener("pointerup", (e) => { if (e.button === 2) mouseAim = false; });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  const touchMove = document.querySelector<HTMLElement>("#touch-move")!;
  const touchLook = document.querySelector<HTMLElement>("#touch-look")!;
  touchMove.addEventListener("pointerdown", (e) => {
    if (!active() || moveId !== -1) return;
    moveId = e.pointerId;
    originX = e.clientX;
    originY = e.clientY;
    touchMove.setPointerCapture(moveId);
  });
  touchMove.addEventListener("pointermove", (e) => {
    if (e.pointerId !== moveId) return;
    touchX = (e.clientX - originX) / 40;
    touchY = (originY - e.clientY) / 40;
  });
  touchMove.addEventListener("lostpointercapture", (e) => {
    if (e.pointerId !== moveId) return;
    moveId = -1;
    touchX = touchY = 0;
  });
  touchLook.addEventListener("pointerdown", (e) => {
    if (!active() || lookId !== -1) return;
    lookId = e.pointerId;
    lastX = e.clientX;
    lastY = e.clientY;
    touchLook.setPointerCapture(lookId);
  });
  touchLook.addEventListener("pointermove", (e) => {
    if (e.pointerId !== lookId) return;
    look(e.clientX - lastX, e.clientY - lastY);
    lastX = e.clientX;
    lastY = e.clientY;
  });
  touchLook.addEventListener("lostpointercapture", (e) => { if (e.pointerId === lookId) lookId = -1; });
  for (const button of document.querySelectorAll<HTMLButtonElement>(".touch-actions button")) {
    const action = button.dataset.action!;
    button.addEventListener("pointerdown", (e) => {
      if (!active()) return;
      button.setPointerCapture(e.pointerId);
      if (action === "aim") touchAim = !touchAim;
      else {
        if (action === "jump") touchJump = true;
        press(action);
      }
    });
    button.addEventListener("lostpointercapture", () => { if (action === "jump") touchJump = false; });
  }

  return {
    tick, clear, capture, press, look,
    move(x: number, y: number, ms: number): Promise<void> {
      stopMove();
      scripted = true;
      const scale = Math.max(Math.abs(x), Math.abs(y)) > 1 ? 1000 : 1;
      scriptedX = Number.isFinite(x) ? x / scale : 0;
      scriptedY = Number.isFinite(y) ? y / scale : 0;
      return new Promise((resolve) => {
        resolveMove = resolve;
        moveTimer = window.setTimeout(stopMove, ms);
      });
    },
  };
}
