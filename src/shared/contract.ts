// The single definition of everything that crosses a thread or language boundary. See AGENTS.md rule 1.
// `pnpm gen` turns the *numeric* exports (and flat numeric objects) below into Rust constants.
// Keep this file free of imports and of TypeScript syntax that needs a compiler (Node strips the types to read it).

export const CONTRACT_VERSION = 4;

// ---- time and world -------------------------------------------------------------------------------------------------
export const TICK_HZ = 60;
export const CHUNK_SIZE = 64;

/** Era bit masks. An object with both bits exists in both eras. */
export const ERA = { PRESENT: 1, FUTURE: 2, BOTH: 3 } as const;

// ---- instances ------------------------------------------------------------------------------------------------------
// One layout for static and dynamic objects, 64 bytes = 16 words, matching the WGSL struct:
//   vec3f pos; u32 mesh; vec4f rot(xyzw); vec3f scale; u32 flags; u32 entity; u32 tint(rgba8 unorm); f32 emissive; u32 material
export const INSTANCE_WORDS = 16;
export const I = {
  POS: 0, MESH: 3, ROT: 4, SCALE: 8, FLAGS: 11, ENTITY: 12, TINT: 13, EMISSIVE: 14, MATERIAL: 15,
} as const;

/** FLAGS word. Bits 0-1 are the era mask. */
export const FLAG = {
  ERA_MASK: 3, CAST_SHADOW: 4, NO_INTERPOLATE: 8, FIRST_PERSON_HIDDEN: 16,
  /** Part of a person. The 15 parts are consecutive, in BONE order, optionally followed by one accessory. */
  PERSON: 32,
} as const;
/** FLAGS bits 8-15 of a person's PELVIS: look number 1..255, picked by the sim. The renderer maps it onto the loaded characters. */
export const LOOK_SHIFT = 8;

/**
 * Bones of a person. Each part instance doubles as the bone transform of a skinned character: position is the part's centre,
 * rotation the bone's, scale the part's size. Rest pose: standing, arms hanging, all rotations identity, 1.75 m tall,
 * build 1.0 (`Dims::new(1.75, 1.0)` in crates/sim/src/rig.rs). A skinned vertex moves by
 *   T(pos) R(rot) S(scale / restScale) T(-restPos).
 * While no character is loaded the renderer draws the parts themselves.
 */
export const BONE = {
  PELVIS: 0, TORSO: 1, HEAD: 2, UARM_L: 3, UARM_R: 4, LARM_L: 5, LARM_R: 6, HAND_L: 7, HAND_R: 8,
  ULEG_L: 9, ULEG_R: 10, LLEG_L: 11, LLEG_R: 12, FOOT_L: 13, FOOT_R: 14, COUNT: 15,
} as const;

/** Unit meshes, centred on the origin and 1 m in each dimension unless noted. The scale does the rest. */
export const MESH = {
  BOX: 0,
  BEVEL_BOX: 1,
  CYLINDER: 2, // along Y
  SPHERE: 3,
  CAPSULE: 4, // along Y, radius 0.25, total height 1; use for limbs
  WEDGE: 5, // ramp rising towards -Z
  PLANE: 6, // XZ, facing +Y
  TORSO: 7, // tapered rounded chest
  HEAD: 8,
  CAR_BODY: 9, // sedan shell, -Z is the front
  COUNT: 10,
} as const;
/** Ids from here up belong to streamed asset packs. */
export const MESH_ASSET_BASE = 256;
/** Material ids from here up come from asset packs. */
export const MATERIAL_ASSET_BASE = 64;

export const MATERIAL = {
  CONCRETE: 0, ASPHALT: 1, BRICK: 2, FACADE_OLD: 3, FACADE_FUTURE: 4, GLASS: 5, METAL: 6, PAINTED_METAL: 7,
  NEON: 8, SKIN: 9, CLOTH: 10, LEATHER: 11, RUBBER: 12, PAVEMENT: 13, SIGN: 14, HOLOGRAM: 15, FOLIAGE: 16, CAR_PAINT: 17,
  COUNT: 18,
} as const;

// ---- animation clips (public/anim.kan, converted from motion capture) ------------------------------------------------------
// u32 magic "KAN1", u32 clipCount, then per clip CLIP_HEADER_WORDS: u32 clip id, u32 frames, f32 fps, u32 loops (0/1),
// f32 metres travelled per loop, u32 word offset of its frames from the file start, 2 spare. Several clips may share an id
// (variants). Frame = CLIP_FRAME_WORDS f32: pelvis offset from rest (x, y, z; horizontal travel removed), then one xyzw
// rotation per BONE in the character's own space. Rest pose and scale are those of BONE; the character faces -Z.
export const CLIP_HEADER_WORDS = 8;
export const CLIP_FRAME_WORDS = 63;
export const CLIP = {
  IDLE: 0, WALK: 1, RUN: 2, SPRINT: 3, TURN_LEFT: 4, TURN_RIGHT: 5, START: 6, STOP: 7, TALK: 8, LISTEN: 9, PHONE: 10,
  SMOKE: 11, LEAN: 12, SIT: 13, SIT_TALK: 14, WORK: 15, LOOK_AROUND: 16, SCARED: 17, FLEE: 18, GET_UP_FRONT: 19,
  GET_UP_BACK: 20, ANGRY: 21, WAVE: 22, DRINK: 23, CARRY: 24, SLEEP: 25, FEED_BIRDS: 26, LEAN_SILL: 27, HAND_OVER: 28, SWEEP: 29, COUNT: 30,
} as const;

// ---- placed people (delivered with chunks) -----------------------------------------------------------------------------------
//   vec3f pos; f32 yaw; u32 clip id; u32 look number; u32 eraMask; u32 seed. They play that activity in place until
//   disturbed (bump, shot, body falling), react like anyone else, and later return to it.
export const ACTOR_WORDS = 8;

// ---- lights (static, delivered with chunks) ---------------------------------------------------------------------------
//   vec3f pos; f32 range; vec3f color(linear, unit-ish); f32 intensity; vec3f dir; f32 cosOuter(-1 = point); u32 eraMask; f32 flicker(0..1); 2 pad
export const LIGHT_WORDS = 16;
export const L = { POS: 0, RANGE: 3, COLOR: 4, INTENSITY: 7, DIR: 8, COS_OUTER: 11, ERA: 12, FLICKER: 13 } as const;

// ---- colliders (static, delivered with chunks) ------------------------------------------------------------------------
//   vec3f centre; u32 shape; vec4f rot; vec3f halfExtents(cylinder: radius, halfHeight, -); u32 eraMask
export const COLLIDER_WORDS = 12;
export const C = { POS: 0, SHAPE: 3, ROT: 4, HALF: 8, ERA: 11 } as const;
export const SHAPE = { BOX: 0, CYLINDER: 1 } as const;

// ---- walk graph (people) ----------------------------------------------------------------------------------------------
// Pavement nodes: vec3f pos; u32 eraMask. Edges: pairs of u32 indices local to the chunk's node list. Nodes of adjacent
// chunks that are closer than 0.5 m are the same place and get joined by the sim.
export const NODE_WORDS = 4;

// ---- snapshot (sim -> render), four slots in a SharedArrayBuffer ---------------------------------------------------
// Control words (Int32): [LATEST] index 0..3 of the newest complete slot, [SEQ] increments on every publish.
// The writer never writes the LATEST slot or the one before it, so a reader may use both to interpolate.
export const MAX_DYNAMIC = 8192;
export const SNAP_SLOTS = 4;
export const SNAP_CONTROL_WORDS = 16;
export const SNAP_CONTROL = { LATEST: 0, SEQ: 1 } as const;
export const SNAP_HEADER_WORDS = 64;
export const SNAP_WORDS = SNAP_HEADER_WORDS + MAX_DYNAMIC * INSTANCE_WORDS;
export const SNAP_BYTES = (SNAP_CONTROL_WORDS + SNAP_SLOTS * SNAP_WORDS) * 4;

/** Snapshot header. Words are f32 unless marked u32. */
export const H = {
  TICK: 0, // u32
  COUNT: 1, // u32 dynamic instances
  TIME: 2, // sim seconds
  ERA: 3, // u32 ERA.PRESENT or ERA.FUTURE: where the player is now
  ERA_BLEND: 4, // 0 = fully present, 1 = fully future; eased by the sim over the switch
  PLAYER_POS: 5, // 3: feet
  PLAYER_YAW: 8,
  CAM_POS: 9, // 3: final eye position, already collision-tested
  CAM_YAW: 12,
  CAM_PITCH: 13,
  CAM_FOV: 14, // vertical, radians
  STEP_MS: 15, // written by the sim worker, not by Rust
  PEOPLE: 16, // u32
  RAGDOLLS: 17, // u32 active
  BODIES: 18, // u32 rigid bodies
  EVENT_COUNT: 19, // u32
  EVENTS: 20, // up to 8 events of 5 words: u32 type, f32 x, y, z, strength
} as const;
export const MAX_EVENTS = 8;
export const EVENT_WORDS = 5;
/** A person says something. The event's strength holds a BARK value; the shell picks a line for it and shows or speaks it. */
export const BARK = {
  GREET: 0, BUMPED: 1, HURT: 2, ANGRY: 3, SCARED: 4, STARED_AT: 5, CURIOUS: 6, WARN_OTHERS: 7, CALM_DOWN: 8, CHAT: 9, COUNT: 10,
} as const;
export const EVENT = { NONE: 0, IMPACT: 1, SHOVE: 2, SHOT: 3, FOOTSTEP: 4, ERA_SWITCH: 5, SCREAM: 6, BARK: 7 } as const;

// ---- input (main -> sim) ----------------------------------------------------------------------------------------------
// Int32 words. Buttons are held state, PRESSED counters increase on each press so no press is lost between ticks.
export const INPUT_WORDS = 32;
export const IN = {
  BUTTONS: 0,
  LOOK_X: 1, // accumulated, micro-radians, wraps; the sim uses differences. Positive = turn left
  LOOK_Y: 2, // positive = look up
  MOVE_X: 3, // -1000..1000, right positive
  MOVE_Y: 4, // -1000..1000, forward positive
  PRESSED_SHOVE: 8,
  PRESSED_SHOOT: 9,
  PRESSED_SWITCH: 10,
  PRESSED_RAGDOLL: 11,
  PRESSED_JUMP: 12,
  PRESSED_FLY: 13, // sandbox: free camera on/off. Flying uses MOVE_X/Y, look, JUMP held = up, CROUCH = down, SPRINT = fast
  CROWD: 16, // sandbox: wanted people near the player, 0..300
} as const;
export const BUTTON = { SPRINT: 1, AIM: 2, CROUCH: 4, JUMP: 8 } as const;

// ---- stats (render -> main), Float32 ------------------------------------------------------------------------------------
export const STATS_WORDS = 16;
export const S = {
  FPS: 0, CPU_MS: 1, GPU_MS: 2, RENDER_SCALE: 3, INSTANCES: 4, VISIBLE: 5, LIGHTS: 6, SIM_MS: 7, PEOPLE: 8, FRAME_P99: 9,
} as const;

// ---- wasm exports the sim must provide (plain C ABI, no wasm-bindgen) -----------------------------------------------------
export interface SimExports {
  memory: WebAssembly.Memory;
  sim_contract_version(): number;
  sim_init(seed: number): void;
  sim_alloc(bytes: number): number;
  sim_free(ptr: number, bytes: number): void;
  /** Copies chunk data: colliders, walk nodes and edges. Counts are records, not words. */
  sim_add_chunk(cx: number, cz: number, colliders: number, colliderCount: number, nodes: number, nodeCount: number, edges: number, edgeCount: number): void;
  /** Replaces the activities placed in a loaded chunk (ACTOR_WORDS records). */
  sim_set_actors(cx: number, cz: number, actors: number, actorCount: number): void;
  /** Copies and validates an anim.kan file; 1 = accepted. Procedural motion stays as the fallback. */
  sim_load_clips(ptr: number, bytes: number): number;
  sim_remove_chunk(cx: number, cz: number): void;
  /** Places the player; call once after the first chunks are in. */
  sim_spawn(x: number, y: number, z: number, yaw: number): void;
  /**
   * Review camera for reproducible pictures. active = 1: from the next snapshot on, the camera is exactly this pose (no
   * smoothing, collision, sway or input), the era is `era` with ERA_BLEND at its end value, and camera and people carry
   * NO_INTERPOLATE for that tick. subject = 1 also stands one idle person 1.5 m in front of the camera, facing it, feet on
   * the ground. The player stays where they are. active = 0 returns to the player camera and removes the subject.
   */
  sim_review(active: number, x: number, y: number, z: number, yaw: number, pitch: number, era: number, subject: number): void;
  /** Address of INPUT_WORDS i32 that the worker fills before each step. */
  sim_input(): number;
  /** Advances exactly 1 / TICK_HZ seconds. */
  sim_step(): void;
  /** Address of the snapshot (SNAP_WORDS layout); valid until the next call into the module. */
  sim_snapshot(): number;
}

// ---- messages -----------------------------------------------------------------------------------------------------------
export interface WorldChunk {
  cx: number;
  cz: number;
  instances: ArrayBuffer; // INSTANCE_WORDS records, world space
  lights: ArrayBuffer; // LIGHT_WORDS records
  colliders: ArrayBuffer; // COLLIDER_WORDS records
  nodes: ArrayBuffer; // NODE_WORDS records
  edges: ArrayBuffer; // u32 pairs
  actors?: ArrayBuffer; // ACTOR_WORDS records
}

export type Quality = "low" | "medium" | "high";
/** smooth: 60 presented frames/s, internal scale gives way. cinematic: evenly paced 30, higher internal scale. The renderer owns both. */
export type PerformanceMode = "smooth" | "cinematic";

/** Sandbox controls. Multipliers are 1 by default. */
export interface Tune {
  hour: number; // 0..24; sun, sky, lamps and exposure follow. 17.5 = late sun (default), 22 = night
  rain: number; // 0..1
  /** Sets how wet the ground is right now, 0..1; from there it dries or fills by the weather. Send once, not every frame. */
  wetness?: number;
  fog: number;
  bounce: number; // indirect light
  exposure: number;
  view: "final" | "albedo" | "normal" | "roughness" | "direct" | "bounce" | "ao" | "reflections" | "overdraw";
}

export type ToRender =
  | { type: "init"; canvas: OffscreenCanvas; width: number; height: number; snapshot: SharedArrayBuffer; stats: SharedArrayBuffer; quality: Quality }
  | { type: "resize"; width: number; height: number } // physical pixels
  | { type: "quality"; quality: Quality }
  | { type: "tune"; tune: Partial<Tune> }
  | { type: "performanceMode"; mode: PerformanceMode } // default "smooth"; independent of quality, which sets the features
  | { type: "assets"; pack: ArrayBuffer } // one .kpk file, see assets.ts; may arrive before or after "start"
  // fade: this replacement happens in view. Instances that differ from the old version dissolve over about 0.6 s (old out, new
  // in, by dither); unchanged ones stay untouched.
  | { type: "chunk"; cx: number; cz: number; instances: ArrayBuffer; lights: ArrayBuffer; fade?: boolean }
  | { type: "dropChunk"; cx: number; cz: number }
  // Lens blur for title, menu and scenes. focus: metres to the sharp plane; strength 0 = off (play), 1 = long-lens title look;
  // ease: seconds to get there. Stays until the next lens message.
  | { type: "lens"; focus: number; strength: number; ease: number }
  // Read GPU timestamps back? Off by default: it costs frames (docs/ENGINE.md). While off, S.GPU_MS is 0; after switching on or
  // resuming it stays 0 until a fresh sample exists.
  | { type: "gpuTiming"; enabled: boolean }
  // May people change from a substitute to their own look in full view? true (the initial state): loading, title, menu, pause,
  // review pictures. false: play; then only while unseen or far away.
  // instant: no dissolve (review pictures). Otherwise changes in view dissolve over about 0.4 s.
  | { type: "lookChanges"; immediate: boolean; instant?: boolean }
  | { type: "pause"; paused: boolean } // freeze every time-driven effect (rain, wind, cloth, clouds, flicker); keep presenting
  | { type: "start" }; // everything for the first view is in; begin presenting
export type FromRender =
  | { type: "progress"; done: number; total: number; label: string }
  | { type: "ready" } // pipelines are warm
  // Mesh ids of a pack that are now on the GPU and drawable (sent once per pack, never before they can be drawn).
  | { type: "assetMeshes"; ids: number[] }
  | { type: "error"; message: string; fatal: boolean };

export type ToSim =
  | { type: "init"; snapshot: SharedArrayBuffer; input: SharedArrayBuffer; wasmUrl: string; seed: number }
  | { type: "chunk"; cx: number; cz: number; colliders: ArrayBuffer; nodes: ArrayBuffer; edges: ArrayBuffer; actors?: ArrayBuffer }
  | { type: "clips"; data: ArrayBuffer } // anim.kan
  | { type: "dropChunk"; cx: number; cz: number }
  | { type: "start"; x: number; y: number; z: number; yaw: number }
  | { type: "pause"; paused: boolean }
  // Applied even while paused: the worker calls sim_review, steps once and publishes, so a fresh snapshot always follows.
  | { type: "reviewShot"; x: number; y: number; z: number; yaw: number; pitch: number; era: number; subject?: boolean; fov?: number } // fov: vertical radians; the worker writes it into the snapshot
  | { type: "endReview" }
  // Scene camera over the living world: only the published camera changes, the sim runs on as normal. Send a pose per frame
  // for a move; null hands back to the player camera. A review shot takes precedence.
  | { type: "cinemaCamera"; pose: { x: number; y: number; z: number; yaw: number; pitch: number; fov: number } | null };
export type FromSim =
  | { type: "ready" }
  | { type: "error"; message: string; fatal: boolean };

/** One placeable model. Same shape as PackManifest["catalog"] entries in assets.ts (this file cannot import). */
export interface CatalogMesh {
  id: number;
  name: string;
  category: "prop" | "vehicle" | "character" | "building";
  min: number[];
  max: number[];
  eraMask?: number;
}

export type ToStream =
  | { type: "init"; seed: number; radius: number } // chunks
  | { type: "focus"; x: number; z: number }
  // Models that may now be used, cumulative across messages. Loaded chunks are rebuilt nearest first and re-sent as ordinary
  // "chunk" messages; receiving a chunk that is already loaded replaces it (render and sim must both support that).
  // deferNear: during play, rebuild at most one chunk per second and hold back changes within 5 m of the camera until it moves
  // on (never longer than 20 s, then they fade in). Omitted or false: apply at once (startup, paused review).
  // revision: echoed as assetRevision by the first chunk message that contains this catalogue.
  | { type: "assetCatalog"; meshes: CatalogMesh[]; deferNear?: boolean; revision?: number };
export type FromStream =
  | { type: "chunk"; chunk: WorldChunk; assetRevision?: number; fade?: boolean } // fade: pass on to the renderer
  | { type: "dropChunk"; cx: number; cz: number }
  | { type: "ready"; spawn: [number, number, number, number] } // first ring delivered; x, y, z, yaw
  | { type: "error"; message: string; fatal: boolean };
