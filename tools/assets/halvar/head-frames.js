// Exercise the shipped meshes under the terrace lighting.
import { MeshBasicNodeMaterial, Quaternion, Vector3 } from "three/webgpu";

const { world, view, put, sim, active } = window.kade;
document.querySelector("#menu").hidden = true;
const expressions = {
  blink: { BlinkLeft: 1, BlinkRight: 1 },
  speech: { JawOpen: .36, Viseme_O: .56 },
  anger: { BrowTense: .88, SquintLeft: .46, SquintRight: .53, NoseWrinkle: .53 },
  pain: { Grimace: .83, BrowConcern: .74, SquintLeft: .65, SquintRight: .48 }
};

window.headFrame = async (hero, angle, distance, expression = "rest") => {
  const index = hero === "halvar" ? 1 : 0;
  world.active = index;
  put(1.8, 4.03, 10, 0);
  await sim(6);
  const figure = view.figures[index];
  const update = figure.update;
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
  const portrait = distance < 1.5 || (expression !== "rest" && !silhouette);
  const materials = new Map();
  const black = silhouette ? new MeshBasicNodeMaterial({ color: 0x080807 }) : null;
  if (black) figure.root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    materials.set(mesh, mesh.material);
    mesh.material = black;
  });
  const height = portrait ? target.y + .057 : y + (distance < 2 ? 1.27 : .94);
  view.frame = {
    eye: [x + distance * Math.sin(angle), height + .05, z + distance * Math.cos(angle)],
    at: [portrait ? target.x : x, height, portrait ? target.z : z],
    fov: portrait ? 21 : 42,
  };
  try {
    await view.draw(world, 1);
    return { hero, angle, distance, expression, backend: view.backend };
  } finally {
    figure.update = update;
    eyes.forEach((eye, index) => { if (eye) eye.quaternion.copy(eyeRest[index]); });
    for (const [mesh, material] of materials) mesh.material = material;
    black?.dispose();
  }
};

window.headMotion = async (hero) => {
  world.active = hero === "halvar" ? 1 : 0;
  put(0, 4.03, 10, 0);
  const stream = view.canvas.captureStream(24);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_600_000 });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise((resolve) => { recorder.onstop = resolve; });
  const actions = new Set();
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
    const { pos: { x, y, z } } = active();
    const distance = 1.15 + 2.75 * Math.min(1, Math.max(0, (elapsed - 2) / 4));
    const angle = .9 - .14 * elapsed;
    const height = y + (elapsed < 2 ? 1.55 : 1.22);
    view.frame = {
      eye: [x + distance * Math.sin(angle), height + .22, z + distance * Math.cos(angle)],
      at: [x, height - .07, z], fov: elapsed < 2 ? 28 : 43,
    };
    await sim(next - step, (input, offset) => {
      const tick = step + offset;
      input.moveY = tick > 115 && tick < 525 ? 1 : 0;
      input.walk = tick < 250;
      input.run = tick >= 250;
      input.jump = tick === 373;
    });
    actions.add(active().action);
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
  return { audio, simulationSteps: step, actions: [...actions], backend: view.backend };
};
