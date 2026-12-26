import { createStoryProps } from "./story.ts";
// The one door to drawing. The game hands over a world and a blend between two steps; nothing here changes the world.
import * as THREE from "three/webgpu";
import { belowSky } from "./below.ts";
import { SEA, waveHeight } from "../swell.ts";
import cameraData from "../data/camera.json" with { type: "json" };
import cinemaData from "../data/cinema.json" with { type: "json" };
import quality from "../data/quality.json" with { type: "json" };
import { pose, swimPose } from "../camera.ts";
import { DETAIL, LOOK, type Look } from "../look.ts";
import type { Loading } from "../loading.ts";
import { STEP } from "../loop.ts";
import { set, v, type V } from "../physics.ts";
import type { World } from "../world.ts";
import { createCrabModel } from "./crab.ts";
import { captureDevice, presenter } from "./capture.ts";
import { createAttention, createLens } from "../attention.ts";
import { composite } from "./composite.ts";
import { fetchAll } from "./assets.ts";
import { sky as skyInk, SUN, time, unlit } from "./materials.ts";
import { createMeadow } from "./meadow.ts";
import { fightScenery } from "./fight-fx.ts";
import { FILES, loadModels } from "./models.ts";
import { shadowCadence, SILHOUETTE_LAYER } from "./shadow.ts";
import { createBeach } from "./beach.ts";
import { createDrift, createSea, createWaterEffects } from "./sea.ts";

export type View = Awaited<ReturnType<typeof createView>>;
export type Framing = { eye: number[]; at: number[]; fov: number };
export type Presentation = { framing: Framing | null; atmosphere: number };

export async function createView(worldReady: Promise<World>, capture: boolean, loading: Loading) {
  const init = async () => {
    const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance", device: capture ? await captureDevice() : undefined });
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
    await renderer.init();
    return renderer;
  };
  const [world, files, renderer] = await Promise.all([worldReady, fetchAll(FILES, loading.assets), init()]);
  loading.stage("scene");
  renderer.info.autoReset = false;
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL";

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(cameraData.fov, 1, cameraData.near, cameraData.far);
  const sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  sun.position.set(SUN[0], SUN[1], SUN[2]).normalize().multiplyScalar(100); sun.castShadow = true;
  // One map over the whole terrace; a second far map comes with larger areas.
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 20, far: 200 });
  sun.shadow.camera.layers.enable(SILHOUETTE_LAYER);
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize); sun.shadow.bias = -.0003; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);

  sun.shadow.autoUpdate = false;
  const refreshShadow = shadowCadence();

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), skyInk());
  const submergedSky = new THREE.Mesh(sky.geometry, unlit(belowSky(), { side: THREE.BackSide, depthWrite: false }));
  submergedSky.scale.setScalar(.043);
  scene.add(submergedSky);
  const sea = createSea(world), waterEffects = createWaterEffects(world);
  scene.add(sea.mesh, waterEffects.root, createDrift(), sky);
  const [beach, meadow, [{ figures, moves }, hound, terrace, life]] = await Promise.all([
    createBeach(world, files.sand, files["boulder_01.glb"]),
    createMeadow(world, files.wheat, files.stubble),
    loadModels(renderer, world, files),
  ]);
  scene.add(beach.root, meadow.root);
  const crab = await createCrabModel(world.crab, files.crab, terrace.userData.makeCrabRoof());
  const effects = fightScenery(world.fight);
  const story = createStoryProps(world, figures, files.moves);
  scene.add(story.root);
  scene.add(life.root, terrace, hound.root, effects.root, crab.root);
  for (const f of figures) scene.add(f.root, f.mounted);
  let compiling = false, underwater = false, detail = DETAIL[LOOK.distance].range;

  const pipe = composite(renderer, scene, camera, quality.samples);
  const attend = createAttention(), glass = createLens(), chest = v();
  let seen = attend(world, 0), shot3d = "";
  const photo = capture && backend === "WebGPU" ? presenter(renderer) : null;
  const shot = { yaw: 0, pitch: 0, orbitPitch: 0, pivot: v(), shoulder: 0, arm: 0, lift: 0, tilt: 0 }, from = v(), at = v(), size = new THREE.Vector2();
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const mixPoint = (out: V, a: V, b: V, k: number) => set(out, lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));

  /** Poses the heroes for the moment between two steps. Kept apart from drawing so that tools can step the game without it. */
  const pose3d = (k: number, dt: number) => {
    seen = attend(world, dt);
    for (let i = 0; i < figures.length; i++) {
      const f = figures[i];
      if (i >= 2) f.root.visible = compiling || i - 2 < world.fight.round;
      if (i < 2 || f.root.visible) f.update(k, dt, i < 2 ? (seen.other ? seen.at : null) : world.fight.mode === "active" ? world.heroes[world.active].pos : null);
      else f.mounted.visible = false;
    }
    story.update(compiling);
    hound.update(k, dt);
    effects.update(world.fight.lock < 0 ? undefined : world.guards[world.fight.lock].pos);
  };
  return {
    figures, moves, pose: pose3d, harbourLife: capture ? life : null,
    /** For pictures: a fixed eye instead of the game's camera. */
    frame: null as null | (Framing & { crabSilhouette?: boolean }),
    /** The player's picture settings. */
    look(settings: Look) { pipe.look(settings); detail = DETAIL[settings.distance].range; },
    get underwater() { return underwater; },
    /** What the lens is doing, for tests and pictures. */
    get lens() { return { ...glass.lens, kind: seen.kind }; },
    shadows(size: number) { if (sun.shadow.mapSize.x !== size) { sun.shadow.mapSize.set(size, size); sun.shadow.needsUpdate = true; } },
    canvas: (photo?.canvas ?? renderer.domElement) as HTMLCanvasElement, backend,
    resize(width: number, height: number, ratio: number) {
      renderer.setPixelRatio(ratio); renderer.setSize(width, height);
      camera.aspect = width / height; camera.updateProjectionMatrix();
    },
    draw(w: World, k: number, dt = 0, presentation?: Presentation) {
      if ((dt > 0 || presentation) && photo && !photo.ready) return;
      pose3d(k, dt);
      const simulationTime = (w.steps + k) * STEP;
      // Menu time belongs to wind, water and light. Footprints, actors, and effects use simulation time.
      time.value = Math.max(0, simulationTime - STEP) + (presentation?.atmosphere ?? 0);
      terrace.userData.swell(time.value);
      sun.shadow.needsUpdate = refreshShadow(simulationTime, compiling || capture);
      const c = w.camera, p = c.prev;
      shot.pivot.x = lerp(p.pivot.x, c.pivot.x, k); shot.pivot.y = lerp(p.pivot.y, c.pivot.y, k); shot.pivot.z = lerp(p.pivot.z, c.pivot.z, k);
      shot.yaw = lerp(p.yaw, c.yaw, k); shot.pitch = lerp(p.pitch, c.pitch, k); shot.shoulder = lerp(p.shoulder, c.shoulder, k);
      shot.orbitPitch = lerp(p.orbitPitch, c.orbitPitch, k);
      shot.arm = lerp(p.arm, c.arm, k); shot.lift = lerp(p.lift, c.lift, k); shot.tilt = lerp(p.tilt, c.tilt, k);
      pose(from, at, shot);
      const actor = figures[w.active].root.position;
      set(chest, actor.x, actor.y + w.heroes[w.active].height * .67, actor.z);
      swimPose(from, at, c.swimView, k, chest);
      let fov = cameraData.fov;
      if (w.crab.move === "entrance") {
        const frame = Math.min(1, w.crab.time * 4, (3 - w.crab.time) * 5);
        fov += 11 * frame;
        at.y += .19 * frame;
      }
      const film = w.cinema;
      if (film.on && film.shot !== "chase") {
        // A cut copies the new shot into both steps, so nothing is ever blended across it.
        mixPoint(from, film.prevEye, film.eye, k); mixPoint(at, film.prevAt, film.at, k); fov = film.fov;
      } else if (film.back > 0) {
        // A target one metre ahead would swing wildly against the shot's, which sits on the hero.
        const far = cinemaData.shots.orbit.side;
        set(at, from.x + (at.x - from.x) * far, from.y + (at.y - from.y) * far, from.z + (at.z - from.z) * far);
        const s = film.back * film.back * (3 - 2 * film.back);
        mixPoint(from, from, film.fromEye, s); mixPoint(at, at, film.fromAt, s); fov = lerp(fov, film.fromFov, s);
      }
      if (w.fight.shake > 0) {
        const offset = .02 * Math.min(1, w.fight.shake / .15) * Math.cos(w.steps * 1.63);
        from.y += offset; at.y += offset * .25;
      }
      const framing = this.frame ?? presentation?.framing;
      if (framing) {
        set(from, framing.eye[0], framing.eye[1], framing.eye[2]);
        set(at, framing.at[0], framing.at[1], framing.at[2]);
        fov = framing.fov;
        if (!this.frame && presentation) {
          const slide = (1 - Math.cos(presentation.atmosphere * .19)) * .23;
          from.x += slide; from.z -= slide * .85;
        }
      }
      underwater = from.y < SEA + waveHeight(from.x, from.z, time.value);
      const far = underwater ? 70 : cameraData.far;
      if (camera.fov !== fov || camera.far !== far) { camera.fov = fov; camera.far = far; camera.updateProjectionMatrix(); }
      camera.position.set(from.x, from.y, from.z); camera.lookAt(at.x, at.y, at.z); sky.position.copy(camera.position);
      sky.visible = !underwater;
      submergedSky.visible = !sky.visible || compiling; submergedSky.position.copy(camera.position);
      sea.update(); waterEffects.update(camera, time.value);
      beach.update(camera, simulationTime, compiling, detail);
      meadow.update(camera, compiling, detail, simulationTime);
      for (let i = 0; i < w.heroes.length; i++) {
        const h = w.heroes[i], f = figures[i].root;
        // Right over or inside his head there is nothing to show of him but the inside of it.
        const near = Math.hypot(from.x - f.position.x, from.z - f.position.z), over = from.y - f.position.y - h.height;
        f.visible = i !== w.active || near > (f.visible ? .5 : .6) || over > .6;
        figures[i].mounted.visible = f.visible;
        figures[i].seen(Math.hypot(near, from.y - f.position.y - h.height / 2) / Math.sqrt(detail), fov);
      }
      effects.bellSight(from, w.heroes[w.active].pos, w.guards[w.fight.turn >= 0 ? w.fight.turn : w.fight.lock]?.pos);
      crab.update(k, simulationTime, camera, w.heroes[w.active].pos, compiling, capture && this.frame?.crabSilhouette);
      life.update(simulationTime, k, camera.position, compiling, camera, detail);
      hound.seen(Math.hypot(from.x - hound.root.position.x, from.y - hound.root.position.y - .5, from.z - hound.root.position.z) / Math.sqrt(detail));
      renderer.info.reset();
      // Sharp where the player looks: on his hero, or on whatever a fixed picture is aimed at.
      const hero = w.heroes[w.active], cut = (film.on ? film.shot : "") + w.active;
      // A cut of the camera is a cut of the lens too.
      if (cut !== shot3d || c.cut) { shot3d = cut; glass.cut(); }
      set(chest, hero.pos.x, hero.pos.y + hero.height * .6, hero.pos.z);
      glass.update(from, chest, seen, dt, at);
      let lens = glass.lens;
      if (framing) { const d = Math.max(.8, Math.hypot(from.x - at.x, from.y - at.y, from.z - at.z)); lens = { near: d * .9, far: d * 1.3, blur: 1, tension: 0 }; }
      if (photo) return photo.render({ render: () => pipe.render(lens, compiling) });
      pipe.render(lens, compiling);
    },
    /** Warm the actual print and shadow passes so the first step does not have to build them. */
    async compile(w: World) {
      const culled: THREE.Object3D[] = [];
      scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } });
      compiling = true;
      for (const f of figures) f.warm(true);
      hound.warm(true);
      await this.draw(w, 1);
      compiling = false;
      for (const f of figures) f.warm(false);
      hound.warm(false);
      for (const o of culled) o.frustumCulled = true;
    },
    stats(out: { width: number; height: number; draws: number; triangles: number }) {
      renderer.getDrawingBufferSize(size);
      out.width = size.x; out.height = size.y; out.draws = renderer.info.render.drawCalls; out.triangles = renderer.info.render.triangles;
      return out;
    },
  };
}
