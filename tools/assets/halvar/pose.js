// Capture fixtures on the terrace. The equip preview is local to the capture page.
import { Mesh, Quaternion, Vector3 } from "three/webgpu";

const { world, view, put, sim, active } = window.kade;
world.active = 1;
document.querySelector("#menu").hidden = true;
const figure = view.figures[1];
const { root } = figure;
const update = figure.update;
const vector = (xyz) => new Vector3(...xyz);
const find = (name) => root.getObjectByName(name);

function faceBone(side, bone, child, direction) {
  const joint = find(`Bip01_${side}_${bone}`);
  const tip = find(`Bip01_${side}_${child}`);
  const from = tip.getWorldPosition(new Vector3()).sub(joint.getWorldPosition(new Vector3())).normalize();
  const turn = new Quaternion().setFromUnitVectors(from, vector(direction).normalize());
  joint.quaternion.copy(joint.parent.getWorldQuaternion(new Quaternion()).invert()
    .multiply(turn).multiply(joint.getWorldQuaternion(new Quaternion())));
  joint.updateWorldMatrix(false, true);
}

const props = [
  { name: "Sword", socket: "SwordHand", origin: [-.217, 1.062, .092], axis: [0, 0, 1] },
  { name: "Shield", socket: "ShieldHand", origin: [-.027, 1.182, -.211], axis: [0, 1, 0] },
].map(({ name, socket, origin, axis }) => {
  const marker = find(socket);
  const stowed = [];
  root.traverse((node) => {
    if (node.isSkinnedMesh && node.name.replace(/_\d+$/, "") === name) stowed.push(node);
  });
  if (stowed.length !== 3) throw Error(`Expected one ${name} per LOD, found ${stowed.length}`);
  const { geometry, material } = stowed[1];
  const held = new Mesh(geometry.clone().translate(...origin.map((x) => -x)), material);
  held.visible = false;
  marker.add(held);
  return { marker, stowed, held, turn: new Quaternion().setFromAxisAngle(vector(axis), Math.PI) };
});

const shots = {
  front: [[0, 1.29, 3], .92, 41],
  side: [[3, 1.29, 0], .92, 41],
  back: [[0, 1.29, -3], .92, 41],
  face: [[.20, 1.77, .98], 1.70, 25],
  mail: [[0, 1.35, 1.5], 1.23, 32],
  sword: [[1.1, 1.55, 3.25], 1.24, 48],
  guard: [[-.8, 1.37, 3.1], 1.08, 43],
  run: [[2.4, 1.29, 1.7], .88, 43],
  crouch: [[1.2, 1.18, 2.45], .73, 40],
  far: [[4, 1.6, 14.45], .94, 40],
  distant: [[-56, 20, 8], .94, 40],
};

window.halvarFrame = async (name) => {
  figure.update = update;
  const [eye, aim, fov] = shots[name];
  if (name === "distant") put(-14, 4.03, 11, -.72);
  else put(1.8, 4.03, 10, 0);
  // Show the actual run action at its normal speed before freezing the picture.
  await sim(name === "run" ? 38 : 6, (input) => {
    input.moveY = name === "run" ? 1 : 0;
    input.run = name === "run";
  });
  figure.update = (alpha, dt) => {
    update(alpha, dt);
    root.updateMatrixWorld(true);
    if (name === "sword" || name === "guard") {
      faceBone("R", "UpperArm", "Forearm", [-.75, name === "sword" ? .7 : -.55, .32]);
      faceBone("R", "Forearm", "Hand", [-.19, .92, .31]);
      faceBone("L", "UpperArm", "Forearm", name === "guard" ? [.62, -.56, .59] : [.90, -.62, .25]);
      faceBone("L", "Forearm", "Hand", name === "guard" ? [-.49, .44, .75] : [.30, -.61, .49]);
    } else if (name === "crouch") {
      root.position.y -= .29;
      root.updateMatrixWorld(true);
      for (const [side, sign] of [["L", 1], ["R", -1]]) {
        faceBone(side, "Thigh", "Calf", [.23 * sign, -.66, .72]);
        faceBone(side, "Calf", "Foot", [.10 * sign, -1, -.62]);
        faceBone(side, "Foot", "Toe0", [.11 * sign, -.40, 1]);
      }
    }
    for (const { marker, stowed, held, turn } of props) {
      held.visible = name === "guard" || (name === "sword" && marker.name === "SwordHand");
      for (const mesh of stowed) mesh.visible = !held.visible;
      if (held.visible) held.quaternion.copy(marker.getWorldQuaternion(new Quaternion()).invert().multiply(turn));
    }
  };
  const { x, y, z } = active().pos;
  view.frame = { eye: [x + eye[0], y + eye[1], z + eye[2]], at: [x, y + aim, z], fov };
  await view.draw(world, 1);
  return { view: name, action: active().action, backend: view.backend };
};
