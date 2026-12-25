// Controller reading, kept apart from the page so it can be tested without one.
import data from "./data/input.json" with { type: "json" };

export type PadLike = { axes: readonly number[]; buttons: readonly { pressed: boolean }[] };
const hit = (mask: number, list: number[]) => { for (let i = 0; i < list.length; i++) if (mask & (1 << list[i])) return true; return false; };
const dead = (value = 0) => Math.abs(value) > data.stick.dead ? value : 0;
export function createPad() {
  let before = 0, flicked = false;
  const out = { moveX: 0, moveY: 0, yaw: 0, pitch: 0, run: false, jump: false, switch: false, cinema: false, pause: false, light: false, heavy: false, guard: false, dodge: false, draw: false, target: false, cycleTarget: false, takedown: false, use: false, any: false };
  return function read(pad: PadLike | null, dt: number) {
    let bits = 0;
    for (let i = 0; pad && i < pad.buttons.length; i++) if (pad.buttons[i].pressed) bits |= 1 << i;
    const fresh = bits & ~before;
    before = bits;
    out.moveX = dead(pad?.axes[0]); out.moveY = -dead(pad?.axes[1]);
    // The d-pad walks too.
    if (bits & (1 << 12)) out.moveY = 1; if (bits & (1 << 13)) out.moveY = -1;
    if (bits & (1 << 14)) out.moveX = -1; if (bits & (1 << 15)) out.moveX = 1;
    out.yaw = dead(pad?.axes[2]) * data.stick.yaw * dt; out.pitch = dead(pad?.axes[3]) * data.stick.pitch * dt;
    out.run = hit(bits, data.pad.run); out.jump = hit(fresh, data.pad.jump); out.switch = hit(fresh, data.pad.switch); out.cinema = hit(fresh, data.pad.cinema); out.pause = hit(fresh, data.pad.pause);
    out.light = !!(fresh & 4); out.heavy = !!(fresh & 8);
    out.guard = !!(bits & 16); out.dodge = !!(fresh & 2);
    out.draw = !!(fresh & 1024); out.target = !!(fresh & 2048);
    const flick = Math.abs(pad?.axes[2] ?? 0) > .75;
    out.cycleTarget = flick && !flicked; flicked = flick;
    out.takedown = out.heavy; out.use = !!(fresh & 1);
    out.any = fresh !== 0;
    return out;
  };
}
