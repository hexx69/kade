import { bellNear } from "./fight/round.ts";
import { createNotebook } from "./story/notebook.ts";
import { has, interaction, mark } from "./story/mission.ts";
// Joins the simulation, the devices and the drawing, and owns the menu.
import type { Area } from "./area.ts";
import { look as placeCamera } from "./camera.ts";
import { commands, consume } from "./commands.ts";
import terrace from "./data/terrace.json" with { type: "json" };
import { createFightHud } from "./fight/hud.ts";
import { createSound } from "./sound/index.ts";
import { createInput } from "./input.ts";
import { createLoop, STEP } from "./loop.ts";
import { createLook, QUALITY } from "./look.ts";
import type { Loading } from "./loading.ts";
import { createMenu } from "./menu.ts";
import { menuView } from "./menu-view.ts";
import { createQuality } from "./quality.ts";
import { createView, type Presentation } from "./render/view.ts";
import { load, restore, snapshot, store } from "./save.ts";
import { createStats, type Info } from "./stats.ts";
import { endCinema, step } from "./systems.ts";
import { active, createWorld, place, say } from "./world.ts";

const AUTOSAVE = 5;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export async function start(loading: Loading) {
  const query = new URLSearchParams(location.search), area = terrace as unknown as Area;
  const capture = query.has("capture"), scenicMenu = !capture || query.has("backdrop");
  const prepared = createWorld(area, !capture || !query.has("free")).then(world => {
    const fresh = snapshot(world), previous = load();
    const saved = !!previous && restore(world, previous);
    if (saved) placeCamera(world, 0);
    return { world, fresh, saved };
  });
  const view = await createView(prepared.then(({ world }) => world), capture, loading);
  const { world, fresh, saved } = await prepared;
  $("game").append(view.canvas);
  if (view.backend !== "WebGPU") { $("warn").hidden = false; $("warn").textContent = "This browser has no WebGPU. The game runs on the WebGL fallback, which is not supported: expect it to be slow."; }

  // ?res=1 holds the render size still, for pictures and comparisons.
  const fixed = Number(query.get("res")) || 0, sizes = createQuality();
  let held = 0;
  const ratio = () => fixed || held || sizes.ratio;
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const presentation: Presentation = { framing: scenicMenu ? menuView(active(world).pos) : null, atmosphere: 0 };
  let nextMenuFrame = 0;
  let stale = true;
  const resize = () => { view.resize(innerWidth, innerHeight, ratio()); stale = true; };
  addEventListener("resize", resize); resize();

  createLook((look) => {
    const quality = QUALITY[look.quality];
    view.look(look); view.shadows(quality.shadow); stale = true;
    if (held !== quality.ratio) { held = quality.ratio; resize(); }
  });
  const hud = createFightHud(world), sound = createSound(world, view.moves, $<HTMLInputElement>("fight-volume"), $<HTMLInputElement>("music-volume"), query.get("music"));
  const c = commands(), simulateStep = (c: ReturnType<typeof commands>) => { step(world, c); sound.tick(); };
  const loop = createLoop(simulateStep);
  const stats = createStats($("stats"), $("numbers"), $<HTMLTextAreaElement>("line")), info: Info = { width: 0, height: 0, draws: 0, triangles: 0 };
  const about = { backend: view.backend, dpr: devicePixelRatio, agent: navigator.userAgent };
  let playing = false, started = false, shown = "", since = 0, switches = 0, blend = 1, filming = false, last = performance.now();

  let progress = world.story.flags;
  const save = () => { if (started && (!query.has("capture") || !query.has("free"))) store(world); since = 0; };
  const play = $("play"), again = $("fresh"), menuElement = $("menu");
  const menu = createMenu({ resume: () => resume(), started: () => started });
  // True while input.read runs. It asks to resume on a pad's A too, which in the menu chooses an item instead.
  let reading = false;
  const resume = () => {
    // Esc or a pad button during loading must not start a game that is not ready.
    if (play.hidden) return;
    presentation.framing = null;
    playing = started = true; menu.close(); consume(c);
    input.lock(); sound.resume();
  };
  const pause = () => {
    playing = false; stale = true; save(); input.unlock(); c.guard = false; sound.pause(); hud(false);
    presentation.framing = scenicMenu ? menuView(active(world).pos) : null;
    presentation.atmosphere = 0;
    nextMenuFrame = 0;
    menu.pause();
  };
  // Esc is one step back: out of the controls, then back into a game that has begun.
  const esc = () => { if (bookOpen) { toggleBook(); return; } if (!reading && !menu.back() && started) resume(); };
  let bookOpen = false;
  const book = createNotebook(world, () => toggleBook());
  const toggleBook = () => {
    if (!world.story.enabled || (!playing && !bookOpen)) return false;
    bookOpen = !bookOpen;
    consume(c);
    if (bookOpen) {
      playing = false; stale = true; save(); input.unlock(); c.guard = false; sound.pause(true);
      hud(false); book.open();
    } else {
      book.close(); resume();
    }
    return true;
  };
  const input = createInput(view.canvas, { playing: () => playing, fighting: () => world.fight.mode === "active" && !active(world).water.mode, inWater: () => !!active(world).water.mode, pause, resume: esc, notebook: toggleBook, bookOpen: () => bookOpen, stats: stats.toggle, record: stats.record });
  play.addEventListener("click", resume);
  again.addEventListener("click", () => { stale = true; endCinema(world, false); restore(world, fresh); loop.reset(); menu.hints.reset(); resume(); save(); });
  addEventListener("pagehide", () => { if (playing) pause(); else { save(); sound.pause(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) return; if (playing) pause(); else sound.pause(); });

  loading.stage("shaders");
  await view.compile(world);
  await view.draw(world, 1, 0, presentation);
  menu.ready(saved);

  const card = $("quay-card"), bell = $("ring-bell");
  const use = $("story-use"), useLabel = use.querySelector("span")!;
  const strip = $("speech"), speaker = $("speaker"), spoken = $("spoken"), advance = $("speech-next");
  const showSpeech = () => {
    const d = world.speech, line = d.lines[d.line] ?? "";
    strip.hidden = !playing || !d.speaker || world.cinema.on;
    if (strip.hidden) return;
    if (speaker.textContent !== d.speaker) speaker.textContent = d.speaker;
    if (spoken.textContent !== line) spoken.textContent = line;
    advance.hidden = d.automatic;
  };

  function frame(now: number) {
    const dt = Math.max(0, (now - last) / 1000); last = now;
    const inMenu = !playing;
    reading = true; input.read(c, dt); reading = false;
    menu.pad(inMenu && !playing && !bookOpen);
    if (playing) {
      blend = loop.advance(dt, c);
      if (!fixed && !held && sizes.frame(dt)) resize();
      if (world.switches !== switches) { switches = world.switches; say(world, active(world).name === "kade" ? "Kade" : "Halvar", 1.2); save(); }
      if (world.story.flags !== progress) { progress = world.story.flags; save(); }
      if ((since += dt) >= AUTOSAVE) save();
      menu.help(world, dt);
    }
    const menuMotion = scenicMenu && !playing && !menuElement.hidden && !document.hidden && !motion.matches;
    if (menuMotion) presentation.atmosphere += Math.min(dt, .05);
    if (playing || stale || (menuMotion && now >= nextMenuFrame)) {
      view.draw(world, blend, playing ? dt : 0, presentation);
      if (!playing) nextMenuFrame = now + 1000 / 24;
      stale = false;
    }
    if (playing) sound.update(view.underwater);
    // Bars and a clear screen while the cinema films.
    const showCinema = world.cinema.on && playing;
    if (showCinema !== filming) document.body.classList.toggle("cinema", filming = showCinema);
    hud(playing);
    if (world.story.enabled && !has(world, mark.regulator)) bell.hidden = true;
    if (playing && has(world, mark.regulator) && world.fight.cleared < 3 && world.fight.mode === "quiet") bell.hidden = !bellNear(active(world).pos);
    card.hidden = !playing || world.story.card <= 0;
    showSpeech();
    const prompt = playing ? interaction(world) : "";
    use.hidden = !prompt;
    // One thing at the foot of the screen: a hint waits behind whoever is speaking.
    if (!strip.hidden) $("help").hidden = true;
    if (prompt && useLabel.textContent !== prompt) useLabel.textContent = prompt;
    if (world.notice !== shown) $("notice").textContent = shown = world.notice;
    // Only play is measured: the menu and the first compile would spoil the figures.
    if (playing) stats.frame(dt, view.stats(info), ratio(), about);
    requestAnimationFrame(frame);
  }
  last = performance.now();
  // Pictures are stepped by hand (kade.sim), so a slow software renderer is not kept busy between them.
  if (!query.has("capture") || query.has("live")) requestAnimationFrame(frame);
  // A handle for the console and for the photographs taken on the server: read the world, or put the hero somewhere.
  const put = (x: number, y: number, z: number, yaw: number) => {
    endCinema(world, false);
    place(active(world), x, y, z, yaw);
    world.camera.yaw = yaw; world.camera.cut = true; world.camera.blend = 0;
  };
  // Steps the game by hand, for pictures on a slow machine: `hands` sets the commands of each step.
  const sim = (steps: number, hands: (commands: typeof c, n: number) => void = () => {}) => {
    for (let n = 0; n < steps; n++) {
      c.moveX = c.moveY = 0; c.run = c.walk = c.dive = c.ascend = false;
      hands(c, n); simulateStep(c); consume(c); view.pose(1, STEP);
    }
    if (world.cinema.on !== filming) document.body.classList.toggle("cinema", filming = world.cinema.on);
    showSpeech();
    const picture = view.draw(world, 1);
    sound.update(view.underwater);
    return picture;
  };
  Object.assign(globalThis, { kade: { sim, world, view, put, captureAudio: query.has("capture") ? sound.capture : undefined, active: () => active(world), get playing() { return playing; } } });
}
