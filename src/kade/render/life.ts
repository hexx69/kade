import { harbourDetails } from "./life-props.ts";
import { animalModels } from "./life-animals.ts";
import { birdModels } from "./life-birds.ts";
import * as THREE from "three/webgpu";
import { attribute, float } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { angle, type Resident } from "../life/people.ts";
import type { World } from "../world.ts";
import { skinned } from "./materials.ts";

type Clip = { frames: number; seconds: number; offset: number; pelvis: number; axis: number[] };
type Bank = { names: string[]; clips: Record<string, Clip> };
type Data = Record<string, Bank>;
type Part = [THREE.BufferGeometry, string];
const material = () => skinned(attribute("color", "vec3"), float(1), .72);
const dyes: Record<string, string> = {
  carrier: "#9b916d", seller: "#536c75", old: "#68695c", fisher: "#8a9a8a", child: "#ad8059", carpenter: "#71635b",
};

export function painted(parts: Part[]) {
  const painted = parts.map(([g, tint]) => {
    const colour = new THREE.Color(tint), n = g.getAttribute("position").count;
    const rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colour.toArray(rgb, i * 3);
    g.deleteAttribute("uv");
    g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
    return g.index ? g.toNonIndexed() : g;
  });
  return mergeGeometries(painted)!;
}
const sphere = (x: number, y: number, z: number, a: number, b: number, c: number, rings = 6) =>
  new THREE.SphereGeometry(1, 12, rings).scale(a, b, c).translate(x, y, z);

function headwear(id: string, x: number, y: number, z: number): Part[] {
  if (id === "fisher") return [
    [sphere(x, y - .09, z, .178, .021, .149), "#83734a"],
    [sphere(x, y - .058, z - .019, .101, .062, .105), "#af9a62"],
    [sphere(x, y - .083, z - .017, .106, .024, .108), "#494330"],
  ];
  if (id === "carrier" || id === "seller") {
    const scarf = id === "carrier" ? "#c9bd9b" : "#8c847f";
    return [
      [sphere(x, y - .093, z - .039, .105, .115, .103), scarf],
      [sphere(x + .031, y - .23, z - .073, .063, .083, .056), scarf],
    ];
  }
  const hair = id === "old" ? "#9a9280" : id === "child" ? "#4e3926" : "#432e23";
  const pieces: Part[] = [[sphere(x, y - .052, z - .022, .092, .064, .103), hair]];
  if (id === "old" || id === "carpenter")
    pieces.push([sphere(x, y - .204, z + .082, .059, .049, .059), hair]);
  return pieces;
}

function carried(id: string): Part[] {
  if (id === "carrier") {
    const basket: Part[] = [[new THREE.CylinderGeometry(.155, .093, .19, 10).translate(0, -.155, 0), "#9b7845"],
      [new THREE.TorusGeometry(.148, .012, 5, 12).rotateX(Math.PI / 2).translate(0, -.065, 0), "#564736"],
      [new THREE.TorusGeometry(.138, .009, 5, 12, Math.PI).translate(0, -.075, 0), "#725635"]];
    for (let i = 0; i < 3; i++) basket.push([sphere(.065 * (i - 1), -.07, .018 * (i % 2), .05, .059, .046), "#79835b"]);
    return basket;
  }
  if (id === "carpenter") return [
    [new THREE.CylinderGeometry(.016, .021, .37, 7).translate(0, -.11, 0), "#755637"],
    [new THREE.BoxGeometry(.17, .067, .063).translate(0, -.29, 0), "#39392d"],
  ];
  if (id === "fisher") return [
    [new THREE.CylinderGeometry(.007, .021, 1.55, 5).translate(0, -.73, 0), "#685634"],
    [new THREE.CylinderGeometry(.004, .007, .46, 5).translate(.035, -1.69, 0), "#9b8661"],
  ];
  return [];
}

function figure(p: Resident, model: THREE.Group, bank: Bank, frames: Int16Array, ink: THREE.Material) {
  const root = new THREE.Group(), rig = clone(model);
  root.add(rig);
  let skin!: THREE.SkinnedMesh;
  rig.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh; });
  skin.geometry = skin.geometry.clone();
  skin.material = ink;
  skin.frustumCulled = false;
  const colours = skin.geometry.getAttribute("color"), bind = skin.geometry.getAttribute("position");
  const dye = new THREE.Color(dyes[p.spec.id]), apron = new THREE.Color(p.spec.id === "seller" ? "#b2a083" : "#ac9474");
  for (let i = 0; i < colours.count; i++) {
    const g = colours.getY(i), b = colours.getZ(i);
    if (b <= g + .06) continue;
    const y = bind.getY(i), x = Math.abs(bind.getX(i)), front = bind.getZ(i);
    const bib = (p.spec.id === "carpenter" || p.spec.id === "seller") &&
      y > .97 && y < 1.38 && x < (y > 1.19 ? .105 : .19) && front > .035;
    const tint = bib ? apron : dye;
    colours.setXYZ(i, tint.r * b, tint.g * b, tint.b * b);
  }
  const joints = bank.names.map(name => skin.skeleton.getBoneByName(name)!);
  const head = skin.skeleton.getBoneByName("Head")!, hand = skin.skeleton.getBoneByName("hand_r")!;
  rig.updateMatrixWorld(true);
  const capAt = head.getWorldPosition(new THREE.Vector3());
  skin.geometry.computeBoundingBox();
  const height = skin.geometry.boundingBox!.max.y;
  const hat = new THREE.Mesh(painted(headwear(p.spec.id, capAt.x, height, capAt.z)), ink);
  // Build the hat in the unscaled character's bind space, then let the head bone carry it.
  rig.add(hat);
  head.attach(hat);
  root.scale.fromArray(p.spec.scale);
  const parts = carried(p.spec.id);
  const prop = parts.length ? new THREE.Mesh(painted(parts), ink) : null;
  if (prop) {
    hand.add(prop);
    if (p.spec.id === "fisher") prop.rotation.set(.25, 0, -1.34);
    if (p.spec.id === "carrier") prop.rotation.set(0, 0, .78);
  }

  const hip = joints[bank.clips.idle.pelvis], hipRest = hip.position.clone();
  const axis = new THREE.Vector3().fromArray(bank.clips.idle.axis);
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), look = new THREE.Quaternion();
  const bounds = new THREE.Sphere(new THREE.Vector3(), p.spec.id === "fisher" ? 2.1 : 1.45);
  const up = new THREE.Vector3(0, 1, 0), exit = joints.map(j => j.quaternion.clone());
  const stride = joints.length * 4 + 1;
  const upper = bank.names.map(name => /clavicle|upperarm|lowerarm|hand/i.test(name));
  let current = "", mix = 1, lastTime = -Infinity, lastDistance = 0, since = 0, exitY = 0, hipY = 0;
  return {
    root,
    update(time: number, blend: number, camera: THREE.Vector3, frustum: THREE.Frustum, compile: boolean) {
      const x = THREE.MathUtils.lerp(p.prev.x, p.pos.x, blend), z = THREE.MathUtils.lerp(p.prev.z, p.pos.z, blend);
      const distance = Math.hypot(camera.x - x, camera.y - p.pos.y - .85, camera.z - z);
      bounds.center.set(x, p.pos.y + .85, z);
      root.visible = compile || (distance <= 65 && frustum.intersectsSphere(bounds));
      if (!root.visible) return;
      const dt = Math.max(0, Math.min(.1, time - lastTime));
      lastTime = time;
      root.rotation.y = p.prevYaw + angle(p.yaw - p.prevYaw) * blend;
      const motion = p.action === "carry" && p.pace < .15 ? "basket"
        : p.action === "goods" && p.clock % 12 > 8 ? "call" : p.action;
      since += dt;
      const interval = distance > 45 ? .25 : distance > 23 ? .067 : 0;
      if (since >= interval || lastDistance === 0 || compile) {
        const holding = motion === "basket";
        const clip = holding ? bank.clips.idle : bank.clips[motion] ?? bank.clips.idle;
        if (current !== motion) {
          for (let i = 0; i < joints.length; i++) exit[i].copy(joints[i].quaternion);
          current = motion; mix = lastDistance ? 0 : 1; exitY = hipY;
        }
        mix = Math.min(1, mix + since * 6);
        const gait = p.pace > .15 && (motion === "carry" || motion === "run" || motion === "walk");
        const span = (motion === "run" ? 1.98 : 1.22) * p.spec.scale[1];
        const clock = gait ? p.stride / span * clip.seconds : p.clock;
        const sample = (clock % clip.seconds) / clip.seconds * (clip.frames - 1);
        const frame = Math.floor(sample), a = clip.offset + frame * stride, b = a + stride, f = sample - frame;
        const carrySample = bank.clips.carry.offset + Math.floor(bank.clips.carry.frames * .26) * stride;
        for (let i = 0; i < joints.length; i++) {
          if (holding && upper[i]) {
            q1.fromArray(frames, carrySample + i * 4).normalize();
            joints[i].quaternion.copy(exit[i]).slerp(q1, mix);
            continue;
          }
          q1.fromArray(frames, a + i * 4).normalize();
          q2.fromArray(frames, b + i * 4).normalize();
          q1.slerp(q2, f);
          joints[i].quaternion.copy(exit[i]).slerp(q1, mix);
        }
        hipY = THREE.MathUtils.lerp(exitY, THREE.MathUtils.lerp(frames[a + stride - 1], frames[b + stride - 1], f) / 1000, mix);
        hip.position.copy(hipRest).addScaledVector(axis, hipY);
        // Convert the world-up glance to the head's parent coordinates.
        up.set(0, 1, 0).applyQuaternion(head.parent!.getWorldQuaternion(q1).invert());
        head.quaternion.premultiply(look.setFromAxisAngle(up, p.gaze));
        since = 0;
      }
      lastDistance = distance;
      const seated = p.spec.id === "old" && current === "sit" ? mix : 0;
      root.position.set(x + .42 * seated, p.pos.y + .035 * seated, z);
      if (prop) prop.visible = p.action === p.spec.job;
    },
  };
}

export async function createLifeView(world: World, files: Record<string, ArrayBuffer>) {
  const root = new THREE.Group();
  if (!world.life.people.length) return { root, update() {} };
  const loader = new GLTFLoader(), data = files.residentMotion, bytes = new DataView(data).getUint32(0, true);
  const bank: Data = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, bytes)));
  const frames = new Int16Array(data, 4 + bytes);
  const [male, female] = await Promise.all([loader.parseAsync(files.residentMale, ""), loader.parseAsync(files.residentFemale, "")]);
  const ink = material(), people = world.life.people.map(p =>
    figure(p, (p.spec.body === "male" ? male : female).scene, bank[p.spec.body], frames, ink));
  for (const p of people) root.add(p.root);
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const details = harbourDetails(root, ink);
  const birds = birdModels(root, world.life.birds, ink);
  const animals = world.life.animals && animalModels(root, world.life.animals, ink);
  return {
    root,
    update(time: number, blend: number, camera: THREE.PerspectiveCamera, compile: boolean) {
      camera.updateMatrixWorld();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection, camera.coordinateSystem);
      for (const p of people) p.update(time, blend, camera.position, frustum, compile);
      birds(time, blend, camera.position, compile);
      details(time, camera.position, compile);
      animals?.(time, blend, camera.position, compile);
    },
  };
}
