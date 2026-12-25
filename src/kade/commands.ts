// What the game is allowed to know about the player's hands. Devices write here; the simulation only reads this,
// so a test, a recording or a second player can drive the game the same way a keyboard does.
export type Commands = {
  moveX: number; moveY: number; // right and forward, camera relative, length at most 1
  lookX: number; lookY: number; // radians asked for since the last step
  dive?: boolean; ascend?: boolean; // held, while swimming
  run: boolean; // sprint, held
  walk: boolean; // walk instead of jog, a switch
  light: boolean; heavy: boolean; guard: boolean; dodge: boolean; draw: boolean; target: boolean; cycleTarget: boolean; takedown: boolean; use: boolean;
  jump: boolean; switch: boolean; cinema: boolean; // presses: held until one simulation step has seen them
};
export const commands = (): Commands => ({ moveX: 0, moveY: 0, lookX: 0, lookY: 0, dive: false, ascend: false, run: false, walk: false, light: false, heavy: false, guard: false, dodge: false, draw: false, target: false, cycleTarget: false, takedown: false, use: false, jump: false, switch: false, cinema: false });
/** Called after a step, so a press or a mouse movement is used exactly once however many steps a frame holds. */
export function consume(c: Commands) { c.lookX = c.lookY = 0; c.jump = c.switch = c.cinema = c.light = c.heavy = c.dodge = c.draw = c.target = c.cycleTarget = c.takedown = c.use = false; }
