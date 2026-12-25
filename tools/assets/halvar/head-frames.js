// Exercise the shipped meshes under the terrace lighting.
import { Quaternion, Vector3 } from "three/webgpu";

const { world, view, put, sim, active } = window.kade;
document.querySelector("#menu").hidden = true;
const expressions = {
  blink: { BlinkLeft: 1, BlinkRight: 1 },
  speech: { JawOpen: .67, Viseme_O: .65 },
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
      for (const eye of eyes) {
        if (!eye) continue;
        const parent = eye.parent.getWorldQuaternion(new Quaternion());
        eye.quaternion.copy(eyeRest[eyes.indexOf(eye)]).premultiply(parent.clone().invert().multiply(turn).multiply(parent));
      }
    }
  };
  head.getWorldPosition(target);
  const { x, y, z } = active().pos;
  const portrait = distance < 1.5 || expression !== "rest";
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
  }
};
