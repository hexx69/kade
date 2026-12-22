// @ts-nocheck
// Car Concept by the Khronos Group / Eric Chadwick, CC BY 4.0, after a CC0 model by Unity Fan. Logos hidden.
import * as THREE from "three/webgpu";
import { float, vec3, vec4, mix, smoothstep, normalView, positionViewDirection, positionLocal, modelWorldMatrix, uniform, texture, uv, Fn } from "three/tsl";
// length in metres; turn: which way the file faces; wheels, glass, hide, lens: material or part names. Makers and licences: public/yard/cars/credits.json.
export const garage = {
  concept: { file: "models/car/car.glb", length: 0, glass: /^Glass$/, hide: /Logo|Emblem|License/i, parts: true },
  roadjack: { file: "cars/roadjack.glb", length: 4.85, turn: 0, wheels: /^(Rim_generic_01|Tire)$/, glass: /^Windows$/, lens: /HeadlightLens|Taillight/, hide: /^(Shadow|LicensePlate|Emission_headlight)$/ },
  sedan71: { file: "cars/sedan71.glb", length: 5.25, turn: 0, wheels: /^M_Wheel$/, glass: /^M_Glass$/, hide: /M_Dome|M_License|badges|badge3/ },
  coupe75: { file: "cars/coupe75.glb", length: 4.29, turn: 0, wheels: /^930_(rim|tire)$/, glass: /^glass$/, lens: /refraction/, hide: /stickers|^plate$|material_0/ },
  police: { file: "cars/police.glb", length: 5.38, turn: 0, wheels: /^(wheel|brake)$/, glass: /^glass$/, lens: /roof_light_bar/, hide: /^$/ },
  polestar: { file: "cars/polestar.glb", length: 4.59, wheels: /^(Pirelli_P_Zero_Tire|Polestar1_Rim_Chrome|Brake_Disc)$/, glass: /^Polestar_1_Windows$/, lens: /Red_Glass|White_Glass/, hide: /^Logo_Plane$/ },
  vette: { file: "cars/vette.glb", length: 4.49, wheels: /^(material|Lug_Nuts|TireMaterial|Brake_Disc)$/, glass: /^Windows$/, lens: /Cover|Lens/, hide: /Emblem|^Shadow$|^License/ },
  supra: { file: "cars/supra.glb", length: 4.52, wheels: /_(BRAKES|RIM|TIRE)$/, glass: /_WINDOWS/, lens: /LIGHT_GLASS/, hide: /EMBLEM|SHADOW/ },
  kenmeri: { file: "cars/kenmeri.glb", length: 4.46, wheels: /^(Primary_Color|Secondary_Color|Tire|Brake)$/, glass: /^Windows$/, lens: /^LampCover$/, hide: /Logo|^Shadow$|^Stickers$/ },
  lincoln: { file: "cars/lincoln.glb", length: 5.84, wheels: /^Wheel$/, glass: /^Glass$/, hide: /^$/ },
  fiat126: { file: "cars/fiat126.glb", length: 3.05, wheels: /_(Rim|Tire)$/, glass: /_Windows$/, lens: /_Glass$|Brake_Lights$/, hide: /^Scene$|Shadow|Emblem|License/ },
  zuk: { file: "cars/zuk.glb", length: 4.4, hide: /^$/ },
  spitfire: { file: "cars/spitfire.glb", length: 3.73, wheels: /^(wheel_rimrim|tire)$/, glass: /_WINDOWS$/, lens: /^headglass$/, hide: /number_plate/ },
  farmtruck: { file: "cars/farmtruck.glb", length: 5.2, turn: 0, hide: /^$/, scan: true },
};
export async function loadCar(gl, base, kind = "concept") {
  const G = garage[kind], g = await gl.loadAsync(base + G.file), root = new THREE.Group(), body = new THREE.Group(), model = new THREE.Group(); model.add(g.scene); root.add(body); body.add(model);
  const glass = new THREE.MeshPhysicalNodeMaterial({ color: 0x05080a, roughness: .02, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide }), facing = normalView.dot(positionViewDirection).abs();
  glass.opacityNode = mix(float(.97), float(.46), smoothstep(0, .75, facing)); // glass seen edge-on is a mirror
  // Every other material is left exactly as its author made it: flake normal map, clear coat, metal. Repainting it is what ruined it before.
  const drop = []; model.traverse((o) => { if (!o.isMesh) return; const m = o.material, n = m.name || ""; o.castShadow = o.receiveShadow = true; if (G.hide.test(o.name) || G.hide.test(n)) { drop.push(o); return; }
    if (G.glass?.test(n)) { o.material = glass; o.castShadow = false; } else if (m.transmission > 0 || G.lens?.test(n)) { m.transmission = 0; m.transparent = true; m.opacity = Math.max(.35, m.opacity); m.depthWrite = false; }
    for (const k of ["map", "normalMap", "roughnessMap"]) if (o.material[k]) o.material[k].anisotropy = 16; }); for (const o of drop) o.removeFromParent();
  model.rotation.y = G.turn ?? 0; model.updateMatrixWorld(true); const all = new THREE.Box3().setFromObject(model), mid = all.getCenter(new THREE.Vector3());
  if (G.length) { const k = G.length / Math.max(all.max.z - all.min.z, all.max.x - all.min.x); model.scale.setScalar(k); model.position.set(-mid.x * k, -all.min.y * k, -mid.z * k); model.updateMatrixWorld(true); }
  const wheels = {}, wheel = (name, w, box) => { const c = box.getCenter(new THREE.Vector3()), steer = new THREE.Group(), spin = new THREE.Group(); steer.position.copy(c); root.add(steer); steer.add(spin); w.forEach((o) => { spin.add(o); o.position.sub(c); }); wheels[name] = { steer, spin, r: (box.max.y - box.min.y) / 2, c }; };
  if (G.parts) for (const k of ["FrontL", "FrontR", "RearL", "RearR"]) { const w = model.getObjectByName("Wheel" + k), box = new THREE.Box3().setFromObject(w), hold = new THREE.Group(); hold.attach(w); wheel(k, [hold], box); }
  else if (G.wheels) { // the four wheels come as one mesh: cut it into quarters by where each triangle lies
    const q = { FrontL: [], FrontR: [], RearL: [], RearR: [] }, boxes = {}, src = []; model.traverse((o) => { if (o.isMesh && G.wheels.test(o.material.name)) src.push(o); }); const v = new THREE.Vector3();
    for (const o of src) { const geo = o.geometry.clone().applyMatrix4(o.matrixWorld), P = geo.attributes.position, I = geo.index?.array ?? Uint32Array.from({ length: P.count }, (_, i) => i), cut = { FrontL: [], FrontR: [], RearL: [], RearR: [] };
      for (let i = 0; i < I.length; i += 3) { const x = P.getX(I[i]) + P.getX(I[i + 1]) + P.getX(I[i + 2]), z = P.getZ(I[i]) + P.getZ(I[i + 1]) + P.getZ(I[i + 2]), k = (z > 0 ? "Front" : "Rear") + (x > 0 ? "L" : "R"); cut[k].push(I[i], I[i + 1], I[i + 2]); }
      for (const k in cut) { if (!cut[k].length) continue; const part = geo.clone(); part.setIndex(cut[k]); const m = new THREE.Mesh(part, o.material); m.castShadow = m.receiveShadow = true; q[k].push(m); const b = boxes[k] ??= new THREE.Box3(); for (const i of cut[k]) b.expandByPoint(v.fromBufferAttribute(P, i)); }
      o.removeFromParent(); }
    for (const k in q) if (q[k].length) wheel(k, q[k], boxes[k]); }
  const box = new THREE.Box3().setFromObject(root), door = model.getObjectByName("BodyDoorLColor1");
  const lamp = new THREE.SpotLight(0xffe2b8, 0, 46, .52, .7, 1.4); lamp.position.set(0, .75, 2.2); lamp.target.position.set(0, .1, 14); root.add(lamp, lamp.target);
  const s = { root, body, door, wheels, lamp, v: 0, slip: 0, steer: 0, yaw: 0, roll: 0, pitch: 0, rv: 0, pv: 0, rpm: 0, y: 0, length: box.max.z - box.min.z, width: box.max.x - box.min.x };
  s.update = (dt, gas, turn, brake, inside) => {
    const top = 46; let a = gas * (gas > 0 ? 9.5 * Math.max(0, 1 - s.v / top) : (s.v > .5 ? 13 : 5 * Math.max(0, 1 + s.v / 9))); a -= Math.sign(s.v) * (.55 + s.v * s.v * .0032); if (brake) a -= Math.sign(s.v) * 11; const off = s.offroad?.(root.position.x, root.position.z) ?? false; if (off) a -= s.v * .55;
    const pv = s.v; s.v += a * dt; if (!gas && Math.abs(s.v) < .12) s.v = 0; if (brake && pv * s.v < 0) s.v = 0;
    const lim = .56 / (1 + Math.abs(s.v) * .062); s.steer += (turn * lim - s.steer) * Math.min(1, dt * 6.5); const rate = s.v * Math.tan(s.steer) / 2.75 * (brake && Math.abs(s.v) > 8 ? 1.5 : 1); s.yaw += rate * dt; s.slip += (rate * s.v * (brake ? .055 : .018) - s.slip) * Math.min(1, dt * 4);
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), nx = root.position.x + (fx * s.v - fz * s.slip) * dt, nz = root.position.z + (fz * s.v + fx * s.slip) * dt;
    let hit = false; for (const e of [-2.2, 0, 2.3]) for (const w of [-.9, .9]) if (s.solid(nx + fx * e + fz * w, nz + fz * e - fx * w)) hit = true;
    if (hit) { const k = Math.abs(s.v); s.v *= -.24; s.pv += k * .06; s.shake = Math.min(1, k / 14); } else { root.position.x = nx; root.position.z = nz; }
    const hh = (e, w) => s.ground(root.position.x + fx * e + fz * w, root.position.z + fz * e - fx * w), f = (hh(1.4, .8) + hh(1.4, -.8)) / 2, r = (hh(-1.4, .8) + hh(-1.4, -.8)) / 2, l = (hh(1.4, .8) + hh(-1.4, .8)) / 2, q = (hh(1.4, -.8) + hh(-1.4, -.8)) / 2; s.y += ((f + r) / 2 - s.y) * Math.min(1, dt * 16);
    root.position.y = s.y; root.rotation.set(-Math.atan2(f - r, 2.8), s.yaw, Math.atan2(l - q, 1.6), "YXZ");
    const acc = (s.v - pv) / Math.max(dt, .001), lat = rate * s.v; s.pv += (-s.pitch * 95 - s.pv * 11 - acc * .26) * dt; s.pitch += s.pv * dt; s.rv += (-s.roll * 95 - s.rv * 11 + lat * .42) * dt; s.roll += s.rv * dt; body.rotation.set(-s.pitch * .55, 0, s.roll * .6); body.position.y = Math.sin(performance.now() * .05) * .0012 * (inside ? 1 : 0) + (off ? Math.sin(root.position.x * 3 + root.position.z * 2.3) * .014 * Math.min(1, Math.abs(s.v) / 6) : 0);
    for (const k in wheels) { const w = wheels[k]; w.spin.rotation.x += s.v * dt / w.r; if (k[0] === "F") w.steer.rotation.y = s.steer; }
    const gears = [0, 9, 17, 26, 36, 60], v = Math.abs(s.v); let gi = 1; while (v > gears[gi] && gi < 5) gi++; const lo = gears[gi - 1], t = (v - lo * .72) / (gears[gi] - lo * .72); s.rpm += ((.16 + .84 * Math.max(0, t)) * (gas ? 1 : .82) - s.rpm) * Math.min(1, dt * 7); s.gas = gas; lamp.intensity += ((inside ? 90 : 0) - lamp.intensity) * Math.min(1, dt * 5); s.shake = (s.shake ?? 0) * Math.exp(-dt * 5); };
  return s; }
// The shadow a car has under an open sky: its real outline seen from many directions of the sky, each weighted by how bright the sky is there.
export async function skyShadow(renderer, car, bright, N = 220) {
  const W = 4.4, L = 7.6, rt = new THREE.RenderTarget(560, 960, { type: THREE.HalfFloatType, depthBuffer: true, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }), lean = uniform(new THREE.Vector2()), weight = uniform(0), old = car.root.position.clone(), yaw = car.root.rotation.y;
  const m = new THREE.NodeMaterial(); m.vertexNode = Fn(() => { const p = modelWorldMatrix.mul(vec4(positionLocal, 1)).xyz; return vec4(p.x.sub(p.y.max(0).mul(lean.x)).div(W / 2), p.z.sub(p.y.max(0).mul(lean.y)).div(L / 2), .5, 1); })();
  m.fragmentNode = vec4(vec3(weight), 1); m.side = THREE.DoubleSide; m.blending = THREE.AdditiveBlending; m.depthFunc = THREE.LessDepth; m.depthWrite = true; m.transparent = true;
  const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(), parent = car.root.parent, culled = []; car.root.position.set(0, 0, 0); car.root.rotation.y = 0; sc.add(car.root); car.root.traverse((o) => { if (o.isMesh) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } }); sc.overrideMaterial = m;
  const dirs = []; let sum = 0; for (let i = 0; i < N; i++) { const r = Math.sqrt((i + .5) / N) * .985, a = i * 2.39996, x = Math.cos(a) * r, z = Math.sin(a) * r, y = Math.sqrt(1 - r * r), c = Math.cos(yaw), s = Math.sin(yaw), w = bright(x * c + z * s, y, z * c - x * s); dirs.push([x / y, z / y, w]); sum += w; }
  const was = renderer.autoClear; renderer.setRenderTarget(rt); renderer.setClearColor(0, 1); renderer.clear(); renderer.autoClear = false;
  for (const [x, z, w] of dirs) { lean.value.set(x, z); weight.value = w / sum; renderer.clear(false, true, false); renderer.render(sc, cam); }
  renderer.setRenderTarget(null); renderer.autoClear = was; for (const [o, f] of culled) o.frustumCulled = f; car.root.position.copy(old); car.root.rotation.y = yaw; parent.add(car.root);
  const q = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, color: 0 }); const t = uv(), edge = smoothstep(0, .1, t.x).mul(smoothstep(1, .9, t.x)).mul(smoothstep(0, .06, t.y)).mul(smoothstep(1, .94, t.y)); q.colorNode = vec3(0); q.opacityNode = texture(rt.texture, t).r.clamp(0, 1).pow(.58).mul(edge).mul(.97);
  const o = new THREE.Mesh(new THREE.PlaneGeometry(W, L).rotateX(-Math.PI / 2), q); o.position.y = .012; o.renderOrder = 2; o.userData.rt = rt; car.shade = o; car.root.add(o); return o; }
// ---- sound: wind and sea always, the engine when it runs
export function sound() { const A = new AudioContext(), out = A.createGain(); out.gain.value = .8; out.connect(A.destination); const nb = A.createBuffer(1, A.sampleRate * 4, A.sampleRate), d = nb.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = b * .97 + (Math.random() * 2 - 1) * .03; d[i] = b * 9; }
  const noise = (f, q, type) => { const s = A.createBufferSource(); s.buffer = nb; s.loop = true; const l = A.createBiquadFilter(); l.type = type; l.frequency.value = f; l.Q.value = q; const g = A.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(out); s.start(0, Math.random() * 3); return [g, l]; };
  const [w1, wf] = noise(420, .6, "bandpass"), [sea] = noise(180, .3, "lowpass"), [air, af] = noise(900, .4, "bandpass"), [tyre] = noise(1500, .8, "bandpass"); const eng = A.createGain(), ef = A.createBiquadFilter(); eng.gain.value = 0; ef.type = "lowpass"; ef.frequency.value = 500; const ws = A.createWaveShaper(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.4); ws.curve = cv; ws.connect(ef).connect(eng).connect(out); const os = [[1, "sawtooth", .34], [.5, "sawtooth", .42], [1.5, "triangle", .22], [2.02, "sawtooth", .12]].map(([m, t, g]) => { const o = A.createOscillator(), q = A.createGain(); o.type = t; q.gain.value = g; o.connect(q).connect(ws); o.start(); return [o, m]; });
  return { bump(k = .5) { const s = A.createBufferSource(), g = A.createGain(), l = A.createBiquadFilter(); s.buffer = nb; l.type = "lowpass"; l.frequency.value = 260; g.gain.setValueAtTime(k, A.currentTime); g.gain.exponentialRampToValueAtTime(.001, A.currentTime + .45); s.connect(l).connect(g).connect(out); s.start(0, Math.random() * 2, .5); },
    rattle(on) { tyre.gain.setTargetAtTime(on ? .22 : 0, A.currentTime, .06); }, set(car, inside, near, t) { const n = A.currentTime, v = Math.abs(car.v); w1.gain.setTargetAtTime(.055 + .03 * Math.sin(t * .4), n, .5); wf.frequency.setTargetAtTime(380 + 160 * Math.sin(t * .23), n, .8); if (car.sea) sea.gain.setTargetAtTime(.10 + .06 * Math.sin(t * .55), n, .6); const f = 34 + car.rpm * 118; for (const [o, m] of os) o.frequency.setTargetAtTime(f * m, n, .03); ef.frequency.setTargetAtTime(260 + car.rpm * 1500 + (car.gas > 0 ? 700 : 0), n, .06); eng.gain.setTargetAtTime(inside ? .10 + (car.gas > 0 ? .07 : 0) : 0, n, .12); air.gain.setTargetAtTime(inside ? Math.min(.30, v * v * .00022) : 0, n, .1); af.frequency.setTargetAtTime(500 + v * 26, n, .1); } }; }
