import { HERO_OUTFITS, heroOutfit, type HeroOutfit } from "./looks.ts";
import { Ponytail } from "./ponytail.ts";
import {
  Group, Quaternion, Vector3, Mesh, MeshStandardMaterial, TorusGeometry,
} from "three/webgpu";
import type { Object3D, Scene, SkinnedMesh, MeshPhysicalNodeMaterial } from "three/webgpu";
import type { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HeroSurface } from "./hero-surface.ts";

export type HeroAction = "jump" | "landSoft" | "landHard" | "stepUp" | "stepDown" |
  "enterCar" | "exitCar" | "stumble" | null;

export type HeroActionName =
  "punch_left" | "punch_right" | "punch_heavy" | "kick" | "block" | "hit_front" |
  "hit_back" | "restrained" | "surrender" | "knocked_down" | "get_up" | "fight_idle" | "vault_low" | "climb_high" |
  "fall" | "land_hard" | "roll" | "car_open_door" | "car_get_in" | "car_close_door" |
  "car_drive" | "car_get_out" | "pull_driver_out" | "being_pulled_out" | "swim_idle" |
  "swim_forward" | "swim_fast" | "climb_out_of_water";

export interface HeroActionState {
  name: HeroActionName;
  elapsed: number;
  target?: { x: number; y: number; z: number };
  landing?: number;
  steering?: number;
  wheelTilt?: number;
  wheelRadius?: number;
  seatHeight?: number;
  crownLimit?: number;
  pedals?: readonly [Vector3, Vector3];
}

// Pose angles in radians relative to the sampled neutral stance.
interface ActionPose {
  lift?: number;
  pitch?: number;
  yaw?: number;
  lean?: number;
  left?: number;
  right?: number;
  leftElbow?: number;
  rightElbow?: number;
  leftKnee?: number;
  rightKnee?: number;
  leftHip?: number;
  rightHip?: number;
}

interface ActionClip {
  duration: number;
  contact: number;
  loop?: true;
  hands?: "left" | "both" | "steer";
  offGround?: true;
  keys: readonly (readonly [time: number, pose: ActionPose])[];
}

const neutral: ActionPose = {};
const guard: ActionPose = { lift: -.035, pitch: .08, left: -.64, right: -.58, leftElbow: -1.3, rightElbow: -1.45, leftKnee: .19, rightKnee: .15, leftHip: -.11, rightHip: -.1 };
const seated: ActionPose = { lift: -.42, pitch: -.08, left: -.65, right: -.65, leftElbow: -.7, rightElbow: -.7, leftHip: -1.28, rightHip: -1.28, leftKnee: 1.55, rightKnee: 1.55 };
const lying: ActionPose = { lift: -.79, pitch: -1.57, left: -.15, right: .12, leftKnee: .12, rightHip: -.14 };
const swimming: ActionPose = { lift: -.56, pitch: 1.34, left: -.7, right: -.7, leftElbow: -.6, rightElbow: -.6, leftHip: -.16, rightHip: -.16 };
const swimmerLeft: ActionPose = { ...swimming, yaw: -.14, lean: .22, left: -2.05, right: .4, leftElbow: -.28, rightElbow: -.82, leftKnee: .25, rightKnee: .08 };
const swimmerRight: ActionPose = { ...swimming, yaw: .14, lean: -.22, left: .4, right: -2.05, leftElbow: -.82, rightElbow: -.28, leftKnee: .08, rightKnee: .25 };
const crouch: ActionPose = { lift: -.27, pitch: .35, leftHip: -.54, rightHip: -.55, leftKnee: .98, rightKnee: 1.02, left: -.19, right: -.21 };
const reach: ActionPose = { pitch: .29, left: -1.18, right: -1.16, leftElbow: -.4, rightElbow: -.42, leftHip: -.35, rightHip: -.18 };
const grab: ActionPose = { lift: .02, pitch: .19, left: -2.22, right: -2.18, leftElbow: -.38, rightElbow: -.41, leftHip: -.39, rightHip: -.24, leftKnee: .51, rightKnee: .61 };
const folded: ActionPose = { ...crouch, lift: -.52, pitch: 1.08, left: -.82, right: -.8, leftElbow: -1.05, rightElbow: -1.02 };
const leftWind: ActionPose = { ...guard, yaw: -.27, lean: -.08, left: .09 };
const rightWind: ActionPose = { ...guard, yaw: .36, lean: .13, right: .26 };
const leftStrike: ActionPose = { ...guard, yaw: .34, pitch: .17, left: -1.36, leftElbow: -.1, right: -.7 };
const rightStrike: ActionPose = { ...guard, yaw: -.42, pitch: .23, right: -1.41, rightElbow: -.09, left: -.62 };
const flinch: ActionPose = { lift: -.17, pitch: -.33, lean: -.095, left: -.83, right: -.55, leftElbow: -1.11, rightElbow: -.92, leftKnee: .39, rightKnee: .49 };
const open: ActionPose = { lift: -.05, pitch: .18, yaw: -.41, lean: -.11, left: -1.02, leftElbow: -.56, right: .12, rightElbow: -.31 };
const entries = {
  punch_left: { duration: .57, contact: .23, keys: [[0, guard], [.11, leftWind], [.23, leftStrike], [.3, leftStrike], [.57, guard]] },
  punch_right: { duration: .62, contact: .27, keys: [[0, guard], [.14, rightWind], [.27, rightStrike], [.34, rightStrike], [.62, guard]] },
  punch_heavy: { duration: .98, contact: .43, keys: [[0, guard], [.27, { ...rightWind, lift: -.16, yaw: .58 }], [.43, { ...rightStrike, pitch: .37, yaw: -.57 }], [.58, { ...rightStrike, right: -.9 }], [.98, guard]] },
  kick: { duration: .95, contact: .43, keys: [[0, guard], [.25, { ...guard, leftHip: -1.1, leftKnee: 1.35 }], [.43, { ...guard, pitch: -.34, lean: -.16, leftHip: -1.32, leftKnee: .16 }], [.63, { ...guard, leftHip: -.85, leftKnee: 1 }], [.95, guard]] },
  block: { duration: 1.28, contact: .16, loop: true, keys: [[0, { ...guard, left: -.88, right: -.91 }], [.16, { ...guard, left: -1.1, right: -1.08, leftElbow: -1.13 }], [.64, { ...guard, left: -.91, right: -.95, lift: -.06 }], [1.28, { ...guard, left: -.88, right: -.91 }]] },
  hit_front: { duration: .74, contact: .09, keys: [[0, guard], [.09, flinch], [.28, { ...flinch, pitch: -.42, left: .29, right: .21 }], [.74, guard]] },
  hit_back: { duration: .81, contact: .09, keys: [[0, guard], [.09, { ...flinch, pitch: .47 }], [.34, { ...crouch, pitch: .64, left: -.89, right: -.55 }], [.81, neutral]] },
  surrender: { duration: 1.2, contact: .88, keys: [
    [0, neutral], [.35, { left: -.62, right: -.48, leftElbow: -.84, rightElbow: -.78 }],
    [.88, { left: -1.67, right: -1.51, leftElbow: -1.32, rightElbow: -1.43, pitch: .05 }],
    [1.2, { left: -1.57, right: -1.48, leftElbow: -1.35, rightElbow: -1.42, pitch: .08 }],
  ] },
  restrained: { duration: 1.6, contact: .8, offGround:true, keys: [
    [0, guard], [.24,{...flinch, lift:-.22, pitch:-.49}], [.72,{...lying,leftHip:.12,rightHip:.04}], [1.6,{...lying,leftHip:.14,rightHip:.1}],
  ] },
  knocked_down: { duration: 1.18, contact: .72, offGround: true, keys: [[0, guard], [.19, flinch], [.42, { ...flinch, lift: -.33, pitch: -.84 }], [.72, lying], [1.18, lying]] },
  get_up: { duration: 1.64, contact: .43, offGround: true, keys: [[0, lying], [.43, { ...folded, pitch: -.61, left: .39, right: -.4 }], [.85, folded], [1.17, crouch], [1.64, neutral]] },
  fight_idle: { duration: 1.8, contact: 0, loop: true, keys: [[0, guard], [.74, { ...guard, lift: -.054, lean: .058, yaw: .08 }], [1.31, { ...guard, lean: -.044, yaw: -.06 }], [1.8, guard]] },
  vault_low: { duration: 1.08, contact: .33, hands: "both", offGround: true, keys: [[0, neutral], [.18, crouch], [.33, reach], [.56, { ...reach, lift: .21, pitch: .72, leftHip: -.91, rightHip: -.73, leftKnee: 1.17, rightKnee: 1.23 }], [.86, crouch], [1.08, neutral]] },
  climb_high: { duration: 2.48, contact: .49, hands: "both", offGround: true, keys: [[0, neutral], [.23, crouch], [.49, grab], [1.01, { ...grab, leftElbow: -1.28, rightElbow: -1.26, leftHip: -.92, rightKnee: 1.02 }], [1.51, { ...folded, lift: -.18, pitch: .84 }], [1.96, { ...reach, left: -.54, right: -.66, leftKnee: .32, rightKnee: .61 }], [2.24, crouch], [2.48, neutral]] },
  fall: { duration: 1.15, contact: 0, loop: true, offGround: true, keys: [[0, { ...reach, pitch: .18 }], [.55, { ...reach, pitch: .27, leftHip: -.49, rightHip: -.29, rightKnee: .43 }], [1.15, { ...reach, pitch: .18 }]] },
  land_hard: { duration: .73, contact: .12, keys: [[0, reach], [.12, crouch], [.23, { ...folded, lift: -.39, pitch: .52 }], [.73, neutral]] },
  roll: { duration: .92, contact: .28, offGround: true, keys: [[0, crouch], [.28, folded], [.49, { ...folded, pitch: 3.18, lift: -.1 }], [.74, { ...crouch, pitch: 5.97 }], [.92, { pitch: 6.283185 }]] },
  car_open_door: { duration: .97, contact: .36, hands: "left", keys: [[0, neutral], [.36, open], [.7, { ...open, left: -.6, yaw: -.62 }], [.97, open]] },
  car_get_in: { duration: 1.42, contact: .79, hands: "left", offGround: true, keys: [[0, open], [.35, { ...open, ...crouch, yaw: -.56 }], [.79, { ...seated, yaw: -.45, leftHip: -.72, leftKnee: 1.14 }], [1.42, seated]] },
  car_close_door: { duration: .86, contact: .63, hands: "left", offGround: true, keys: [[0, seated], [.32, { ...seated, yaw: -.26, left: -.95, leftElbow: -.24 }], [.63, { ...seated, yaw: -.13, leftElbow: -1.21 }], [.86, seated]] },
  car_drive: { duration: 2, contact: 0, loop: true, hands: "steer", offGround: true, keys: [[0, seated], [1, { ...seated, pitch: -.065 }], [2, seated]] },
  car_get_out: { duration: 1.39, contact: .81, hands: "left", offGround: true, keys: [[0, seated], [.39, { ...seated, yaw: -.63, leftHip: -.52 }], [.81, { ...crouch, yaw: -.45 }], [1.39, neutral]] },
  pull_driver_out: { duration: 1.33, contact: .42, hands: "both", keys: [[0, neutral], [.42, { ...reach, pitch: .56 }], [.78, { ...guard, pitch: -.34, left: -.91, right: -.92 }], [1.33, guard]] },
  being_pulled_out: { duration: 1.32, contact: .43, offGround: true, keys: [[0, seated], [.43, { ...seated, yaw: -.32, pitch: .52 }], [.87, { ...flinch, lift: -.38, lean: .43 }], [1.32, { ...lying, lean: .25 }]] },
  swim_idle: { duration: 1.76, contact: 0, loop: true, offGround: true, keys: [[0, { ...swimming, pitch: .22 }], [.88, { ...swimming, pitch: .26, lift: -.59, leftElbow: -.95, rightElbow: -.92 }], [1.76, { ...swimming, pitch: .22 }]] },
  swim_forward: { duration: 1.5, contact: .22, loop: true, offGround: true, keys: [[0, swimming], [.22, swimmerLeft], [.76, swimming], [.99, swimmerRight], [1.5, swimming]] },
  swim_fast: { duration: 1, contact: .16, loop: true, offGround: true, keys: [[0, swimming], [.16, swimmerLeft], [.5, swimming], [.66, swimmerRight], [1, swimming]] },
  climb_out_of_water: { duration: 1.91, contact: .34, hands: "both", offGround: true, keys: [[0, { ...swimming, pitch: .48 }], [.34, grab], [.82, { ...reach, lift: -.41, pitch: .64, leftElbow: -1.17, rightElbow: -1.12 }], [1.25, folded], [1.56, crouch], [1.91, neutral]] },
} satisfies Record<HeroActionName, ActionClip>;

export const HERO_ACTIONS: Readonly<Record<HeroActionName, ActionClip>> = entries;

export interface HeroFrame {
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  grounded: boolean;
  wantYaw: number;
  armed?: boolean;
  weaponGrip?: boolean;
  aimPitch?: number;
  aimSupport?: number;
  injury?: number;
  studio?: boolean;
  followPosition?: boolean;
  footfall?: (foot: number, x: number, y: number, z: number, speed: number) => void;
  look: { x: number; y: number; z: number } | null;
  action: HeroAction | HeroActionState;
}

interface HeroOptions {
  vera?: boolean;
  gl: GLTFLoader;
  base: string;
  scene: Scene;
  melt?: unknown;
  ground?: (x: number, z: number, aroundY: number) => number;
}

interface Take {
  seconds: number;
  speed: number;
  contacts: [number, number];
  frames: number;
  pose: number[];
}

interface Library {
  joints: string[];
  takes: Record<string, Take>;
  capture?: Partial<Record<HeroActionName, Capture>>;
}

interface Capture {
  pose: number[];
  frames: number;
  mask: number;
}

const TAU = Math.PI * 2;
export const HERO_SPEEDS = [1.52, 2.15, 3.2, 4.8, 6.8] as const;
const names = ["walk", "fastWalk", "jog", "run", "sprint"];
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const unit = (x: number) => x - Math.floor(x);
const angle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
const smooth = (x: number) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export class Stride {
  phase = 0;
  low = 0;
  high = 0;
  blend = 0;
  motion = 0;

  update(speed: number, dt: number, metresPerCycle: number, turn: number) {
    this.motion = mix(this.motion, smooth(speed / 1.35), 1 - Math.exp(-dt * 11));
    this.phase = unit(this.phase + speed * dt / metresPerCycle + Math.abs(turn) * .48);
  }

  select(speed: number) {
    this.high = 0;
    while (this.high < HERO_SPEEDS.length - 1 && speed > HERO_SPEEDS[this.high]) this.high++;
    this.low = Math.max(0, this.high - 1);
    this.blend = this.high === this.low ? 0 :
      clamp((speed - HERO_SPEEDS[this.low]) / (HERO_SPEEDS[this.high] - HERO_SPEEDS[this.low]), 0, 1);
  }
}

class Foot {
  anchor = new Vector3();
  anchorQ = new Quaternion();
  last = new Vector3();
  position = new Vector3();
  active = false;
  hasAnchor = false;
  release = 0;
  settling = 0;
  settleY = 0;
  duty = .5;
  offset: number;
  hip: Object3D;
  knee: Object3D;
  ankle: Object3D;
  upper: number;
  lower: number;

  constructor(root: Object3D, side: string, arm = false) {
    this.hip = joint(root, side + (arm ? "_UpperArm" : "_Thigh"));
    this.knee = joint(root, side + (arm ? "_Forearm" : "_Calf"));
    this.ankle = joint(root, side + (arm ? "_Hand" : "_Foot"));
    this.upper = this.hip.getWorldPosition(new Vector3()).distanceTo(this.knee.getWorldPosition(new Vector3()));
    this.lower = this.knee.getWorldPosition(new Vector3()).distanceTo(this.ankle.getWorldPosition(new Vector3()));
    this.offset = this.ankle.getWorldPosition(new Vector3()).y;
  }
}

function joint(root: Object3D, name: string) {
  const bone = root.getObjectByName("Bip01_" + name);
  if (!bone) throw new Error("Hero rig is missing " + name);
  return bone;
}

const actionTimes: Record<NonNullable<HeroAction>, number> = {
  jump: .21, landSoft: .28, landHard: .48, stepUp: .28, stepDown: .27,
  enterCar: 1.2, exitCar: 1.15, stumble: .54,
};

export class Hero {
  readonly root = new Group();
  readonly stride = new Stride();
  readonly feet: Foot[];
  readonly near: Object3D;
  readonly mid: Object3D;
  private surface: HeroSurface;
  private rig: Object3D;
  private spine: Object3D;
  private neck: Object3D;
  private head: Object3D;
  private lids: Object3D[];
  private lidRest: Vector3[];
  private eyes: Object3D[];
  private hips: Object3D;
  private arms: Foot[];
  private gripKnuckle?: Object3D;
  rightHand(out: Vector3, firearm = false) {
    this.arms[1].ankle.getWorldPosition(out);
    if (firearm && this.gripKnuckle) out.lerp(this.gripKnuckle.getWorldPosition(this.handTarget), .6);
    return out;
  }
  private poseKeys: readonly (keyof ActionPose)[] = [
    "lift", "pitch", "yaw", "lean", "left", "right", "leftElbow", "rightElbow", "leftHip", "rightHip", "leftKnee", "rightKnee",
  ];
  private actionPose: ActionPose = {};
  private handTarget = new Vector3();
  private eyeRest: Quaternion[];
  private cuffs: Mesh[] = [];
  private bones: Object3D[];
  private fingers: { joint: Object3D, rest: Quaternion, closed: Quaternion, right: boolean }[] = [];
  private library: Library;
  private ground?: HeroOptions["ground"];
  private q0 = new Quaternion();
  private q1 = new Quaternion();
  private q2 = new Quaternion();
  private q3 = new Quaternion();
  private qa = new Quaternion();
  private qb = new Quaternion();
  private qc = new Quaternion();
  private axisX = new Vector3(1, 0, 0);
  private axisY = new Vector3(0, 1, 0);
  private axisZ = new Vector3(0, 0, 1);
  private a = new Vector3();
  private b = new Vector3();
  private c = new Vector3();
  private d = new Vector3();
  private pole = new Vector3();
  private target = new Vector3();
  private elapsed = 0;
  private limp = 0;
  private rest = 0;
  private stanceTime = 0;
  private support = 1;
  private shiftAt = 3.8;
  private gestureAt = 2.2;
  private breathPhase = 0;
  private nextBlink = 2.1;
  private lastX = NaN;
  private lastY = NaN;
  private lastZ = NaN;
  private facing = 0;
  private speed = 0;
  private turnLean = 0;
  private gazeYaw = 0;
  private gazePitch = 0;
  private prevGround = true;
  private timeInAir = 0;
  private action: HeroAction = null;
  private prevAction: HeroAction = null;
  private actionTime = 0;
  private runWeight = 0;
  private bob = 0;
  private pelvisDrop = 0;
  private startSide = .5;
  private wasMoving = false;
  private aimWeight = 0;
  private aimPitch = 0;
  private aimSupport = .04;

  static async load({ gl, base, scene, ground, vera = true }: HeroOptions): Promise<Hero> {
    const path = base.replace(/\/?$/, "/") + "hero/";
    const [asset, library] = await Promise.all([
      gl.loadAsync(path + (vera ? "vera.glb" : "player.glb")),
      fetch(path + (vera ? "vera.json" : "motion.json")).then(r => {
        if (!r.ok) throw new Error("Hero motion load failed: " + r.status);
        return r.json() as Promise<Library>;
      }),
    ]);
    const surface = new HeroSurface();
    const shared = new Map<string, MeshPhysicalNodeMaterial>();
    asset.scene.traverse(node => {
      const mesh = node as SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const src = mesh.material as MeshStandardMaterial;
      const kind = /eye/i.test(src.name) ? "eye" : /head/i.test(src.name) ? "skin" :
        /opacity|hair/i.test(src.name) ? "hair" : "cloth";
      surface.prepare(mesh, kind);
      if (!shared.has(kind)) shared.set(kind, surface.material(src, kind));
      mesh.material = shared.get(kind)!;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
    });
    const hero = new Hero(asset.scene, library, surface, ground, vera);
    scene.add(hero.root);
    return hero;
  }

  readonly vera: boolean;
  outfit: HeroOutfit = "original";

  setOutfit(outfit: HeroOutfit) {
    this.outfit = outfit;
    this.surface.setOutfit(HERO_OUTFITS[outfit].tint);
  }

  private constructor(model: Object3D, library: Library, surface: HeroSurface, ground: HeroOptions["ground"], vera: boolean) {
    this.vera = vera;
    this.library = library;
    this.surface = surface;
    try { this.setOutfit(heroOutfit(localStorage.getItem(vera ? "kade.outfit.vera" : "kade.outfit.kade"))); }
    catch { /* Storage can be disabled. */ }
    this.ground = ground;
    this.root.add(model);
    this.root.updateMatrixWorld(true);
    this.near = model.getObjectByName("near")!;
    this.mid = model.getObjectByName("far")!;
    this.mid.visible = false;
    this.rig = model.getObjectByName("motion_root")!;
    this.spine = joint(model, "Spine2");
    this.neck = joint(model, "Neck");
    this.head = joint(model, "Head");
    if (vera) surface.tail = new Ponytail(this.root, this.head);
    this.feet = [new Foot(model, "L"), new Foot(model, "R")];
    this.hips = joint(model, "Pelvis");
    this.arms = [new Foot(model, "L", true), new Foot(model, "R", true)];
    this.gripKnuckle = model.getObjectByName("Bip01_R_Finger2");
    // Both hands on this rig curl around local Z. Keep the thumb outside.
    model.traverse(joint => {
      const digit = /_Finger([0-4])([12]?)$/.exec(joint.name);
      if (!digit) return;
      const rest = joint.quaternion.clone();
      const angle = digit[1] === "0" ? .36 : digit[2] === "1" ? 1.34 : digit[2] ? .93 : .98;
      this.fingers.push({joint, rest, closed: rest.clone().multiply(new Quaternion().setFromAxisAngle(this.axisZ, angle)),
        right: joint.name.includes("_R_")});
    });
    const band = new TorusGeometry(.036, .008, 6, 20);
    const steel = new MeshStandardMaterial({color:0xbcc8d5,metalness:.58,roughness:.26});
    for (const arm of this.arms) {
      const cuff = new Mesh(band,steel);
      cuff.visible = false;
      cuff.rotation.y = Math.PI/2;
      cuff.position.x = -.018;
      arm.ankle.add(cuff);
      this.cuffs.push(cuff);
    }
    this.bones = library.joints.map(name => model.getObjectByName(name)!);
    this.lids = ["LEyeBlinkTop", "REyeBlinkTop", "LEyeBlinkBottom", "REyeBlinkBottom"].map(n => joint(model, n));
    this.lidRest = this.lids.map(b => b.position.clone());
    this.eyes = [joint(model, "LEye"), joint(model, "REye")];
    this.eyeRest = this.eyes.map(b => b.quaternion.clone());
  }

  get hidden() { return !this.root.visible; }
  set hidden(value: boolean) {
    this.root.visible = !value;
  }

  resetTravel() { this.lastX = NaN; }

  setMid(mid: boolean) {
    if (this.mid.visible === mid) return;
    this.surface.lod(mid);
    if (mid) {
      for (let i = 0; i < this.eyes.length; i++) this.eyes[i].quaternion.copy(this.eyeRest[i]);
      for (let i = 0; i < this.lids.length; i++) this.lids[i].position.copy(this.lidRest[i]);
    }
    this.near.visible = !mid;
    this.mid.visible = mid;
  }

  private rotate(bone: Object3D, axis: Vector3, radians: number) {
    if (!radians) return;
    bone.parent!.getWorldQuaternion(this.q1);
    this.a.copy(axis).applyQuaternion(this.q1.invert());
    bone.quaternion.premultiply(this.q0.setFromAxisAngle(this.a, radians));
  }

  private sample(t: Take, i: number, j: number, frac: number, out: Quaternion) {
    const width = 1 + this.bones.length * 4;
    out.fromArray(t.pose, i * width + 1 + j * 4);
    return out.slerp(this.q3.fromArray(t.pose, (i + 1) * width + 1 + j * 4), frac);
  }

  private pose(idle: Take, low: Take, high: Take, direction: Take, side: number, move: number, phase: number) {
    const id = unit(this.elapsed / idle.seconds) * (idle.frames - 1);
    const lo = phase * (low.frames - 1), hi = phase * (high.frames - 1);
    const di = phase * (direction.frames - 1);
    const i = Math.floor(id), l = Math.floor(lo), h = Math.floor(hi), d = Math.floor(di);
    const width = 1 + this.bones.length * 4;
    const idleY = mix(idle.pose[i * width], idle.pose[(i + 1) * width], id - i);
    const forwardY = mix(mix(low.pose[l * width], low.pose[(l + 1) * width], lo - l),
      mix(high.pose[h * width], high.pose[(h + 1) * width], hi - h), this.stride.blend);
    const directionY = mix(direction.pose[d * width], direction.pose[(d + 1) * width], di - d);
    this.bob = mix(idleY, mix(forwardY, directionY, side), move);
    for (let j = 0; j < this.bones.length; j++) {
      const bone = this.bones[j];
      this.sample(idle, i, j, id - i, bone.quaternion);
      if (move > 0) {
        this.sample(low, l, j, lo - l, this.qa).slerp(this.sample(high, h, j, hi - h, this.qb), this.stride.blend);
        if (side > 0) this.qa.slerp(this.sample(direction, d, j, di - d, this.qc), side);
        bone.quaternion.slerp(this.qa, move);
      }
    }
  }

  update(dt: number, frame: HeroFrame): void {
    if (this.hidden && !frame.footfall) { this.resetTravel(); return; }
    if (dt <= 0) return;
    const { x, y, z, yaw, grounded, wantYaw, look } = frame;
    const state = typeof frame.action === "object" ? frame.action : null;
    const action = typeof frame.action === "string" ? frame.action : null;
    const clip = state ? HERO_ACTIONS[state.name] : undefined;
    const clipTime = state && clip ? Math.max(0, state.elapsed) : 0;
    const grip = state?.name === "car_drive" ? .68 : state?.name === "block" ? 1 : clip && (state?.name.startsWith("punch_") || state?.name === "kick")
      ? smooth(clipTime / .11) * smooth((clip.duration - clipTime) / .14) : 0;
    for (const f of this.fingers) {
      const weaponGrip = !clip && frame.weaponGrip ? (f.right ? .77 : this.aimWeight * .65) : 0;
      f.joint.quaternion.copy(f.rest).slerp(f.closed, Math.max(grip, weaponGrip));
    }
    const dx = x - this.lastX, dz = z - this.lastZ;
    const reset = !(Math.hypot(dx, y - this.lastY, dz) < 1.25);
    const vx = frame.followPosition ? reset ? 0 : dx / dt : frame.vx;
    const vz = frame.followPosition ? reset ? 0 : dz / dt : frame.vz;
    const travelTime = dt;
    this.lastX = x;
    this.lastY = y;
    this.lastZ = z;
    dt = Math.min(.05, dt);
    this.elapsed += dt;
    const speed = Math.hypot(vx, vz);
    if (reset) {
      this.facing = yaw;
      this.speed = speed;
      this.prevGround = grounded;
      this.timeInAir = 0;
      this.action = this.prevAction = null;
      this.actionTime = 0;
      this.pelvisDrop = 0;
      this.aimWeight = 0;
      this.stride.motion = 0;
      this.wasMoving = false;
      for (const foot of this.feet) { foot.hasAnchor = foot.active = false; foot.release = foot.settling = 0; }
    }
    this.speed = mix(this.speed, speed, 1 - Math.exp(-dt * 12));
    const turning = angle((speed > .24 ? yaw : wantYaw) - this.facing);
    const striking = state?.name === "kick" || state?.name.startsWith("punch_");
    const climbing = state?.name === "vault_low" || state?.name === "climb_high" || state?.name === "climb_out_of_water";
    const turnRate = striking || climbing ? 13 : 4.9;
    const turn = clamp(turning, -dt * turnRate, dt * turnRate);
    this.facing = state?.seatHeight === undefined ? this.facing + turn : yaw;
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, this.facing, 0);
    this.stride.select(this.speed);
    const takes = this.library.takes, lo = takes[names[this.stride.low]], hi = takes[names[this.stride.high]];
    const stepTurn = 1 - smooth(this.speed / .6);
    const moving = speed > .14 && grounded && !clip;
    if (moving && !this.wasMoving && this.stride.motion < .14) {
      // At rest the supporting foot is under the body, already near mid-stance.
      this.stride.phase = unit(this.startSide + .27);
      this.startSide = unit(this.startSide + .5);
    }
    this.wasMoving = moving;
    const s = Math.sin(this.facing), c = Math.cos(this.facing);
    const across = vx * c - vz * s, forward = vx * s + vz * c;
    const backward = forward < -Math.abs(across) * .65;
    const direction = backward ? takes.back : across < 0 ? takes.sideLeft : takes.sideRight;
    const side = speed < .08 ? 0 : smooth((backward ? -forward : Math.abs(across)) / speed) * (1 - smooth((speed - 2) / 2));
    // Lengthen the ordinary walk as speed builds so a 1.5 m/s walk keeps
    // a roughly half-second step rather than rushing the slower source take.
    const walkCycle = Math.max(lo.speed * lo.seconds, .9 + .67 * smooth(this.speed / 1.5));
    const metresPerCycle = mix(mix(walkCycle, hi.speed * hi.seconds, this.stride.blend),
      Math.max(direction.speed * direction.seconds, .85 + .56 * smooth(this.speed / 1.5)), side);
    const priorPhase = this.stride.phase;
    const strideSpeed = moving ? speed : 0;
    this.stride.update(strideSpeed, travelTime, metresPerCycle, grounded && !clip ? turn * stepTurn : 0);
    const turnStep = stepTurn * smooth(Math.abs(turning) / .45);
    const phase = this.stride.phase;
    this.pose(takes.idle, lo, hi, direction, side, clip ? 0 : Math.max(this.stride.motion, turnStep * .88), phase);

    const wasGrounded = this.prevGround;
    if (!grounded && !clip) this.timeInAir += dt;
    if (action && action !== this.prevAction) this.begin(action);
    else if (!clip && grounded && !this.prevGround) this.begin(this.timeInAir > .55 ? "landHard" : "landSoft");
    else if (!clip && !grounded && this.prevGround && !action) this.begin("jump");
    this.prevGround = grounded;
    this.prevAction = action;
    if (grounded) this.timeInAir = 0;
    this.actionTime += dt;
    if (this.action && this.actionTime > actionTimes[this.action]) this.action = null;

    this.runWeight = mix(this.runWeight, smooth((this.speed - 1.6) / 3.5), 1 - Math.exp(-dt * 7));
    this.turnLean = mix(this.turnLean, clamp(turn / dt * speed * -.028, -.25, .25), 1 - Math.exp(-dt * 7));
    this.breathPhase = (this.breathPhase + dt * TAU * (.24 + .22 * this.runWeight)) % TAU;
    const breathe = Math.sin(this.breathPhase);
    const bump = this.action ? Math.sin(Math.PI * this.actionTime / actionTimes[this.action]) : 0;
    const land = this.action === "landHard" ? .18 : this.action === "landSoft" ? .08 : 0;
    const car = this.action === "enterCar" || this.action === "exitCar" ? bump : 0;
    const air = grounded ? 0 : smooth(this.timeInAir / .12);
    const carTake = car > 0 && this.action ? takes[this.action] : undefined;
    if (carTake && this.action) {
      const at = clamp(this.actionTime / actionTimes[this.action], 0, .9999) * (carTake.frames - 1);
      const row = Math.floor(at);
      for (let i = 2; i < this.bones.length; i++) {
        this.bones[i].quaternion.slerp(this.sample(carTake, row, i, at - row, this.qa), car);
      }
    }
    // Shift the skeleton over the planted leg before solving the feet. The capsule stays put.
    const hurt = grounded && !clip && !this.action ? frame.injury ?? 0 : 0;
    this.limp = reset ? hurt : mix(this.limp, hurt, 1 - Math.exp(-dt * 8));
    const strain = clip ? 0 : this.limp;
    const load = strain * this.stride.motion * Math.max(0, Math.sin(phase * TAU));
    const relaxed = strain < .12 && grounded && !moving && !frame.armed && !clip && !this.action && turnStep < .04;
    if (reset) this.rest = frame.studio ? 1 : 0;
    this.rest = mix(this.rest, relaxed ? 1 : 0, 1 - Math.exp(-dt * (relaxed ? 3 : 15)));
    if (relaxed) this.stanceTime += dt;
    if (this.stanceTime > this.shiftAt + 1.1) {
      this.support *= -1;
      this.shiftAt += 6.2 + 1.7 * Math.sin(this.shiftAt * 2.4);
    }
    if (this.stanceTime > this.gestureAt + 2.6) this.gestureAt += 9 + 2 * Math.sin(this.gestureAt);
    const weight = this.rest * this.support * (1 - 2 * smooth((this.stanceTime - this.shiftAt) / 1.1));
    const beat = this.stanceTime - this.gestureAt;
    const gesture = this.rest * smooth(beat / .64) * (1 - smooth((beat - 1.32) / .95));
    const brace = state?.name === "kick" ? smooth(clipTime / .26) * (1-smooth((clipTime-.56)/.32)) : 0;
    this.rig.position.x = weight * .042 - strain * .022 + brace * .075;
    this.rig.position.y = this.bob - this.rest * .014 - load * .047 + .004 * breathe - bump * land - car * .31;
    this.root.updateMatrixWorld(true);
    if (clip && state) {
      this.applyAction(clip, clipTime, s, c);
      const captured = this.library.capture?.[state.name];
      if (captured) this.applyCapture(captured, clip, clipTime);
    }
    this.rotate(this.spine, this.axisX.set(c, 0, -s), this.runWeight * .15 + breathe * .012 + bump * (land * 1.7) + car * .48);
    this.rotate(this.spine, this.axisZ.set(s, 0, c), this.turnLean + (this.action === "stumble" ? bump * .38 : 0));
    if (strain > .001) {
      this.rotate(this.spine, this.axisX, .14 * strain + .085 * load);
      this.rotate(this.spine, this.axisZ, .07 * strain + .055 * load);
      if (!frame.armed) {
        this.rotate(this.arms[0].knee, this.axisX, -.88 * strain);
        this.rotate(this.arms[0].hip, this.axisY, .32 * strain);
      }
    }
    if (this.rest > .001 && !clip) {
      this.rotate(this.hips, this.axisZ, -.052 * weight);
      this.rotate(this.spine, this.axisZ, .097 * weight);
      this.rotate(this.spine, this.axisY, .14 * this.rest + .11 * gesture);
      this.rotate(this.arms[0].hip, this.axisX, .12 * this.rest + .06 * weight);
      this.rotate(this.arms[0].knee, this.axisX, -.24 * this.rest);
      this.rotate(this.arms[1].hip, this.axisX, -.08 * this.rest + .14 * gesture);
      this.rotate(this.arms[1].knee, this.axisX, -.095 * this.rest - .79 * gesture);
      this.rotate(this.arms[1].knee, this.axisY, -.42 * gesture);
    }
    if (look) {
      const ax = look.x - x, az = look.z - z;
      this.gazeYaw = mix(this.gazeYaw, clamp(angle(Math.atan2(ax, az) - this.facing), -.86, .86), 1 - Math.exp(-dt * 7));
      this.gazePitch = mix(this.gazePitch, clamp(-Math.atan2(look.y - y - 1.6, Math.hypot(ax, az)), -.38, .38), 1 - Math.exp(-dt * 7));
    } else {
      this.gazeYaw *= Math.exp(-dt * 7);
      this.gazePitch *= Math.exp(-dt * 7);
    }
    this.rotate(this.neck, this.axisY, this.gazeYaw * .66 - this.turnLean * .24);
    this.rotate(this.head, this.axisY, this.gazeYaw * .28);
    this.rotate(this.head, this.axisX, this.gazePitch + .16 * gesture);
    const blinkAge = this.elapsed - this.nextBlink;
    if (blinkAge > .19) this.nextBlink += 2.55 + Math.sin(this.nextBlink * 4.13) * .94;
    if (this.near.visible) {
      const glance = Math.floor(this.elapsed * 1.67);
      const microYaw = Math.sin(glance * 12.989) * .030;
      const microPitch = Math.sin(glance * 6.49) * .016;
      for (let i = 0; i < this.eyes.length; i++) {
        this.eyes[i].quaternion.copy(this.eyeRest[i]);
        this.rotate(this.eyes[i], this.axisY, this.gazeYaw * .11 + microYaw);
        this.rotate(this.eyes[i], this.axisX.set(c, 0, -s), this.gazePitch * .14 + microPitch);
      }
      const blink = smooth(blinkAge / .055) * (1 - smooth((blinkAge - .060) / .12));
      for (let i = 0; i < this.lids.length; i++) {
        const lid = this.lids[i];
        lid.parent!.getWorldQuaternion(this.q2);
        this.b.set(0, 1, 0).applyQuaternion(this.q2.invert());
        lid.position.copy(this.lidRest[i]).addScaledVector(this.b, blink * (i < 2 ? -.015 : .004));
      }
    }

    if (state?.seatHeight !== undefined) {
      this.rig.position.y += state.seatHeight - this.hips.getWorldPosition(this.a).y;
    }
    if (state?.crownLimit !== undefined) {
      const aboveRoof = this.head.getWorldPosition(this.a).y + (this.vera ? .22 : .255) - state.crownLimit;
      this.rig.position.y -= Math.max(0, aboveRoof);
    }
    let drop = 0;
    const touchdown = state?.landing !== undefined && y - state.landing < .065;
    const plantEnabled = grounded && (!clip?.offGround || touchdown);
    // Keep the supporting leg planted while the striking leg follows the kick arc.
    const kicking = state?.name === "kick" && clipTime > .08 && clipTime < .81;
    for (let i = 0; i < this.feet.length; i++) {
      const foot = this.feet[i];
      const sourceDuty = mix(mix(lo.contacts[i], hi.contacts[i], this.stride.blend), direction.contacts[i], side);
      foot.duty = Math.min(sourceDuty, mix(.58, .31, smooth((this.speed - 1.7) / 5.1)));
      foot.duty += strain * (i ? .04 : -.07);
      const local = unit(phase + i * .5);
      const planting = plantEnabled && car < .1 && (kicking ? i === 1 :
        local < foot.duty || (!moving && turnStep < .04));
      if (!clip && (air > 0 || car > 0)) {
        this.rotate(foot.hip, this.axisX, -(i === 0 ? .32 : .58) * air - car * .7);
        this.rotate(foot.knee, this.axisX, air * .74 + car * .9);
      }
      const p = foot.ankle.getWorldPosition(foot.position);
      if (planting && !foot.active) {
        const lateral = clamp((p.x - x) * c - (p.z - z) * s, -.22, .22);
        const lead = metresPerCycle * Math.max(0, foot.duty * .5 - local);
        // Place the ankle in body space so turning the same route does not change stance width.
        const stopping = !moving && !reset && wasGrounded && !clip && turnStep < .04;
        const leadX = moving ? x + c * lateral + vx / speed * lead : stopping ? foot.last.x : p.x;
        const leadZ = moving ? z - s * lateral + vz / speed * lead : stopping ? foot.last.z : p.z;
        const floor = this.ground?.(leadX, leadZ, y) ?? y;
        foot.anchor.set(leadX, floor + foot.offset, leadZ);
        foot.ankle.getWorldQuaternion(foot.anchorQ);
        foot.hasAnchor = true;
        foot.settling = stopping ? .14 : 0;
        foot.settleY = foot.last.y;
        if (moving && wasGrounded && !reset && local < unit(priorPhase + i * .5) && speed > .24) {
          frame.footfall?.(i, leadX, floor, leadZ, speed);
        }
      }
      if (!planting && foot.active) {
        foot.release = grounded ? .09 : 0;
        foot.settling = 0;
      }
      foot.active = planting;
      if (planting) {
        const hip = foot.hip.getWorldPosition(this.a);
        const max = foot.upper + foot.lower - .014;
        const dx = hip.x - foot.anchor.x, dz = hip.z - foot.anchor.z;
        const room = Math.sqrt(Math.max(.03, max * max - dx * dx - dz * dz));
        drop = Math.max(drop, hip.y - foot.anchor.y - room);
      }
    }
    this.pelvisDrop = Math.max(clamp(drop, 0, .21), this.pelvisDrop * Math.exp(-dt * 22));
    this.rig.position.y -= this.pelvisDrop;
    for (let i = 0; i < this.feet.length; i++) {
      const foot = this.feet[i];
      if (plantEnabled && car < .1 && !(kicking && i === 0)) {
        const p = foot.ankle.getWorldPosition(foot.position);
        this.target.copy(p);
        const local = unit(phase + i * .5);
        if (foot.active) {
          this.target.copy(foot.anchor);
          if (foot.settling > 0) {
            foot.settling = Math.max(0, foot.settling - dt);
            this.target.y = mix(this.target.y, foot.settleY, smooth(foot.settling / .14));
          }
        } else {
          const u = clamp((local - foot.duty) / (1 - foot.duty), 0, 1);
          const nominal = mix(lo.speed, hi.speed, this.stride.blend);
          const reach = clamp((speed - nominal) * .11, -.14, .28);
          if (speed > .1) {
            this.target.x += vx / speed * reach * (u - .35);
            this.target.z += vz / speed * reach * (u - .35);
          }
          if (moving && foot.hasAnchor) {
            // Match the end of the walk swing to the same placement used by the
            // next plant. The source pose still supplies the ankle roll and lift.
            const walk = 1 - smooth((this.speed - 1.65) / .9);
            const lateral = clamp((p.x - x) * c - (p.z - z) * s, -.22, .22);
            const lead = metresPerCycle * (1 - local + foot.duty * .5);
            const stepX = mix(foot.anchor.x, x + c * lateral + vx / speed * lead, smooth(u));
            const stepZ = mix(foot.anchor.z, z - s * lateral + vz / speed * lead, smooth(u));
            this.target.x = mix(this.target.x, stepX, walk);
            this.target.z = mix(this.target.z, stepZ, walk);
          }
          const floor = this.ground?.(this.target.x, this.target.z, y) ?? y;
          const kerbClearance = this.action === "stepUp" ? .052 * bump : this.action === "stepDown" ? .025 * bump : 0;
          const clearance = Math.sin(Math.PI * u) * (.043 + .07 * this.runWeight + kerbClearance);
          this.target.y = Math.max(floor + foot.offset + clearance, this.target.y);
          if (foot.release > 0) {
            foot.release = Math.max(0, foot.release - dt);
            this.target.lerp(foot.anchor, smooth(foot.release / .09));
          }
        }
        this.solve(foot, this.target);
        if (foot.active) {
          foot.ankle.parent!.getWorldQuaternion(this.q1).invert();
          foot.ankle.quaternion.slerp(this.q1.multiply(foot.anchorQ), .82);
        }
      }
      foot.ankle.getWorldPosition(foot.last);
    }
    if (state?.pedals) {
      this.solve(this.feet[0], state.pedals[0]);
      this.solve(this.feet[1], state.pedals[1]);
    }
    if (state && clip?.hands) this.placeHands(state, clip, clipTime, s, c);
    const aim = frame.aimPitch;
    if (aim !== undefined) {
      this.aimPitch = aim;
      this.aimSupport = frame.aimSupport ?? .04;
    }
    this.aimWeight = mix(this.aimWeight, aim !== undefined && !clip ? 1 : 0, 1 - Math.exp(-dt * 19));
    if (this.aimWeight > .005 && !clip) {
      const support = this.aimSupport, extension = .39 - support * .36;
      const up = Math.sin(this.aimPitch), reach = Math.cos(this.aimPitch);
      const right = this.arms[1], left = this.arms[0];
      this.handTarget.set(x - c * .18 + s * reach * extension, y + 1.35 + up * extension,
        z + s * .18 + c * reach * extension);
      right.ankle.getWorldPosition(this.target).lerp(this.handTarget, this.aimWeight);
      this.solve(right, this.target);
      right.ankle.getWorldPosition(this.handTarget);
      this.handTarget.x += c * .065 + s * reach * support;
      this.handTarget.y += up * support - .045;
      this.handTarget.z += -s * .065 + c * reach * support;
      left.ankle.getWorldPosition(this.target).lerp(this.handTarget, this.aimWeight);
      this.solve(left, this.target);
    }
    if (striking && state?.target && clip) {
      // Preserve the windup and recovery. Guide only the attacking limb
      // toward the near surface of the opponent during the contact window.
      const contact = smooth(1 - Math.abs(clipTime - clip.contact) / .16);
      if (contact > 0) {
        const limb = kicking ? this.feet[0] : this.arms[state.name === "punch_left" ? 0 : 1];
        const point = state.target;
        const inset = kicking ? .33 : .28;
        this.handTarget.set(point.x - s*inset, point.y + (kicking ? .88 : 1.39), point.z - c*inset);
        limb.ankle.getWorldPosition(this.target).lerp(this.handTarget, contact);
        this.solve(limb, this.target);
      }
    }
    const holding = state?.name === "restrained";
    for (let i=0;i<2;i++) {
      this.cuffs[i].visible = holding && clipTime >= 1.02+i*.23;
      if (!holding || clipTime < .62) continue;
      this.hips.getWorldPosition(this.handTarget);
      const offset = i ? -.046 : .046;
      this.handTarget.x += c*offset - s*.23;
      this.handTarget.z -= s*offset + c*.23;
      this.handTarget.y += .28;
      const arm = this.arms[i];
      arm.ankle.getWorldPosition(this.target).lerp(this.handTarget,smooth((clipTime-.62)/.39));
      this.solve(arm,this.target);
    }
    const seated = (state?.name.startsWith("car_") ?? false) || action === "enterCar" || action === "exitCar";
    this.surface.update(dt, this.elapsed, this.root.position, this.head, vx, vz, s, c, reset, seated,
      this.hips, this.spine, this.arms, this.feet);
  }

  private applyAction(clip: ActionClip, time: number, s: number, c: number) {
    const at = clip.loop ? time % clip.duration : Math.min(time, clip.duration);
    const keys = clip.keys;
    let i = 0;
    while (i < keys.length - 2 && at > keys[i + 1][0]) i++;
    const first = keys[i], next = keys[i + 1];
    const t = smooth((at - first[0]) / (next[0] - first[0]));
    const pose = this.actionPose;
    for (const key of this.poseKeys) pose[key] = mix(first[1][key] ?? 0, next[1][key] ?? 0, t);
    if (clip === HERO_ACTIONS.kick || clip === HERO_ACTIONS.punch_left ||
        clip === HERO_ACTIONS.punch_right || clip === HERO_ACTIONS.punch_heavy) {
      const envelope = smooth(at / .12) * smooth((clip.duration - at) / .19);
      for (const key of this.poseKeys) pose[key] = pose[key]! * envelope;
      this.rotate(this.spine, this.axisY, pose.yaw! * .34);
    }
    this.rig.position.y += pose.lift!;
    this.rotate(this.hips, this.axisY, pose.yaw!);
    this.rotate(this.hips, this.axisX.set(c, 0, -s), pose.pitch!);
    this.rotate(this.hips, this.axisZ.set(s, 0, c), pose.lean!);
    this.rotate(this.arms[0].hip, this.axisX, pose.left!);
    this.rotate(this.arms[1].hip, this.axisX, pose.right!);
    this.rotate(this.arms[0].knee, this.axisX, pose.leftElbow!);
    this.rotate(this.arms[1].knee, this.axisX, pose.rightElbow!);
    this.rotate(this.feet[0].hip, this.axisX, pose.leftHip!);
    this.rotate(this.feet[1].hip, this.axisX, pose.rightHip!);
    this.rotate(this.feet[0].knee, this.axisX, pose.leftKnee!);
    this.rotate(this.feet[1].knee, this.axisX, pose.rightKnee!);
  }

  private applyCapture(capture: Capture, clip: ActionClip, elapsed: number) {
    const phase = clip.loop ? unit(elapsed / clip.duration) : clamp(elapsed / clip.duration, 0, 1);
    const at = Math.min(capture.frames - 1.0001, phase * (capture.frames - 1));
    const frame = Math.floor(at), fraction = at - frame;
    const envelope = clip.loop ? smooth(phase * 7) * smooth((1 - phase) * 7) :
      smooth(phase * 5) * smooth((1 - phase) * 5);
    const weight = envelope * (clip.loop ? .62 : .72);
    if (weight === 0) return;
    this.qc.setFromAxisAngle(this.axisY, this.facing + this.actionPose.yaw!).multiply(
      this.q3.setFromAxisAngle(this.d.set(1, 0, 0), this.actionPose.pitch!),
    );
    for (let i = 0; i < 4; i++) {
      if ((capture.mask & (1 << i)) === 0) continue;
      const limb = i < 2 ? this.arms[i] : this.feet[i - 2];
      for (let segment = 0; segment < 2; segment++) {
        const j = frame * 24 + i * 6 + segment * 3;
        this.target.fromArray(capture.pose, j).lerp(this.d.fromArray(capture.pose, j + 24), fraction)
          .normalize().applyQuaternion(this.qc);
        const parent = segment === 0 ? limb.hip : limb.knee;
        const child = segment === 0 ? limb.knee : limb.ankle;
        child.getWorldPosition(this.b).sub(parent.getWorldPosition(this.a)).normalize();
        this.q0.setFromUnitVectors(this.b, this.target);
        parent.parent!.getWorldQuaternion(this.q1);
        this.q2.copy(this.q1).invert().multiply(this.q0).multiply(this.q1).multiply(parent.quaternion);
        parent.quaternion.slerp(this.q2, weight);
      }
    }
  }

  private placeHands(state: HeroActionState, clip: ActionClip, time: number, s: number, c: number) {
    const point = state.target;
    if (!point && clip.hands !== "steer") return;
    const drive = clip.hands === "steer";
    const grip = drive ? 1 : smooth(1 - Math.abs(time - clip.contact) / (clip.duration * .36));
    if (grip === 0) return;
    const steering = clamp(state.steering ?? 0, -1.4, 1.4);
    for (let i = 0; i < (clip.hands === "left" ? 1 : 2); i++) {
      const sign = i === 0 ? 1 : -1;
      const radius = state.wheelRadius ?? .17, tilt = state.wheelTilt ?? 0;
      const spread = drive ? Math.cos(steering) * sign * radius : clip.hands === "both" ? sign * .17 : 0;
      const rise = drive ? Math.sin(steering) * sign * radius : 0;
      const advance = rise * Math.sin(tilt);
      this.handTarget.set((point?.x ?? this.root.position.x + s * .42) + c * spread + s * advance,
        (point?.y ?? this.root.position.y + .69) + rise * Math.cos(tilt),
        (point?.z ?? this.root.position.z + c * .42) - s * spread + c * advance);
      const arm = this.arms[i];
      arm.ankle.getWorldPosition(this.target).lerp(this.handTarget, grip);
      this.solve(arm, this.target);
    }
  }

  private begin(action: NonNullable<HeroAction>) {
    this.action = action;
    this.actionTime = 0;
  }

  private solve(foot: Foot, target: Vector3) {
    const { hip, knee, ankle, upper, lower } = foot;
    hip.getWorldPosition(this.a);
    knee.getWorldPosition(this.b);
    ankle.getWorldPosition(this.c);
    this.d.subVectors(target, this.a);
    const distance = this.d.length();
    if (distance < .001 || this.c.distanceToSquared(target) < 1e-8) return;
    this.d.multiplyScalar(1 / distance);
    this.pole.subVectors(this.b, this.a);
    this.pole.addScaledVector(this.d, -this.pole.dot(this.d));
    if (this.pole.lengthSq() < .00001) {
      this.pole.set(Math.sin(this.facing), 0, Math.cos(this.facing));
      this.pole.addScaledVector(this.d, -this.pole.dot(this.d));
    }
    this.pole.normalize();
    const reach = clamp(distance, Math.abs(upper - lower) + .003, upper + lower - .009);
    const beside = (upper * upper - lower * lower + reach * reach) / (2 * reach);
    this.pole.multiplyScalar(Math.sqrt(Math.max(0, upper * upper - beside * beside))).addScaledVector(this.d, beside);
    this.b.sub(this.a).normalize();
    this.q0.setFromUnitVectors(this.b, this.pole.normalize());
    hip.parent!.getWorldQuaternion(this.q1);
    hip.quaternion.premultiply(this.q2.copy(this.q1).invert().multiply(this.q0).multiply(this.q1));
    knee.getWorldPosition(this.b);
    ankle.getWorldPosition(this.c);
    this.c.sub(this.b).normalize();
    this.d.multiplyScalar(reach).add(this.a).sub(this.b).normalize();
    this.q0.setFromUnitVectors(this.c, this.d);
    hip.getWorldQuaternion(this.q1);
    knee.quaternion.premultiply(this.q2.copy(this.q1).invert().multiply(this.q0).multiply(this.q1));
  }
}
