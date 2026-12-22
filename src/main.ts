import {
  CHUNK_SIZE, ERA, EVENT, EVENT_WORDS, H, IN, INPUT_WORDS, MAX_EVENTS, S, SNAP_BYTES, SNAP_CONTROL, SNAP_CONTROL_WORDS,
  SNAP_SLOTS, SNAP_WORDS, STATS_WORDS,
} from "./shared/contract.ts";
import type { FromRender, FromSim, FromStream, PerformanceMode, Quality, ToRender, ToSim, ToStream, Tune } from "./shared/contract.ts";
import { bark } from "./ui/barks.ts";
import { streetText } from "./ui/street-text.ts";
import { fetchPlanned } from "./stream/block/schema.ts";
import { exhibitList, exhibitX } from "./stream/block/gallery-layout.ts";
import type { Exhibit } from "./stream/block/gallery-layout.ts";
import { blockReviewPose, setCamera } from "./stream/block/viewpoints.ts";
import type { PackManifest } from "./shared/assets.ts";
import { fillTitle, MENU_POSES, OPENING_LINES, OPENING_MOVE, OPENING_STILL } from "./ui/arrival.ts";
import { cityAudio } from "./ui/audio.ts";
import { reviewPose } from "./stream/review.ts";
import { connectInput, touchPreferred } from "./ui/input.ts";

const find = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = find<HTMLCanvasElement>("scene"), loading = find("loading");
fillTitle(find("opening-title"));
const progress = find("progress"), hud = find("hud"), pauseMenu = find("pause"), sandbox = find("sandbox");
const caption = find("era-caption"), crosshair = find("crosshair"), perf = find("performance"), touch = find("touch");
const switchEra = find<HTMLButtonElement>("switch-era");
const noteForm = find<HTMLFormElement>("note-form"), note = find<HTMLTextAreaElement>("note");
const marks = find<HTMLTextAreaElement>("marks"), markStatus = find("mark-status");
const audio = cityAudio();
const params = new URLSearchParams(location.search);
const mode = params.has("gallery") ? "gallery" : params.has("city") ? "city" : "block";
const afterRain = { hour: 16.6, rain: 0, wetness: .42 };
const rainyNight = { hour: 22, rain: 1, wetness: 1 };
const initialLighting = mode === "block" ? afterRain : mode === "city" ? { hour: 22, rain: 1 } : { hour: 17.5, rain: 0 };
const tune: Tune = { hour: initialLighting.hour, rain: initialLighting.rain, fog: 1, bounce: 1, exposure: 1, view: "final" };
const seedParam = params.get("seed");
const galleryPanel = find("gallery"), galleryStatus = find("gallery-status"), gallerySelect = find<HTMLSelectElement>("gallery-asset");
const opening = find("opening"), walkIn = find<HTMLButtonElement>("walk-in"), notice = find("notice");
const menu = find("arrival-menu"), streetLine = streetText(find("street-line"));
const hintText = ["Click to look around", "WASD to move", "Right mouse to aim", ""] as const;
type CinemaCamera = NonNullable<Extract<ToSim, {type: "cinemaCamera"}>["pose"]>;
type Arrival = "loading" | "matching" | "title" | "menu" | "entering" | "live";
const arrivalStart = performance.now();
let arrival: Arrival = "loading", arrivalAt = arrivalStart, noticeTimer = 0, loadAside = 0;
let renderPaused: boolean | undefined;
const cinema: CinemaCamera = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, fov: .87266 };
const cinemaMessage: Extract<ToSim, {type: "cinemaCamera"}> = { type: "cinemaCamera", pose: cinema };
let playerCamera: CinemaCamera | undefined;
let blendFrom: CinemaCamera | undefined, blendTo: CinemaCamera | undefined, blendDuration = 0, blendAt = 0;
let arrivalSound = false, enterWhenReady = false, openToolsOnEntry = false;
let hintStage = 0, lastProgress = 0;
const stills = document.querySelectorAll<HTMLElement>(".arrival-still");
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
let galleryIndex = 0, exhibits: Exhibit[] = [], pendingGallery = 0, barkTimer = 0, lastBark = -Infinity, lastBarkLine = "";
const seed = seedParam === null ? 1 : Number(seedParam) >>> 0;
let performanceMode: PerformanceMode = "smooth";
let quality: Quality = "high", ready = false, paused = false, failed = false;
let starting = false, presenting = false, reviewing = false;
let packWork: Promise<void> | undefined, clipWork: Promise<void> | undefined;
let scenePacksLoaded = false;
let packDone: ((installed: boolean) => void) | undefined;
let playStarted: (() => void) | undefined;
const untilPlay = new Promise<void>((resolve) => { playStarted = resolve; });
let manifest: PackManifest | undefined;
const acknowledgedMeshes = new Set<number>();
const receivedChunks = new Map<string, number>();
let catalogRevision = 0, placedMeshCount = -1, reviewCatalog = 0;
let planned: Awaited<ReturnType<typeof fetchPlanned>> = [];
let clipsLoaded = false;
let renderReady = false, simReady = false, renderProgress = 0;
let spawn: [number, number, number, number] | undefined;
let era: number = ERA.PRESENT, captionTimer = 0, lastPoll = 0, lastAudioSeq = 0, lastAudioTick = 0;
let lastWidth = 0, lastHeight = 0, lastFocusX = Infinity, lastFocusZ = Infinity;
let render: Worker | undefined, sim: Worker | undefined, stream: Worker | undefined;
let pendingMark: ReturnType<typeof markState> | undefined;
let savedMarks: string[] = [];
try {
  const saved: unknown = JSON.parse(localStorage.getItem("kade-marks") ?? "[]");
  if (Array.isArray(saved)) savedMarks = saved.filter((item): item is string => typeof item === "string");
} catch { /* The marks remain usable in memory if storage is unavailable. */ }

const canShare = crossOriginIsolated && typeof SharedArrayBuffer !== "undefined";
const snapshotBuffer = canShare ? new SharedArrayBuffer(SNAP_BYTES) : new ArrayBuffer(SNAP_BYTES);
const inputBuffer = canShare ? new SharedArrayBuffer(INPUT_WORDS * 4) : new ArrayBuffer(INPUT_WORDS * 4);
const statsBuffer = canShare ? new SharedArrayBuffer(STATS_WORDS * 4) : new ArrayBuffer(STATS_WORDS * 4);
const snapF = new Float32Array(snapshotBuffer), snapU = new Uint32Array(snapshotBuffer);
const snapControl = new Int32Array(snapshotBuffer, 0, SNAP_CONTROL_WORDS);
const inputWords = new Int32Array(inputBuffer), statsWords = new Float32Array(statsBuffer);
const crowd = find<HTMLInputElement>("crowd");
inputWords[IN.CROWD] = crowd.valueAsNumber;

function sendRender(message: ToRender, transfer?: Transferable[]): void {
  if (transfer) render?.postMessage(message, transfer);
  else render?.postMessage(message);
}
function sendSim(message: ToSim, transfer?: Transferable[]): void {
  if (transfer) sim?.postMessage(message, transfer);
  else sim?.postMessage(message);
}
function sendStream(message: ToStream): void { stream?.postMessage(message); }
function active(): boolean { return ready && arrival === "live" && !paused && !failed && !document.hidden && sandbox.hidden === true && !reviewing; }

function syncControls(): void {
  streetLine.hint(active() && mode === "block" && !touchPreferred() ? hintText[hintStage] : "");
  touch.hidden = !active() || !touchPreferred();
}

/** Reading GPU times costs frames, so only the F3 display and tests ask for it. */
function gpuTiming(enabled: boolean): void { sendRender({ type: "gpuTiming", enabled }); }
let looksImmediate = true, looksInstant = false;
function syncLooks(): void {
  const next = (arrival !== "live" && arrival !== "entering") || reviewing || paused;
  if (next === looksImmediate && reviewing === looksInstant) return;
  looksImmediate = next;
  looksInstant = reviewing;
  sendRender({ type: "lookChanges", immediate: next, instant: reviewing });
}
function syncPause(): void {
  syncLooks();
  sendSim({ type: "pause", paused: paused || reviewing || document.hidden });
  const nextRenderPause = paused || document.hidden;
  if (nextRenderPause !== renderPaused) {
    renderPaused = nextRenderPause;
    sendRender({ type: "pause", paused: nextRenderPause });
  }
  audio.setPlaying((ready || arrivalSound) && !paused && !document.hidden && !failed);
  if (!active()) {
    controls.clear();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    crosshair.hidden = true;
  }
  syncControls();
}

function setPaused(value: boolean): void {
  if (!ready || failed) return;
  paused = value;
  pauseMenu.hidden = !value;
  syncPause();
  if (value) find("resume").focus();
}

function setSandbox(value: boolean): void {
  if (!ready || failed) return;
  sandbox.hidden = !value;
  syncPause();
  if (value) find("close-sandbox").focus();
  else canvas.focus();
}

function shortcut(code: string): boolean {
  if (!ready || failed) return false;
  switch (code) {
    case "Escape": case "pause":
      if (reviewing) endReview();
      else if (!sandbox.hidden && !paused) setSandbox(false);
      else setPaused(!paused);
      return true;
    case "Backquote": case "sandbox":
      if (!paused) setSandbox(sandbox.hidden === true);
      return true;
    case "F3": case "stats":
      perf.hidden = !perf.hidden;
      gpuTiming(!perf.hidden);
      return true;
    case "switch":
      if (mode === "city") return false;
      showCaption("2226 returns after the block is approved", true);
      return true;
    case "KeyM": case "mark":
      if (!paused) markProblem();
      return true;
    default: return false;
  }
}

let hadLock = false;
function lockChanged(): void {
  const locked = document.pointerLockElement === canvas;
  if (hadLock && !locked && active()) {
    showNotice("Look control released.");
    setPaused(true);
  }
  hadLock = locked;
  syncControls();
}

const controls = connectInput(inputWords, canvas, active, shortcut, lockChanged);

function latestOffset(): number {
  const slot = Atomics.load(snapControl, SNAP_CONTROL.LATEST);
  return SNAP_CONTROL_WORDS + Math.max(0, Math.min(SNAP_SLOTS - 1, slot)) * SNAP_WORDS;
}
function stats() {
  return {
    fps: statsWords[S.FPS], cpuMs: statsWords[S.CPU_MS], gpuMs: statsWords[S.GPU_MS],
    renderScale: statsWords[S.RENDER_SCALE], instances: statsWords[S.INSTANCES], visible: statsWords[S.VISIBLE],
    lights: statsWords[S.LIGHTS], simMs: statsWords[S.SIM_MS], people: statsWords[S.PEOPLE], frameP99: statsWords[S.FRAME_P99],
  };
}
function snapshot() {
  if (!Atomics.load(snapControl, SNAP_CONTROL.SEQ)) return null;
  const o = latestOffset();
  return {
    tick: snapU[o + H.TICK], count: snapU[o + H.COUNT], time: snapF[o + H.TIME],
    era: snapU[o + H.ERA], eraBlend: snapF[o + H.ERA_BLEND],
    player: { x: snapF[o + H.PLAYER_POS], y: snapF[o + H.PLAYER_POS + 1], z: snapF[o + H.PLAYER_POS + 2], yaw: snapF[o + H.PLAYER_YAW] },
    camera: {
      x: snapF[o + H.CAM_POS], y: snapF[o + H.CAM_POS + 1], z: snapF[o + H.CAM_POS + 2],
      yaw: snapF[o + H.CAM_YAW], pitch: snapF[o + H.CAM_PITCH], fov: snapF[o + H.CAM_FOV],
    },
    stepMs: snapF[o + H.STEP_MS], people: snapU[o + H.PEOPLE], bodies: snapU[o + H.BODIES], ragdolls: snapU[o + H.RAGDOLLS],
  };
}
Object.assign(globalThis, {
  kade: {
    stats, snapshot, shot, endReview, gpuTiming,
    ...(params.has("street-review") && mode === "block" ? { streetView } : {}),
    look: controls.look, move: controls.move,
    press(name: string) {
      const action = name.toLowerCase();
      controls.press(({ q: "switch", tab: "switch", v: "fly", space: "jump", f: "shove", r: "ragdoll", esc: "pause", m: "mark", f3: "stats", "`": "sandbox" } as Record<string, string>)[action] ?? action);
    },
  },
});

function endReview(): void {
  if (!reviewing) return;
  reviewing = false;
  document.body.classList.remove("reviewing");
  sendSim({ type: "endReview" });
  syncPause();
}

async function shot(index: number): Promise<NonNullable<ReturnType<typeof snapshot>>> {
  if (!ready || !spawn || failed) throw new Error("The district is still loading.");
  if (arrival !== "live") completeHandoff(false);
  if (mode !== "city") {
    reviewing = true;
    syncPause();
    try {
      await Promise.all([packWork, clipWork]);
      if (!reviewCatalog && manifest) reviewCatalog = publishCatalog(false);
      await waitForCatalog(reviewCatalog);
      const { hour, rain, ...pose } = blockReviewPose(index);
      lighting({ hour, rain, wetness: rain ? rainyNight.wetness : afterRain.wetness });
      return await aimReview(pose);
    } catch (cause) {
      endReview();
      throw cause;
    }
  }
  return aimReview(reviewPose(index, seed, spawn));
}

async function streetView(x: number, z: number, bearing: number, night: boolean) {
  if (![x, z, bearing].every(Number.isFinite)) throw new RangeError("Street camera coordinates must be finite.");
  if (!reviewing || !reviewCatalog) await shot(1);
  const yaw = bearing * Math.PI / 180;
  const y = 1.58;
  lighting(night ? rainyNight : afterRain);
  return aimReview({ ...setCamera([x, y, z], [x - Math.sin(yaw), y, z - Math.cos(yaw)]), era: ERA.PRESENT });
}

async function aimReview(pose: Omit<Extract<ToSim, {type: "reviewShot"}>, "type">): Promise<NonNullable<ReturnType<typeof snapshot>>> {
  reviewing = true;
  document.body.classList.add("reviewing");
  syncPause();
  const seq = Atomics.load(snapControl, SNAP_CONTROL.SEQ);
  sendStream({ type: "focus", x: pose.x, z: pose.z });
  sendSim({ type: "reviewShot", ...pose });
  const deadline = performance.now() + 3000;
  while (!failed && reviewing && performance.now() < deadline) {
    const state = snapshot();
    if (state && Atomics.load(snapControl, SNAP_CONTROL.SEQ) !== seq
        && state.era === pose.era && Math.abs(state.eraBlend - (pose.era === ERA.FUTURE ? 1 : 0)) < .01
        && Math.hypot(state.camera.x - pose.x, state.camera.y - pose.y, state.camera.z - pose.z) < .05
        && Math.abs(state.camera.pitch - pose.pitch) < .03
        && Math.cos(state.camera.yaw - pose.yaw) > .999) return state;
    await new Promise<void>((resolve) => window.setTimeout(resolve, 20));
  }
  endReview();
  throw new Error("The simulation did not publish the requested review camera.");
}

function markState() {
  return {
    date: new Date().toISOString(), scene: mode, seed, year: era === ERA.PRESENT ? 2026 : 2226,
    snapshot: snapshot(), settings: { ...tune, quality, performanceMode, crowd: crowd.valueAsNumber }, stats: stats(),
  };
}
function markProblem(): void {
  pendingMark = markState();
  setSandbox(true);
  noteForm.hidden = false;
  markStatus.textContent = "";
  note.focus();
}
function showMarks(): void {
  marks.value = savedMarks.join("\n\n");
  marks.hidden = find("marks-label").hidden = find("copy-marks").hidden = savedMarks.length === 0;
}
showMarks();
noteForm.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!pendingMark) return;
  savedMarks.push(JSON.stringify({ note: note.value.trim(), ...pendingMark }, null, 2));
  pendingMark = undefined;
  note.value = "";
  noteForm.hidden = true;
  showMarks();
  try {
    localStorage.setItem("kade-marks", JSON.stringify(savedMarks));
    markStatus.textContent = "Mark saved.";
  } catch { markStatus.textContent = "Mark saved for this session."; }
});
find("copy-marks").onclick = async () => {
  try { await navigator.clipboard.writeText(marks.value); markStatus.textContent = "Marks copied."; }
  catch { marks.focus(); marks.select(); markStatus.textContent = "Marks selected. Use your device’s copy command."; }
};
find("mark").onclick = markProblem;
find("pause-button").onclick = () => setPaused(true);
find("close-sandbox").onclick = () => { setSandbox(false); controls.capture(); };
find("resume").onclick = () => { setPaused(false); controls.capture(); };
switchEra.onclick = () => controls.press("switch");
find("retry").onclick = () => location.reload();
walkIn.onclick = () => chooseEntry(false);
find("menu-sandbox").onclick = () => chooseEntry(true);
find("menu-settings").onclick = () => { armSound(); setPaused(true); };
for (const [index, id] of [[0, "walk-in"], [1, "menu-sandbox"], [2, "menu-settings"]] as const) {
  const item = find(id);
  item.addEventListener("pointerenter", () => previewMenu(index));
  item.addEventListener("focus", () => previewMenu(index));
}
document.addEventListener("keydown", (e) => {
  if (mode !== "block" || arrival === "live" || paused || failed || e.repeat || ["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
  if ((e.key === "Enter" || e.key === " ") && e.target instanceof HTMLButtonElement) return;
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault();
  e.stopPropagation();
  chooseEntry(false);
}, { capture: true });
document.addEventListener("pointerdown", (e) => {
  if (mode !== "block" || arrival === "live" || paused || failed || e.target instanceof Element && e.target.closest("button,select,a,input")) return;
  chooseEntry(false);
}, { capture: true });
const credits = find("credits");
find("bill-credits").append(credits.cloneNode(true));
(find("bill-credits").firstElementChild as HTMLElement).removeAttribute("id");
for (const key of ["crowd", "hour", "rain", "fog", "bounce", "exposure"] as const) {
  const slider = find<HTMLInputElement>(key);
  if (key === "hour" || key === "rain") {
    slider.value = String(tune[key]);
    find(key + "-value").textContent = slider.value;
  }
  slider.oninput = () => {
    const value = slider.valueAsNumber;
    find(key + "-value").textContent = String(value);
    if (key === "crowd") Atomics.store(inputWords, IN.CROWD, value);
    else {
      tune[key] = value;
      sendRender({ type: "tune", tune: { [key]: value } });
      if (key === "rain") audio.setRain(value);
    }
  };
}
function lighting(preset: Pick<Tune, "hour" | "rain" | "wetness">): void {
  const { hour, rain } = preset;
  tune.hour = hour;
  tune.rain = rain;
  for (const key of ["hour", "rain"] as const) {
    find<HTMLInputElement>(key).value = String(tune[key]);
    find(key + "-value").textContent = String(tune[key]);
  }
  audio.setRain(rain);
  sendRender({ type: "tune", tune: preset });
}
find("late-sun").onclick = find("gallery-day").onclick = () => lighting(afterRain);
find("dry").onclick = () => lighting({ hour: afterRain.hour, rain: 0, wetness: 0 });
find("rainy-night").onclick = find("gallery-night").onclick = () => lighting(rainyNight);

function showNotice(message: string): void {
  notice.textContent = message;
  notice.hidden = false;
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => { notice.hidden = true; }, 3400);
}

function showCaption(message: string, notice = false): void {
  caption.textContent = message;
  caption.classList.toggle("notice", notice);
  caption.hidden = false;
  window.clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => { caption.hidden = true; }, 2450);
}

function updateGallery(): void {
  if (mode !== "gallery") return;
  const current = exhibits[galleryIndex]?.name;
  exhibits = exhibitList(planned, manifest?.catalog ?? []);
  const options = document.createDocumentFragment();
  for (const exhibit of exhibits) options.append(new Option(exhibit.name, exhibit.name));
  gallerySelect.replaceChildren(options);
  galleryIndex = Math.max(0, exhibits.findIndex((entry) => entry.name === current));
  gallerySelect.selectedIndex = galleryIndex;
  showGalleryStatus();
}

function showGalleryStatus(): void {
  const exhibit = exhibits[galleryIndex];
  galleryStatus.textContent = exhibit
    ? (exhibit.id !== undefined && acknowledgedMeshes.has(exhibit.id) ? "Drawable" : "Layout stand-in · awaiting pack")
    : "No catalogue entries";
}

async function selectExhibit(index: number): Promise<void> {
  if (!ready || exhibits.length === 0) return;
  galleryIndex = (index + exhibits.length) % exhibits.length;
  gallerySelect.selectedIndex = galleryIndex;
  showGalleryStatus();
  const ticket = ++pendingGallery;
  const x = exhibitX(galleryIndex), cx = Math.floor(x / CHUNK_SIZE);
  sendStream({ type: "focus", x, z: 26 });
  const deadline = performance.now() + 1800;
  while (!receivedChunks.has(cx + ",0") && performance.now() < deadline && pendingGallery === ticket) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
  }
  if (pendingGallery !== ticket) return;
  const exhibit = exhibits[galleryIndex];
  const height = Math.min(24, exhibit.max[1] - exhibit.min[1]);
  const width = Math.min(25, exhibit.max[0] - exhibit.min[0]);
  const depth = Math.min(20, exhibit.max[2] - exhibit.min[2]);
  const frameWidth = width + 1.25;
  const horizontal = Math.tan(25 * Math.PI / 180) * innerWidth / innerHeight;
  const portrait = innerWidth <= 500;
  const distance = depth * .5 + Math.max(3.2, frameWidth * .56 / horizontal, height * 1.22);
  const z = 26 - distance * (portrait ? 1.32 : 1);
  const y = Math.max(1.45, height * .48);
  const target = Math.max(.45, height * (portrait ? .38 : .48));
  try {
    await aimReview({ x: x - .54, y, z, yaw: Math.PI, pitch: Math.atan2(target - y, 26 - z), era: ERA.PRESENT });
  } catch (cause) { if (!failed) galleryStatus.textContent = String(cause); }
}

gallerySelect.onchange = () => { void selectExhibit(gallerySelect.selectedIndex); };
find("gallery-previous").onclick = () => { void selectExhibit(galleryIndex - 1); };
find("gallery-next").onclick = () => { void selectExhibit(galleryIndex + 1); };

const view = find<HTMLSelectElement>("view");
view.onchange = () => {
  tune.view = view.value as Tune["view"];
  sendRender({ type: "tune", tune: { view: tune.view } });
};
const qualitySelect = find<HTMLSelectElement>("quality");
qualitySelect.onchange = () => {
  quality = qualitySelect.value as Quality;
  sendRender({ type: "quality", quality });
  resize();
};
const performanceSelect = find<HTMLSelectElement>("performance-mode");
const performancePreference = "kade-performance-mode";
try {
  if (localStorage.getItem(performancePreference) === "cinematic") performanceMode = "cinematic";
} catch { /* The default is usable with storage disabled. */ }
performanceSelect.value = performanceMode;
performanceSelect.onchange = () => {
  performanceMode = performanceSelect.value === "cinematic" ? "cinematic" : "smooth";
  try { localStorage.setItem(performancePreference, performanceMode); }
  catch { /* The choice still applies to this session. */ }
  sendRender({ type: "performanceMode", mode: performanceMode });
};
if (mode !== "block") document.addEventListener("pointerdown", audio.start, { once: true });
document.addEventListener("visibilitychange", () => {
  syncPause();
  if (!document.hidden && ready) {
    showNotice("Picked up where you left off.");
    if (!clipsLoaded) void loadClips();
  }
});
window.addEventListener("gamepadconnected", () => showNotice("Controller connected."));
window.addEventListener("gamepaddisconnected", () => showNotice("Controller disconnected."));
window.addEventListener("resize", resize);
window.addEventListener("offline", () => {
  if (!ready) fatal("The connection went out before the block could load.");
  else showNotice("Connection lost. The street is still here.");
});

function dimensions(): [number, number] {
  const budget = quality === "high" ? 1920 * 1080 : quality === "medium" ? 1600 * 900 : 1280 * 720;
  const scale = Math.min(devicePixelRatio, Math.sqrt(budget / (innerWidth * innerHeight)));
  return [Math.max(2, Math.floor(innerWidth * scale)), Math.max(2, Math.floor(innerHeight * scale))];
}
function resize(): void {
  const [width, height] = dimensions();
  if (width === lastWidth && height === lastHeight) return;
  lastWidth = width;
  lastHeight = height;
  sendRender({ type: "resize", width, height });
}

function fatal(message: string): void {
  failed = true;
  window.clearInterval(loadAside);
  packDone?.(false);
  playStarted?.();
  syncPause();
  render?.terminate();
  sim?.terminate();
  stream?.terminate();
  arrival = "loading";
  loading.hidden = opening.hidden = menu.hidden = hud.hidden = true;
  streetLine.opening("");
  streetLine.dialogue("");
  document.body.classList.remove("in-opening", "live", "reviewing");
  find("fatal").hidden = false;
  const gpu = /webgpu|device|gpu|shader|pipeline/i.test(message);
  const memory = /out of memory|allocation/i.test(message);
  const offline = !navigator.onLine || /connection went out/i.test(message);
  find("fatal-title").textContent = gpu ? "Lights out" : "Street closed";
  find("fatal-message").textContent = offline ? "The connection went out before the block could load."
    : memory ? "The block ran out of memory. Try closing another tab before you come back."
    : /not support|needs WebGPU|OffscreenCanvas/i.test(message) ? "This browser can’t draw the block. Try desktop Chrome with hardware acceleration."
    : gpu ? "The graphics engine couldn't open the block." : "A file the block needs couldn't load.";
  console.error(message);
  find("retry").textContent = offline ? "Reconnect and retry" : "Try again";
}
function error(message: string, isFatal: boolean): void {
  if (isFatal) fatal(message);
  else console.warn(message);
}
function paintProgress(fraction: number): void {
  lastProgress = Math.max(lastProgress, Math.min(1, fraction));
  progress.setAttribute("aria-valuenow", String(Math.round(lastProgress * 100)));
  progress.style.setProperty("--loaded", String(lastProgress));
}
function showStill(index: number): void {
  for (let i = 0; i < stills.length; i++) stills[i].classList.toggle("shown", i === index);
}
function subtitleLine(text: string): void {
  streetLine.opening(text);
}

function advance(): void {
  if (failed || starting) return;
  paintProgress((1 + Number(simReady) + Number(!!spawn) + 2 * renderProgress) / 6);
  if (!renderReady || !simReady || !spawn) return;
  starting = true;
  if (mode !== "block") sendSim({ type: "start", x: spawn[0], y: spawn[1], z: spawn[2], yaw: spawn[3] });
  startPresenting();
  requestAnimationFrame(frame);
}

function startPresenting(): void {
  if (presenting) return;
  presenting = true;
  sendRender({ type: "performanceMode", mode: performanceMode });
  if (mode !== "block") sendRender({ type: "start" });
  packWork = loadPacks();
  clipWork = loadClips();
}

function armSound(): void {
  audio.start();
  if (arrivalSound) return;
  arrivalSound = true;
  audio.setPlaying(!paused && !document.hidden);
  // The opening sound remembers the rain before the street comes into view.
  audio.setRain(1);
  audio.beginOpening(OPENING_LINES, subtitleLine);
}

function putCinema(pose: CinemaCamera): void {
  Object.assign(cinema, pose);
  sendSim(cinemaMessage);
}
function startCameraMove(pose: CinemaCamera, duration: number): void {
  blendFrom = { ...cinema };
  blendTo = pose;
  blendDuration = reduceMotion.matches ? 1 : duration;
  blendAt = performance.now();
}

function cameraOpening(now: number, offset: number): void {
  if (mode !== "block" || arrival === "live" || paused) return;
  if (arrival === "matching") {
    const age = now - arrivalStart;
    if (enterWhenReady || age >= 4200) showStill(2);
    const settled = now - arrivalAt >= 370 && statsWords[S.FPS] > 0 && cameraMatches(offset, cinema);
    if ((enterWhenReady || age >= 5150) && (settled || now - arrivalAt > 2700)) {
      window.clearInterval(loadAside);
      arrival = "title";
      arrivalAt = now;
      opening.hidden = false;
      if (!arrivalSound) subtitleLine("");
      document.body.classList.add("in-opening", "arrival-exit");
      window.setTimeout(() => { loading.hidden = true; }, 650);
      audio.setRain(tune.rain);
      if (enterWhenReady) beginEntering();
      else startCameraMove(OPENING_MOVE, 3980);
    }
  } else if (arrival === "title" && now - arrivalAt >= 4000) {
    arrival = "menu";
    opening.hidden = true;
    menu.hidden = false;
    previewMenu(0);
  }
  if (blendFrom && blendTo) {
    const k = Math.max(0, Math.min(1, (now - blendAt) / blendDuration));
    const t = k * k * k * (10 + k * (-15 + 6 * k));
    cinema.x = blendFrom.x + (blendTo.x - blendFrom.x) * t;
    cinema.y = blendFrom.y + (blendTo.y - blendFrom.y) * t;
    cinema.z = blendFrom.z + (blendTo.z - blendFrom.z) * t;
    const delta = blendTo.yaw - blendFrom.yaw;
    cinema.yaw = blendFrom.yaw + Math.atan2(Math.sin(delta), Math.cos(delta)) * t;
    cinema.pitch = blendFrom.pitch + (blendTo.pitch - blendFrom.pitch) * t;
    cinema.fov = blendFrom.fov + (blendTo.fov - blendFrom.fov) * t;
    sendSim(cinemaMessage);
    if (k >= 1 && (arrival !== "entering" || cameraMatches(offset, blendTo))) {
      blendFrom = blendTo = undefined;
      if (arrival === "entering") completeHandoff(true);
    }
  }
}

function cameraMatches(o: number, pose: CinemaCamera): boolean {
  return Math.hypot(snapF[o + H.CAM_POS] - pose.x, snapF[o + H.CAM_POS + 1] - pose.y, snapF[o + H.CAM_POS + 2] - pose.z) < .01
    && Math.abs(snapF[o + H.CAM_PITCH] - pose.pitch) < .00349
    && Math.cos(snapF[o + H.CAM_YAW] - pose.yaw) > .9999939;
}

function previewMenu(index: number): void {
  if (arrival !== "menu" || paused) return;
  const p = MENU_POSES[index];
  startCameraMove(p, 980);
  sendRender({ type: "lens", focus: p.focus, strength: .34, ease: .98 });
}

function chooseEntry(tools: boolean): void {
  if (mode !== "block" || arrival === "live" || arrival === "entering") return;
  armSound();
  openToolsOnEntry = tools;
  if (arrival === "loading" || arrival === "matching") enterWhenReady = true;
  else beginEntering();
}
function beginEntering(): void {
  if (!playerCamera) return;
  arrival = "entering";
  syncLooks(); // not syncPause: that would let go of the mouse the starting click has just captured
  opening.hidden = menu.hidden = true;
  startCameraMove(playerCamera, 1950);
  sendRender({ type: "lens", focus: 5, strength: 0, ease: reduceMotion.matches ? 0 : 1.65 });
}
function completeHandoff(capture: boolean): void {
  if (arrival === "live") return;
  arrival = "live";
  playStarted?.();
  playStarted = undefined;
  blendFrom = blendTo = undefined;
  document.body.classList.remove("in-opening");
  document.body.classList.add("live");
  opening.hidden = loading.hidden = menu.hidden = true;
  if (mode === "block") {
    sendSim({ type: "cinemaCamera", pose: null });
    sendRender({ type: "lens", focus: 5, strength: 0, ease: 0 });
  }
  audio.endOpening(!capture);
  audio.setRain(tune.rain);
  hud.hidden = mode === "gallery";
  canvas.focus({ preventScroll: true });
  window.clearInterval(loadAside);
  syncPause();
  if (openToolsOnEntry) setSandbox(true);
  else if (capture) controls.capture();
}

function publishCatalog(deferNear: boolean): number {
  if (!manifest || failed) return 0;
  const meshes = manifest.catalog.filter((mesh) => acknowledgedMeshes.has(mesh.id)
    && (mode === "gallery" || mesh.category !== "character"));
  if (deferNear && meshes.length === placedMeshCount) return catalogRevision;
  placedMeshCount = meshes.length;
  sendStream({ type: "assetCatalog", meshes, deferNear: deferNear && mode === "block", revision: ++catalogRevision });
  return catalogRevision;
}

async function waitForCatalog(revision: number): Promise<void> {
  if (!revision) return;
  const deadline = performance.now() + 6000;
  while (!failed) {
    if ([...receivedChunks.values()].every((received) => received >= revision)) return;
    if (performance.now() >= deadline) throw new Error("The street layout did not acknowledge the loaded pack catalogue.");
    await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
  }
}

type Pack = PackManifest["packs"][number];

async function requestWithRetry<T>(url: URL, read: (response: Response) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await fetch(url, { signal: AbortSignal.timeout(25000) });
      if (!result.ok) throw new Error(`HTTP ${result.status}`);
      return await read(result);
    } catch (cause) {
      if (attempt >= 3 || failed) throw cause;
      const backoff = 260 * 2 ** attempt;
      await new Promise<void>((resolve) => window.setTimeout(resolve, backoff * (1 + Math.random() * .5)));
    }
  }
}

async function loadGroup(packs: readonly Pack[], base: URL, lanes: number, openingGroup: boolean): Promise<void> {
  async function download(pack: Pack): Promise<ArrayBuffer | undefined> {
    try {
      return await requestWithRetry(new URL(pack.url, base), async (response) => {
        const data = await response.arrayBuffer();
        if (data.byteLength !== pack.bytes) throw new Error("Unexpected pack size");
        return data;
      });
    } catch (cause) {
      console.warn("Asset pack unavailable", pack.url, cause);
      return undefined;
    }
  }
  // Downloads run concurrently. Install in manifest order so material and
  // look recipes keep their priority and each GPU reply belongs to one pack.
  const pending = packs.slice(0, lanes).map(download);
  for (let i = 0; i < packs.length && !failed; i++) {
    const slot = i % lanes;
    const data = await pending[slot];
    if (failed) return;
    const next = packs[i + lanes];
    if (next) pending[slot] = download(next);
    if (data && await installPack(data) && !openingGroup) {
      publishCatalog(true);
      // Let the render worker present between uploads even on a warm cache.
      if (i + 1 < packs.length) await new Promise<void>((resolve) => window.setTimeout(resolve, 125));
    }
    if (openingGroup) paintProgress(.77 + .22 * (i + 1) / packs.length);
  }
}

async function loadPacks(): Promise<void> {
  const url = new URL(import.meta.env.BASE_URL + "packs/index.json", location.href);
  let rest: Pack[] = [];
  try {
    manifest = await requestWithRetry(url, async (response): Promise<PackManifest> => {
      if (!response.headers.get("content-type")?.includes("json")) throw new Error("Expected the pack manifest");
      return await response.json() as PackManifest;
    });
    updateGallery();
    const first = Number.isInteger(manifest.first) ? Math.max(0, Math.min(manifest.packs.length, manifest.first!))
      : manifest.packs.length;
    rest = manifest.packs.slice(first);
    await loadGroup(manifest.packs.slice(0, first), url, 6, true);
    await waitForCatalog(publishCatalog(false));
  } catch (cause) { console.warn("Asset catalogue unavailable", cause); }
  if (failed) return;
  scenePacksLoaded = true;
  if (mode === "block" && spawn) {
    sendSim({ type: "start", x: spawn[0], y: spawn[1], z: spawn[2], yaw: spawn[3] });
    sendRender({ type: "start" });
  }
  if (mode === "gallery" && galleryIndex === 0 && exhibits.length) void selectExhibit(0);
  if (rest.length) {
    await untilPlay;
    if (!failed) await loadGroup(rest, url, 2, false);
  }
}

function installPack(data: ArrayBuffer): Promise<boolean> {
  return new Promise((resolve) => {
    packDone = (installed) => {
      packDone = undefined;
      resolve(installed);
    };
    sendRender({ type: "assets", pack: data }, [data]);
  });
}

async function loadClips(): Promise<void> {
  if (clipsLoaded || failed) return;
  try {
    const result = await fetch(new URL("anim.kan", new URL(import.meta.env.BASE_URL, location.href)));
    if (!result.ok || result.headers.get("content-type")?.includes("text/html")) return;
    const data = await result.arrayBuffer();
    if (data.byteLength <= 8 || new TextDecoder().decode(new Uint8Array(data, 0, 4)) !== "KAN1") return;
    sendSim({ type: "clips", data }, [data]);
    clipsLoaded = true;
  } catch (cause) { console.warn("Activity clips unavailable", cause); }
}

function finishLoading(): void {
  ready = true;
  if (mode !== "block") window.clearInterval(loadAside);
  paintProgress(1);
  if (mode === "block") {
    const current = snapshot();
    playerCamera = current?.camera;
    if (!playerCamera) return;
    arrival = "matching";
    arrivalAt = performance.now();
    if (enterWhenReady || performance.now() - arrivalStart >= 4200) showStill(2);
    putCinema(OPENING_STILL);
    sendRender({ type: "lens", focus: 5.6, strength: .44, ease: 0 });
  } else {
    loading.hidden = true;
    completeHandoff(false);
  }
  if (mode === "gallery") {
    galleryPanel.hidden = false;
    void fetchPlanned().then((catalog) => {
      planned = catalog;
      updateGallery();
      if (manifest) void selectExhibit(galleryIndex);
    });
  }
}
function hideBark(): void { streetLine.dialogue(""); }
function frame(now: number): void {
  if (failed) return;
  requestAnimationFrame(frame);
  const seq = Atomics.load(snapControl, SNAP_CONTROL.SEQ);
  if (!seq) return;
  if (!ready && (mode !== "block" || scenePacksLoaded)) finishLoading();
  const o = latestOffset();
  cameraOpening(now, o);
  const aim = controls.tick();
  crosshair.hidden = !aim;
  if (active() && mode === "block") {
    const oldHint = hintStage;
    if (hintStage === 0 && document.pointerLockElement === canvas) hintStage = 1;
    if (hintStage === 1 && (Atomics.load(inputWords, IN.MOVE_X) || Atomics.load(inputWords, IN.MOVE_Y))) hintStage = 2;
    if (hintStage === 2 && aim) hintStage = 3;
    if (hintStage !== oldHint) syncControls();
  }
  const nextEra = snapU[o + H.ERA];
  if (nextEra !== era && (nextEra === ERA.PRESENT || nextEra === ERA.FUTURE)) {
    era = nextEra;
    if (mode === "city") {
      showCaption(era === ERA.PRESENT ? "2026" : "2226");
      switchEra.textContent = era === ERA.PRESENT ? "Switch to 2226" : "Switch to 2026";
    }
  }
  if (seq !== lastAudioSeq) {
    const newest = snapU[o + H.TICK];
    const oldest = Math.max(lastAudioTick + 1, newest - SNAP_SLOTS + 2);
    audio.setBlend(snapF[o + H.ERA_BLEND]);
    for (let tick = oldest; tick <= newest; tick++) {
      const slot = ((o - SNAP_CONTROL_WORDS) / SNAP_WORDS - (newest - tick) + SNAP_SLOTS) % SNAP_SLOTS;
      const header = SNAP_CONTROL_WORDS + slot * SNAP_WORDS;
      if (snapU[header + H.TICK] !== tick) continue;
      const cx = snapF[header + H.CAM_POS], cz = snapF[header + H.CAM_POS + 2], yaw = snapF[header + H.CAM_YAW];
      const count = Math.min(MAX_EVENTS, snapU[header + H.EVENT_COUNT]);
      for (let i = 0; i < count; i++) {
        const event = header + H.EVENTS + i * EVENT_WORDS;
        const dx = snapF[event + 1] - cx, dz = snapF[event + 3] - cz;
        const kind = snapU[event], value = snapF[event + 4];
        if (kind === EVENT.BARK) {
          const px = snapF[header + H.PLAYER_POS], pz = snapF[header + H.PLAYER_POS + 2];
          if (active() && !streetLine.openingActive && now - lastBark > 1900 && Math.hypot(snapF[event + 1] - px, snapF[event + 3] - pz) <= 8) {
            const variation = tick * 31 + i * 29;
            let line = bark(value, variation);
            if (line && line === lastBarkLine) line = bark(value, variation + 1);
            if (line) {
              streetLine.dialogue(line);
              lastBarkLine = line;
              lastBark = now;
              window.clearTimeout(barkTimer);
              barkTimer = window.setTimeout(hideBark, 2600);
            }
          }
        } else audio.event(kind, value, dx * Math.cos(yaw) - dz * Math.sin(yaw), Math.hypot(dx, dz));
      }
    }
    lastAudioSeq = seq;
    lastAudioTick = newest;
  }
  if (now - lastPoll < 240) return;
  lastPoll = now;
  const px = snapF[o + H.CAM_POS], pz = snapF[o + H.CAM_POS + 2];
  if (Math.hypot(px - lastFocusX, pz - lastFocusZ) > (mode === "block" ? .5 : 4)) {
    lastFocusX = px;
    lastFocusZ = pz;
    sendStream({ type: "focus", x: px, z: pz });
  }
  if (!perf.hidden) {
    const s = stats();
    perf.textContent = `${s.fps.toFixed(0)} fps   ${s.frameP99.toFixed(1)} ms p99\nCPU ${s.cpuMs.toFixed(2)}   GPU ${s.gpuMs > 0 ? s.gpuMs.toFixed(2) + " ms" : "ms: measuring"}\nSim ${snapF[o + H.STEP_MS].toFixed(2)} ms   ${snapU[o + H.PEOPLE]} people\n${s.visible}/${s.instances} instances   ${s.lights} lights\n${Math.round(s.renderScale * 100)}% render scale`;
  }
}

function boot(): void {
  if (!navigator.onLine) { fatal("The connection went out before the block could load."); return; }
  if (!navigator.gpu || typeof canvas.transferControlToOffscreen !== "function") {
    fatal("KADE needs WebGPU and OffscreenCanvas. Try a current desktop Chrome with hardware acceleration enabled.");
    return;
  }
  if (!canShare || typeof Worker === "undefined" || typeof WebAssembly === "undefined") {
    fatal("KADE needs workers and shared memory. Open it on its own page over HTTPS or localhost.");
    return;
  }
  try {
    render = new Worker(new URL("./render/worker.ts", import.meta.url), { type: "module" });
    sim = new Worker(new URL("./sim/worker.ts", import.meta.url), { type: "module" });
    stream = mode === "gallery"
      ? new Worker(new URL("./stream/gallery-worker.ts", import.meta.url), { type: "module" })
      : mode === "city"
        ? new Worker(new URL("./stream/city-worker.ts", import.meta.url), { type: "module" })
        : new Worker(new URL("./stream/block-worker.ts", import.meta.url), { type: "module" });
    render.onerror = (event) => fatal("Renderer failed to start. " + event.message);
    sim.onerror = (event) => fatal("Simulation failed to start. " + event.message);
    stream.onerror = (event) => fatal("City streaming failed to start. " + event.message);
    render.onmessage = ({ data }: MessageEvent<FromRender>) => {
      if (data.type === "error") {
        if (data.message.startsWith("Could not load asset pack:")) packDone?.(false);
        error(data.message, data.fatal);
      }
      else if (data.type === "assetMeshes") {
        for (const id of data.ids) acknowledgedMeshes.add(id);
        showGalleryStatus();
        packDone?.(true);
      } else if (data.type === "ready") { renderReady = true; renderProgress = 1; advance(); }
      else { renderProgress = Math.min(1, data.done / Math.max(1, data.total)); advance(); }
    };
    sim.onmessage = ({ data }: MessageEvent<FromSim>) => {
      if (data.type === "error") error(data.message, data.fatal);
      else { simReady = true; advance(); }
    };
    stream.onmessage = ({ data }: MessageEvent<FromStream>) => {
      switch (data.type) {
        case "ready": spawn = data.spawn; advance(); break;
        case "error": error(data.message, data.fatal); break;
        case "chunk": {
          const { cx, cz, instances, lights, colliders, nodes, edges, actors } = data.chunk;
          receivedChunks.set(cx + "," + cz, data.assetRevision ?? 0);
          sendRender({ type: "chunk", cx, cz, instances, lights, fade: data.fade }, [instances, lights]);
          const transfer: Transferable[] = [colliders, nodes, edges];
          if (actors) transfer.push(actors);
          sendSim({ type: "chunk", cx, cz, colliders, nodes, edges, actors }, transfer);
          break;
        }
        case "dropChunk": receivedChunks.delete(data.cx + "," + data.cz); sendRender(data); sendSim(data); break;
      }
    };
    const offscreen = canvas.transferControlToOffscreen();
    [lastWidth, lastHeight] = dimensions();
    sendRender({ type: "init", canvas: offscreen, width: lastWidth, height: lastHeight, snapshot: snapshotBuffer as SharedArrayBuffer, stats: statsBuffer as SharedArrayBuffer, quality }, [offscreen]);
    sendSim({ type: "init", snapshot: snapshotBuffer as SharedArrayBuffer, input: inputBuffer as SharedArrayBuffer, seed, wasmUrl: import.meta.env.BASE_URL + "sim.wasm" });
    sendStream({ type: "init", seed, radius: mode === "city" ? 3 : 1.25 });
    if (mode === "city") { crowd.value = "32"; inputWords[IN.CROWD] = 32; find("crowd-value").textContent = "32"; }
    if (mode !== "city") {
      switchEra.textContent = "2226 · Later";
      if (mode === "block") { crowd.value = "7"; inputWords[IN.CROWD] = 7; find("crowd-value").textContent = "7"; }
      if (mode === "gallery") { crowd.value = "0"; inputWords[IN.CROWD] = 0; find("crowd-value").textContent = "0"; }
    }
    lighting(initialLighting);
    advance();
  } catch (cause) { fatal(cause instanceof Error ? cause.message : String(cause)); }
}
if (mode === "block") {
  subtitleLine(OPENING_LINES[0]?.text ?? "");
  loadAside = window.setInterval(() => {
    const age = performance.now() - arrivalStart;
    if (age < 840) return;
    showStill(enterWhenReady || age >= 4200 ? 2 : Math.floor((age - 840) / 1680));
  }, 180);
} else subtitleLine("");
boot();
