type Context = "all" | "foot" | "drive";
type Entry = readonly [label: string, key: string, pad: string, context?: Context];
export const actions = {
  forward: ["Move forward", "KeyW", "PadUp", "foot"],
  backward: ["Move backward", "KeyS", "PadDown", "foot"],
  left: ["Move left", "KeyA", "PadLeft", "foot"],
  right: ["Move right", "KeyD", "PadRight", "foot"],
  accelerate: ["Accelerate", "KeyW", "Pad7", "drive"],
  brake: ["Brake / reverse", "KeyS", "Pad6", "drive"],
  steerLeft: ["Steer left", "KeyA", "PadLeft", "drive"],
  steerRight: ["Steer right", "KeyD", "PadRight", "drive"],
  run: ["Run", "ShiftLeft", "Pad0", "foot"],
  sneak: ["Sneak", "ControlLeft", "Pad10", "foot"],
  jump: ["Jump", "Space", "Pad2", "foot"],
  handbrake: ["Handbrake", "Space", "Pad4", "drive"],
  vehicle: ["Enter / leave vehicle", "KeyF", "Pad3"],
  interact: ["Interact", "KeyE", "Pad15", "foot"],
  horn: ["Horn", "KeyE", "Pad15", "drive"],
  kick: ["Kick", "KeyK", "", "foot"],
  attack: ["Punch / attack", "Mouse0", "Pad7", "foot"],
  aim: ["Aim / unarmed guard", "Mouse2", "Pad6", "foot"],
  reload: ["Reload / unarmed kick", "KeyR", "Pad1", "foot"],
  cover: ["Cover", "KeyQ", "Pad5", "foot"],
  wheel: ["Holster / draw · hold for wheel", "Tab", "Pad4", "foot"],
  weapon1: ["Hands / unarmed", "Digit1", ""],
  weapon2: ["Select slot 2", "Digit2", ""],
  weapon3: ["Select slot 3", "Digit3", ""],
  weapon4: ["Select slot 4", "Digit4", ""],
  weapon5: ["Select slot 5", "Digit5", ""],
  weapon6: ["Select slot 6", "Digit6", ""],
  weapon7: ["Select slot 7", "Digit7", ""],
  weapon8: ["Select slot 8", "Digit8", ""],
  nextWeapon: ["Next weapon", "WheelDown", ""],
  previousWeapon: ["Previous weapon", "WheelUp", ""],
  lookBack: ["Look behind", "KeyC", "Pad11"],
  camera: ["Change camera", "KeyV", "Pad8"],
  lamps: ["Headlamps", "KeyH", "Pad14", "drive"],
  roof: ["Roadster roof", "KeyG", "Pad1", "drive"],
  map: ["District map", "KeyM", "Pad13"],
  phone: ["Phone", "ArrowUp", "Pad12"],
  photo: ["Take screenshot", "KeyP", ""],
  time: ["Change time of day", "KeyT", ""],
  clean: ["Hide display", "F8", ""],
  framing: ["Free framing (Story)", "F7", ""],
  pause: ["Pause", "Escape", "Pad9"],
  rightCar: ["Right vehicle", "KeyR", "", "drive"],
  driveCinema: ["Driving cinematic", "KeyR", "Pad2", "drive"],
} as const satisfies Record<string, Entry>;
export type Action = keyof typeof actions;
export const actionNames = Object.keys(actions) as Action[];
export type Device = "key" | "pad";
type Bindings = Record<Action, {key: string; pad: string}>;
type Axis = {x: number; y: number; lookX: number; lookY: number; gas: number; brake: number};
const store = "kade.bindings.v1";
const codePattern = /^(?:Key[A-Z]|Digit[0-9]|Numpad\w+|F(?:[1-9]|1[0-2])|Arrow\w+|(?:Shift|Control|Alt)(?:Left|Right)|Space|Tab|Escape|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Backquote|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Mouse[0-4]|Wheel(?:Up|Down))$/;
const padPattern = /^Pad(?:1?[0-9]|Up|Down|Left|Right)$/;
const padLabels = ["A", "B", "X", "Y", "LB", "RB", "LT", "RT", "View", "Menu", "L3", "R3", "D-pad up", "D-pad down", "D-pad left", "D-pad right"];
export function inputLabel(code: string): string {
  if (!code) return "Unbound";
  if (code.startsWith("Pad")) return padLabels[Number(code.slice(3))] ?? ("Stick " + code.slice(3).toLowerCase());
  if (code.startsWith("Mouse")) return ["Left mouse", "Middle mouse", "Right mouse", "Mouse 4", "Mouse 5"][Number(code.slice(-1))] ?? code;
  return code.replace(/^(Key|Digit)/, "").replace(/^Arrow/, "Arrow ").replace(/(Left|Right)$/, " $1").replace(/^Wheel/, "Wheel ");
}
const contextOf = (action: Action): Context => (actions[action] as Entry)[3] ?? "all";
const scopeOf = (action: Action, device: Device) => action === "wheel" && device === "key" ? "all" : contextOf(action);
function overlapping(a: Action, b: Action, device: Device) {
  if (a === b || (a === "rightCar" && b === "driveCinema") || (b === "rightCar" && a === "driveCinema")) return false;
  const first = scopeOf(a,device), second = scopeOf(b,device);
  return first === "all" || second === "all" || first === second;
}
function defaults(): Bindings {
  return Object.fromEntries(actionNames.map(action => [action, {key:actions[action][1],pad:actions[action][2]}])) as Bindings;
}
export function createKeys(signal: AbortSignal, gameplay: () => boolean, context: () => Context) {
  let bindings = defaults();
  try {
    const stored = JSON.parse(localStorage.getItem(store) ?? "null");
    for (const action of actionNames) for (const device of ["key", "pad"] as const) {
      const code = stored?.[action]?.[device];
      if (typeof code === "string" && (!code || (device === "key" ? codePattern : padPattern).test(code))) bindings[action][device] = code;
    }
    // Existing custom inputs take precedence over actions introduced after that save.
    for (const action of ["driveCinema", "framing"] as const) for (const device of ["key", "pad"] as const) {
      const code = bindings[action][device];
      if (code && stored?.[action]?.[device] === undefined &&
          actionNames.some(other => bindings[other][device] === code && overlapping(action,other,device))) bindings[action][device] = "";
    }
  } catch { /* Storage is optional. */ }
  const down = new Set<string>(), edges = new Set<string>();
  const stick: Axis = {x:0,y:0,lookX:0,lookY:0,gas:0,brake:0};
  let padBits = 0, padIndex = -1, padBlocked = false, wheelCode = "", wheelUntil = 0;
  const allowed = (action: Action) => contextOf(action) === "all" || contextOf(action) === context();
  const held = (code: string) => {
    if (!code) return false;
    if (code.startsWith("Wheel")) return wheelCode === code && performance.now() < wheelUntil;
    if (code.startsWith("Pad") && Number.isFinite(Number(code.slice(3)))) return !!(padBits & (1 << Number(code.slice(3))));
    if (code === "PadLeft") return stick.x < -.35;
    if (code === "PadRight") return stick.x > .35;
    if (code === "PadUp") return stick.y > .35;
    if (code === "PadDown") return stick.y < -.35;
    return down.has(code);
  };
  function pressed(action: Action, device?: Device): boolean {
    if (!allowed(action)) return false;
    const binding = bindings[action];
    const key = device !== "pad" && edges.delete(binding.key);
    const pad = device !== "key" && edges.delete(binding.pad);
    const changed = key || pad;
    return changed;
  }
  function bind(action: Action): boolean {
    const binding = bindings[action];
    return allowed(action) && (held(binding.key) || held(binding.pad));
  }
  function clear(neutralPad = false): void {
    down.clear(); edges.clear(); wheelUntil = 0;
    if (neutralPad) {
      padBlocked = true;
      padBits = 0;
      stick.x = stick.y = stick.lookX = stick.lookY = stick.gas = stick.brake = 0;
    }
  }
  const save = () => { try { localStorage.setItem(store, JSON.stringify(bindings)); } catch { /* Keep session bindings. */ } };
  window.addEventListener("keydown", e => {
    if (!gameplay() || e.metaKey || e.isComposing) return;
    if (e.repeat && !down.has(e.code)) return;
    if (!down.has(e.code)) edges.add(e.code);
    down.add(e.code);
  }, {capture:true,signal});
  window.addEventListener("keyup", e => { down.delete(e.code); }, {capture:true,signal});
  window.addEventListener("mousedown", e => {
    if (!gameplay() || (!(e.target instanceof HTMLCanvasElement) && !document.pointerLockElement)) return;
    const code = "Mouse" + e.button;
    down.add(code); edges.add(code);
  }, {capture:true,signal});
  window.addEventListener("mouseup", e => { const code = "Mouse" + e.button; down.delete(code); }, {signal});
  window.addEventListener("wheel", e => {
    if (!gameplay() || !e.deltaY) return;
    wheelCode = e.deltaY > 0 ? "WheelDown" : "WheelUp";
    wheelUntil = performance.now() + 60;
    edges.delete("WheelDown"); edges.delete("WheelUp"); edges.add(wheelCode);
  }, {signal,passive:true});
  window.addEventListener("blur", () => clear(), {signal});

  function pollPad(pad: Gamepad | null): void {
    if (padBlocked) {
      if (pad?.buttons.some(button => button.pressed || button.value > .16) || pad?.axes.some(axis => Math.abs(axis) > .16)) return;
      padBlocked = false;
    }
    if (pad?.index !== padIndex) { padBits = 0; padIndex = pad?.index ?? -1; }
    let bits = 0;
    for (let i=0; pad && i<pad.buttons.length; i++) {
      if (pad.buttons[i].pressed) {
        bits |= 1 << i;
        if (!(padBits & (1 << i))) edges.add("Pad" + i);
      } else if (padBits & (1 << i)) edges.delete("Pad" + i);
    }
    padBits = bits;
    const x = dead(pad?.axes[0]), y = -dead(pad?.axes[1]);
    if(x<=.35)edges.delete("PadRight");
    if(x>=-.35)edges.delete("PadLeft");
    if(y<=.35)edges.delete("PadUp");
    if(y>=-.35)edges.delete("PadDown");
    if (x > .35 && stick.x <= .35) edges.add("PadRight");
    if (x < -.35 && stick.x >= -.35) edges.add("PadLeft");
    if (y > .35 && stick.y <= .35) edges.add("PadUp");
    if (y < -.35 && stick.y >= -.35) edges.add("PadDown");
    stick.x = x; stick.y = y;
    stick.lookX = dead(pad?.axes[2]); stick.lookY = dead(pad?.axes[3]);
    stick.gas = pad?.buttons[7]?.value ?? 0; stick.brake = pad?.buttons[6]?.value ?? 0;
  }
  const axes: Axis = {...stick};
  function pair(positive: Action, negative: Action, analog: number, positiveCode: string, negativeCode: string): number {
        const value = Number(held(bindings[positive].key) || (bindings[positive].pad !== positiveCode && held(bindings[positive].pad)))
          - Number(held(bindings[negative].key) || (bindings[negative].pad !== negativeCode && held(bindings[negative].pad)));
        return value || ((analog > 0 && bindings[positive].pad === positiveCode) || (analog < 0 && bindings[negative].pad === negativeCode) ? analog : 0);
  }

  return {
    bind, pressed, clear, pollPad,
    axis(mode = context()): Readonly<Axis> {
      const driving = mode === "drive";
      axes.x = pair(driving ? "steerRight" : "right", driving ? "steerLeft" : "left", stick.x, "PadRight", "PadLeft");
      axes.gas = bindings.accelerate.pad === "Pad7" ? Math.max(Number(held(bindings.accelerate.key)), stick.gas) : Number(bind("accelerate"));
      axes.brake = bindings.brake.pad === "Pad6" ? Math.max(Number(held(bindings.brake.key)), stick.brake) : Number(bind("brake"));
      axes.y = driving ? axes.gas - axes.brake : pair("forward", "backward", stick.y, "PadUp", "PadDown");
      axes.lookX = stick.lookX; axes.lookY = stick.lookY;
      return axes;
    },
    matches(action: Action, code: string) { return !!code && (bindings[action].key === code || bindings[action].pad === code); },
    label(action: Action, device: Device = "key") { return inputLabel(bindings[action][device]); },
    conflicts(action: Action, device: Device, code: string) {
      return code ? actionNames.filter(other => bindings[other][device] === code && overlapping(action,other,device)) : [];
    },
    assign(action: Action, device: Device, code: string) {
      if (code && !(device === "key" ? codePattern : padPattern).test(code)) return false;
      bindings[action][device] = code;
      clear(); save();
      return true;
    },
    reset() { bindings = defaults(); clear(); save(); },
  };
}
const dead = (value = 0) => Math.abs(value) > .16 ? value : 0;
export type Keys = ReturnType<typeof createKeys>;
