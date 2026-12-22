// @ts-nocheck
// Walking, getting into a car and driving it. Knows nothing about the place: the place says what is solid.
import * as THREE from "three/webgpu";
import { sound } from "./car.ts";

export function play({ renderer, camera, cars, hint, solid, ground, eye = 1.62, start, help }) {
  hint.style.whiteSpace = "pre";
  const keys = new Set(), vel = new THREE.Vector3(), aim = new THREE.Vector3(), look = new THREE.Vector3();
  let yaw = 0, pitch = 0, drive = null, snd = null, live = false, talked = "";
  const say = (t) => { if (talked !== t) { talked = t; hint.textContent = t; hint.style.opacity = t ? "1" : "0"; } };
  const inCar = (c, x, z, side, end) => { const dx = x - c.root.position.x, dz = z - c.root.position.z, s = Math.sin(c.yaw), k = Math.cos(c.yaw); return Math.abs(dx * k - dz * s) < c.width / 2 + side && Math.abs(dx * s + dz * k) < c.length / 2 + end; };
  const hitsCar = (x, z, gap, not) => { for (const c of cars) if (c !== not && inCar(c, x, z, gap - .1, gap)) return true; return false; };
  for (const c of cars) { c.ground = ground; c.solid = (x, z) => solid(x, z, .1) || hitsCar(x, z, 0, c); }
  const near = () => { let b = null, d = 1e9; for (const c of cars) { const q = c.root.position.distanceTo(camera.position); if (inCar(c, camera.position.x, camera.position.z, 1.3, .8) && q < d) { d = q; b = c; } } return b; };
  const place = (p, to) => { camera.position.set(...p); camera.lookAt(...to); const e = new THREE.Euler().setFromQuaternion(camera.quaternion, "YXZ"); yaw = e.y; pitch = e.x; };
  place(...start);
  function use() {
    const p = camera.position;
    if (!drive) { const c = near(); if (c) { drive = c; snd?.bump(.6); } return; }
    if (Math.abs(drive.v) > 2) return;
    const q = drive.root.position, c = Math.cos(drive.yaw), s = Math.sin(drive.yaw), side = drive.width / 2 + .6;
    for (const k of [side, -side]) { const x = q.x + c * k, z = q.z - s * k; if (!solid(x, z, .3) || k < 0) { p.set(x, ground(x, z) + eye, z); break; } }
    drive.v = 0; yaw = drive.yaw + Math.PI * .75; pitch = -.08; drive = null; snd?.bump(.5); camera.fov = 50; camera.updateProjectionMatrix();
  }
  addEventListener("keydown", (e) => { keys.add(e.code); if (!e.repeat && (e.code === "KeyE" || e.code === "KeyF")) use(); });
  addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
  renderer.domElement.onclick = () => { live = true; snd ??= sound(); renderer.domElement.requestPointerLock?.()?.catch?.(() => {}); };
  addEventListener("mousemove", (e) => { if (document.pointerLockElement) { yaw -= e.movementX * .002; pitch = Math.max(-1.25, Math.min(1.25, pitch - e.movementY * .002)); } });
  const on = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0);
  say(help);
  function step(dt, now) {
    const f = on("KeyW", "ArrowUp") - on("KeyS", "ArrowDown"), s = on("KeyD", "ArrowRight") - on("KeyA", "ArrowLeft");
    for (const c of cars) if (c === drive || Math.abs(c.v) > .01) c.update(dt, c === drive ? f * .75 : 0, c === drive ? -s : 0, c === drive && keys.has("Space"), c === drive);
    snd?.set(drive ?? cars[0], !!drive, 0, now / 1000);
    if (drive) {
      const q = drive.root.position, v = Math.abs(drive.v), back = drive.length * .5 + 3 + v * .03;
      aim.set(q.x - Math.sin(drive.yaw) * back, q.y + 1.55, q.z - Math.cos(drive.yaw) * back);
      for (let i = 0; i < 14 && solid(aim.x, aim.z, .35); i++) aim.set(aim.x + (q.x - aim.x) * .1, aim.y + .07, aim.z + (q.z - aim.z) * .1);
      camera.position.lerp(aim, 1 - Math.exp(-dt * 6.5)); look.set(q.x + Math.sin(drive.yaw) * 3.5, q.y + .85, q.z + Math.cos(drive.yaw) * 3.5); camera.lookAt(look);
      const fov = 50 + v * .5; if (Math.abs(camera.fov - fov) > .05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
      say(v < 1 ? "W A S D  drive      Space  brake      E  get out" : Math.round(v * 3.6) + " km/h"); return;
    }
    if (!live && !keys.size) return;
    const p = camera.position, speed = keys.has("ShiftLeft") ? 4 : 1.7, l = Math.hypot(f, s) || 1, k = Math.min(1, dt * 9);
    vel.x += ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / l * speed - vel.x) * k; vel.z += ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / l * speed - vel.z) * k;
    const nx = p.x + vel.x * dt, nz = p.z + vel.z * dt;
    if (!solid(nx, p.z, .35) && !hitsCar(nx, p.z, .28)) p.x = nx; if (!solid(p.x, nz, .35) && !hitsCar(p.x, nz, .28)) p.z = nz;
    p.y += (ground(p.x, p.z) + eye + Math.sin(now * .0095) * .014 * Math.min(1, Math.hypot(vel.x, vel.z)) - p.y) * Math.min(1, dt * 7);
    camera.rotation.set(pitch, yaw, 0, "YXZ"); say(near() ? "E  get in" : "");
  }
  return { step, use, keys, place, get driving() { return drive; } };
}
