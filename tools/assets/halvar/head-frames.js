// Exercise the shipped meshes under the terrace lighting.
import { MeshStandardNodeMaterial, Quaternion, Vector3 } from "three/webgpu";
import { mrt, vec4 } from "three/tsl";
import { begin } from "/src/kade/fight/state.ts";
import { returnToStairs } from "/src/kade/fight/round.ts";
import { read, restore, snapshot, store } from "/src/kade/save.ts";

const { world, view, put, sim, active } = window.kade;
document.querySelector("#menu").hidden = true;
const expressions = {
  blink: { BlinkLeft: 1, BlinkRight: 1 },
  speech: { JawOpen: .36, Viseme_O: .56 },
  anger: { BrowTense: .88, SquintLeft: .46, SquintRight: .53, NoseWrinkle: .53 },
  pain: { Grimace: .83, BrowConcern: .74, SquintLeft: .65, SquintRight: .48 }
};

window.headSaveForReload = (hero) => {
  world.active = hero === "halvar" ? 1 : 0;
  put(1.8, 4.03, 10, 0);
  if (!store(world)) throw Error("The capture could not save the active hero");
  setTimeout(() => location.reload(), 80);
};

window.headFrame = async (hero, angle, distance, expression = "rest") => {
  const index = hero === "halvar" ? 1 : 0;
  world.active = index;
  put(1.8, 4.03, 10, 0);
  await sim(6);
  const figure = view.figures[index];
  const update = figure.update;
  const seen = figure.seen;
  const head = figure.root.getObjectByName("Bip01_Head");
  const eyes = ["Bip01_LEye", "Bip01_REye"].map((name) => figure.root.getObjectByName(name));
  const weights = expressions[expression] ?? {};
  if ((expression === "left" || expression === "right") && eyes.some((eye) => !eye)) {
    throw Error("The review could not find both eye joints");
  }
  const eyeRest = eyes.map((eye) => eye?.quaternion.clone());
  const target = new Vector3();
  figure.update = (alpha, dt) => {
    update(alpha, dt);
    figure.root.traverse((mesh) => {
      if (!mesh.morphTargetDictionary) return;
      for (const [shape, slot] of Object.entries(mesh.morphTargetDictionary)) {
        if (shape !== "CloakLift") mesh.morphTargetInfluences[slot] = weights[shape] ?? 0;
      }
    });
    if (expression === "left" || expression === "right") {
      const yaw = expression === "left" ? .21 : -.21;
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), yaw);
      for (const [index, eye] of eyes.entries()) {
        if (!eye) continue;
        const parent = eye.parent.getWorldQuaternion(new Quaternion());
        eye.quaternion.copy(eyeRest[index]).premultiply(parent.clone().invert().multiply(turn).multiply(parent));
      }
    }
  };
  head.getWorldPosition(target);
  const { x, y, z } = active().pos;
  const silhouette = expression === "silhouette";
  const kit = expression === "kit";
  const portrait = distance < 1.5 || (expression !== "rest" && !silhouette && !kit);
  const materials = new Map();
  const black = silhouette ? new MeshStandardNodeMaterial({ color: 0x080807 }) : null;
  if (black) black.mrtNode = mrt({ albedo: vec4(.003, .003, .003, 1), shape: vec4(.5, .5, .5, 0) });
  if (black) figure.root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    materials.set(mesh, mesh.material);
    mesh.material = black;
  });
  const height = portrait ? target.y + .057 : y + (kit ? 1.07 : distance < 2 ? 1.27 : .94);
  view.frame = {
    eye: [x + distance * Math.sin(angle), height + .05, z + distance * Math.cos(angle)],
    at: [portrait ? target.x : x, height, portrait ? target.z : z],
    fov: portrait ? 21 : 42,
  };
  try {
    if (distance < 1.5) figure.seen = () => seen(.9);
    await view.draw(world, 1);
    let lod;
    figure.root.traverseVisible((node) => { if (node.userData.lod) lod = node.userData.lod; });
    if (!lod) throw Error("No drawable detail group was found");
    return { hero, angle, distance, expression, lod, backend: view.backend };
  } finally {
    figure.update = update;
    figure.seen = seen;
    eyes.forEach((eye, index) => { if (eye) eye.quaternion.copy(eyeRest[index]); });
    for (const [mesh, material] of materials) mesh.material = material;
    black?.dispose();
  }
};

window.headMotion = async (hero) => {
  world.active = hero === "halvar" ? 1 : 0;
  put(-.7, 4.03, 6.5, 0);
  const stream = view.canvas.captureStream(24);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_600_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  const actions = new Set();
  const fightMoves = new Set();
  const start = performance.now();
  let step = 0;
  recorder.start();
  while (performance.now() - start < 11100) {
    const elapsed = (performance.now() - start) / 1000;
    const next = Math.min(660, Math.floor(elapsed * 60));
    if (next <= step) {
      await new Promise(requestAnimationFrame);
      continue;
    }
    const actor = active();
    const { x, y, z } = actor.pos;
    if (step < 465 && next >= 465) begin(actor.fight, "stagger");
    const approach = Math.min(1, Math.max(0, (elapsed - 6.6) / 1.2));
    const distance = 1.15 + 2.15 * Math.min(1, Math.max(0, (elapsed - 2) / 3)) - 1.60 * approach;
    const angle = .82 - .115 * elapsed;
    const height = y + (elapsed < 2 || approach > .6 ? 1.52 : 1.22);
    view.frame = {
      eye: [x + distance * Math.sin(angle), height + .22, z + distance * Math.cos(angle)],
      at: [x, height - .07, z], fov: elapsed < 2 ? 28 : 43,
    };
    await sim(next - step, (input, offset) => {
      const tick = step + offset;
      input.moveY = tick > 115 && tick < 395 ? 1 : 0;
      input.walk = tick < 250;
      input.run = tick >= 250;
      input.jump = tick === 345;
    });
    actions.add(actor.action);
    fightMoves.add(actor.fight.move);
    step = next;
  }
  recorder.stop();
  await done;
  stream.getTracks().forEach((track) => track.stop());
  const audio = await new Promise((resolve) => {
    const file = new FileReader();
    file.onload = () => resolve(String(file.result).split(",")[1]);
    file.readAsDataURL(new Blob(chunks, { type: recorder.mimeType }));
  });
  const recovery = await headRecovery();
  return { audio, simulationSteps: step, actions: [...actions], fightMoves: [...fightMoves], recovery, backend: view.backend };
};


async function headRecovery() {
  const saved = read(JSON.stringify(snapshot(world)));
  if (!saved) throw Error("The save did not round-trip");
  const actor = active();
  const hp = actor.fight.hp;
  put(-.7, .09, -9.45, Math.PI);
  await sim(15);
  await sim(1, (input) => { input.use = true; });
  const started = world.fight.mode === "active";
  if (started) {
    put(0, .09, -14.10, Math.PI);
    for (let count = 0; count < 24 && actor.fight.hp === hp; count++) await sim(16);
  }
  const hit = actor.fight.hp < hp;
  const hitPose = actor.fight.move;
  returnToStairs(world);
  restore(world, saved);
  await sim(4);
  return {
    started, hit, hitPose,
    reloaded: sessionStorage.getItem("head-proof-reloaded") === saved.active,
    restored: active().name === saved.active && active().fight.move === "idle",
  };
}
