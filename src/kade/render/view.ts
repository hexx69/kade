// The one door to drawing. The game hands over a world and a blend between two steps; nothing here changes the world.
import * as THREE from "three/webgpu";
import cameraData from "../data/camera.json" with { type: "json" };
import cinemaData from "../data/cinema.json" with { type: "json" };
import quality from "../data/quality.json" with { type: "json" };
import { pose } from "../camera.ts";
import { set, v, type V } from "../physics.ts";
import type { World } from "../world.ts";
import { captureDevice, presenter } from "./capture.ts";
import { composite } from "./composite.ts";
import { palette } from "./materials.ts";
import { level, standIn } from "./scene.ts";

export type View = Awaited<ReturnType<typeof createView>>;
export async function createView(world: World, capture = false) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, powerPreference: "high-performance", device: capture ? await captureDevice() : undefined });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  await renderer.init();
  renderer.info.autoReset = false;
  const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL";

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(cameraData.fov, 1, cameraData.near, cameraData.far);
  const sun = new THREE.DirectionalLight(0xffffff, Math.PI);
  sun.position.set(-.45, .76, .47).normalize().multiplyScalar(100); sun.castShadow = true;
  // One map over the whole terrace; a second far map comes with larger areas.
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 20, far: 200 });
  sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize); sun.shadow.bias = -.0003; sun.shadow.normalBias = .04;
  scene.add(sun, sun.target);

  const M = palette();
  scene.add(...level(world.solids, world.area.tile, M));
  const sea = new THREE.Mesh(new THREE.CircleGeometry(1500, 48).rotateX(-Math.PI / 2), M.sea); sea.position.y = -1.2;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), M.sky);
  scene.add(sea, sky);
  const figures = world.heroes.map((h) => standIn(h.height, h.radius, M[h.name], M.skin));
  scene.add(...figures);

  const pipe = composite(renderer, scene, camera, quality.samples);
  const photo = capture && backend === "WebGPU" ? presenter(renderer) : null;
  const shot = { yaw: 0, pitch: 0, pivot: v(), shoulder: 0, arm: 0, lift: 0, tilt: 0 }, from = v(), at = v(), size = new THREE.Vector2();
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const mixPoint = (out: V, a: V, b: V, k: number) => set(out, lerp(a.x, b.x, k), lerp(a.y, b.y, k), lerp(a.z, b.z, k));

  return {
    canvas: (photo?.canvas ?? renderer.domElement) as HTMLCanvasElement, backend,
    resize(width: number, height: number, ratio: number) {
      renderer.setPixelRatio(ratio); renderer.setSize(width, height);
      camera.aspect = width / height; camera.updateProjectionMatrix();
    },
    draw(w: World, k: number) {
      const c = w.camera, p = c.prev;
      shot.pivot.x = lerp(p.pivot.x, c.pivot.x, k); shot.pivot.y = lerp(p.pivot.y, c.pivot.y, k); shot.pivot.z = lerp(p.pivot.z, c.pivot.z, k);
      shot.yaw = lerp(p.yaw, c.yaw, k); shot.pitch = lerp(p.pitch, c.pitch, k); shot.shoulder = lerp(p.shoulder, c.shoulder, k);
      shot.arm = lerp(p.arm, c.arm, k); shot.lift = lerp(p.lift, c.lift, k); shot.tilt = lerp(p.tilt, c.tilt, k);
      pose(from, at, shot);
      let fov = cameraData.fov;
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
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      camera.position.set(from.x, from.y, from.z); camera.lookAt(at.x, at.y, at.z); sky.position.copy(camera.position);
      for (let i = 0; i < figures.length; i++) {
        const h = w.heroes[i], f = figures[i];
        f.position.set(lerp(h.prev.x, h.pos.x, k), lerp(h.prev.y, h.pos.y, k), lerp(h.prev.z, h.pos.z, k));
        f.rotation.y = h.prevYaw + Math.atan2(Math.sin(h.yaw - h.prevYaw), Math.cos(h.yaw - h.prevYaw)) * k;
        // Right over or inside his head there is nothing to show of him but the inside of it.
        const near = Math.hypot(from.x - f.position.x, from.z - f.position.z), over = from.y - f.position.y - h.height;
        f.visible = i !== w.active || near > (f.visible ? .5 : .6) || over > .6;
      }
      if (photo) return photo.render(pipe);
      renderer.info.reset();
      pipe.render();
    },
    /** Compiles every material before Play, including the ones not yet on screen. */
    async compile() { await renderer.compileAsync(scene, camera); },
    stats(out: { width: number; height: number; draws: number; triangles: number }) {
      renderer.getDrawingBufferSize(size);
      out.width = size.x; out.height = size.y; out.draws = renderer.info.render.drawCalls; out.triangles = renderer.info.render.triangles;
      return out;
    },
  };
}
