// @ts-nocheck
// Kit viewer: shows the pieces of one file in rows, seen from +z (their front must face us). kit.html?file=kit/brownstones.glb or ?names=a,b
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import { Kit, define, pieces } from "./kit.ts";
import "./catalog.ts";
const Q = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ antialias: true }); renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.AgXToneMapping; document.body.prepend(renderer.domElement); await renderer.init();
const scene = new THREE.Scene(), gl = new GLTFLoader(), kit = new Kit(gl, "/yard/"), env = await new HDRLoader().loadAsync("/yard/sky/kloofendal_overcast_puresky.hdr"); env.mapping = THREE.EquirectangularReflectionMapping; scene.environment = env; scene.background = new THREE.Color(0x8a9096);
const sun = new THREE.DirectionalLight(0xffffff, 2.5); sun.position.set(4, 8, 10); scene.add(sun);
let names = Q.get("names")?.split(",");
if (Q.has("file")) { const f = Q.get("file"), g = await gl.loadAsync("/yard/" + f); let top = g.scene.children; while (top.length === 1 && !top[0].isMesh) top = top[0].children; names = top.map((o) => { define(f, [["~" + o.name, o.name, { scale: Number(Q.get("scale") ?? 1), turn: Number(Q.get("turn") ?? 0) }]]); return "~" + o.name; }); }
if (!names) names = Object.keys(pieces); const from = Number(Q.get("from") ?? 0), count = Number(Q.get("n") ?? 12), cols = Number(Q.get("cols") ?? 4), sheet = []; names = names.slice(from, from + count);
for (const n of names) sheet.push(await kit.load(n).catch((e) => { console.error(n, String(e)); return null; }));
const rows = Math.ceil(names.length / cols), w = innerWidth / cols, h = innerHeight / rows, cam = new THREE.PerspectiveCamera(28, w / h, .05, 2000); renderer.autoClear = false; renderer.setScissorTest(true);
sheet.forEach((p, i) => { const d = document.createElement("div"); d.style.cssText = `position:fixed;left:${(i % cols) * w + 6}px;top:${Math.floor(i / cols) * h + 4}px;font:600 12px system-ui;color:#fff;text-shadow:0 1px 3px #000`; d.textContent = names[i] + (p ? "  " + p.size.toArray().map((v) => v.toFixed(1)).join(" x ") : "  MISSING"); document.body.append(d); if (p) { p.group = new THREE.Group(); for (const [g, m] of p.parts) p.group.add(new THREE.Mesh(g, m)); scene.add(p.group); } });
const side = Number(Q.get("side") ?? .45);
renderer.setAnimationLoop(() => sheet.forEach((p, i) => { if (!p) return; for (const q of sheet) if (q) q.group.visible = q === p; const r = p.size.length() * .5, c = p.box.getCenter(new THREE.Vector3()), k = r / Math.sin(.24) * .92; cam.position.set(c.x + Math.sin(side) * k, c.y + r * .35, c.z + Math.cos(side) * k); cam.lookAt(c); cam.near = r * .02; cam.far = r * 40; cam.updateProjectionMatrix(); const x = (i % cols) * w, y = Math.floor(i / cols) * h; renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); renderer.clear(); renderer.render(scene, cam); }));
globalThis.yardReady = true;
