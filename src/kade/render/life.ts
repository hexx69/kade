import { headwear } from "./life-headwear.ts";
import { harbourDetails } from "./life-props.ts";
import { animalModels } from "./life-animals.ts";
import { birdModels } from "./life-birds.ts";
import * as THREE from "three/webgpu";
import { attribute, float, vec3 } from "three/tsl";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { angle, type Resident } from "../life/people.ts";
import type { World } from "../world.ts";
import { residentFace, residentFaceAtlas, residentFaceInk } from "./life-faces.ts";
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

// The hem follows both thighs, with the upper band held at the waist.
function overskirt(skin: THREE.SkinnedMesh, id: string, dye: THREE.Color) {
  const apron = id === "carpenter", rings = 3, sections = apron ? 8 : 20;
  const joints = ["pelvis", "thigh_l", "thigh_r"].map(name =>
    skin.skeleton.bones.findIndex(bone => bone.name === name));
  if (joints.includes(-1)) return skin.geometry;
  const vertices = [], colors = [], indices = [], weights = [], triangles = [];
  for (let row = 0; row < rings; row++) for (let i = 0; i <= sections; i++) {
    const drop = row / (rings - 1), a = apron ? (i / sections - .5) * 1.8 : i / sections * Math.PI * 2;
    const fold = 1 + Math.cos(a * (apron ? 12 : 10)) * (.025 + .085 * drop);
    const x = Math.sin(a) * (.161 + drop * (apron ? .071 : .122)) * fold;
    const y = 1.095 - drop * (id === "seller" ? .44 : .34) + Math.sin(a * 3) * .021 * drop;
    const z = Math.cos(a) * (.156 + drop * .052) * fold - .017;
    vertices.push(x, y, z);
    const shade = (.69 + .15 * fold) * (row === rings - 1 ? .77 : 1);
    colors.push(dye.r * shade, dye.g * shade, dye.b * shade, 1);
    const sway = drop * .77, left = (1 + Math.sin(a)) * .5;
    indices.push(...joints, 0);
    weights.push(1 - sway, sway * left, sway * (1 - left), 0);
    if (i && row) {
      const here = row * (sections + 1) + i, high = here - sections - 1;
      triangles.push(high - 1, here - 1, high, here - 1, here, high);
    }
  }
  const hem = new THREE.BufferGeometry();
  hem.setIndex(triangles);
  hem.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  hem.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
  hem.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
  hem.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  hem.setAttribute("faceInk", new THREE.Float32BufferAttribute(new Float32Array(vertices.length), 3));
  hem.computeVertexNormals();
  const original = skin.geometry.index ? skin.geometry.toNonIndexed() : skin.geometry.clone();
  for (const name of ["color", "skinWeight"]) {
    const a = original.getAttribute(name), floats = new Float32Array(a.count * 4);
    for (let i = 0; i < a.count; i++) {
      floats.set([a.getX(i), a.getY(i), a.getZ(i), a.itemSize === 4 ? a.getW(i) : 1], i * 4);
    }
    original.setAttribute(name, new THREE.BufferAttribute(floats, 4));
  }
  const oldIndices = original.getAttribute("skinIndex");
  original.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(oldIndices.array, 4));
  const hemFaces = hem.toNonIndexed();
  const geometry = mergeGeometries([original, hemFaces]);
  original.dispose(); hem.dispose(); hemFaces.dispose();
  return geometry ?? skin.geometry;
}

function carried(id: string): Part[] {
  if (id === "carrier") {
    const basket: Part[] = [[new THREE.CylinderGeometry(.155, .093, .19, 10).translate(0, -.155, 0), "#9b7845"],
      [new THREE.TorusGeometry(.148, .012, 5, 12).rotateX(Math.PI / 2).translate(0, -.065, 0), "#564736"],
      [new THREE.TorusGeometry(.138, .009, 5, 12, Math.PI).translate(0, -.075, 0), "#725635"]];
    for (let i = 0; i < 3; i++) basket.push([sphere(.065 * (i - 1), -.07, .018 * (i % 2), .05, .059, .046), "#79835b"]);
    // The crown of the handle meets the middle finger, with its tangent across the knuckles.
    for (const [geometry] of basket) geometry.translate(0, -.063, 0);
    return basket;
  }
  if (id === "seller") return [
    [new THREE.CylinderGeometry(.012, .014, .15, 8).rotateX(Math.PI / 2), "#76583c"],
    [sphere(0, 0, .115, .046, .017, .063), "#9b784b"],
    [sphere(0, .01, .115, .036, .011, .054), "#5f482f"],
  ];
  if (id === "carpenter") return [
    [new THREE.CylinderGeometry(.016, .019, .35, 7).translate(0, -.10, 0).rotateX(Math.PI / 2), "#755637"],
    [new THREE.BoxGeometry(.15, .060, .054).translate(0, -.255, 0).rotateX(Math.PI / 2), "#454740"],
  ];
  if (id === "fisher") return [
    [new THREE.CylinderGeometry(.009, .016, 1.57, 7).translate(0, -.68, 0).rotateX(-Math.PI / 2), "#685634"],
    [new THREE.CylinderGeometry(.003, .009, .46, 5).translate(.005, -1.695, 0).rotateX(-Math.PI / 2), "#9b8661"],
  ];
  return [];
}

function figure(p: Resident, model: THREE.Group, bank: Bank, frames: Int16Array, ink: THREE.Material, atlas: THREE.Texture) {
  const root = new THREE.Group(), rig = clone(model);
  root.add(rig);
  let skin!: THREE.SkinnedMesh;
  rig.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skin = o as THREE.SkinnedMesh; });
  skin.geometry = skin.geometry.clone();
  const face = residentFaceInk(atlas);
  face.ink.emissiveNode = vec3(.135);
  skin.material = face.ink;
  skin.frustumCulled = false;
  const colours = skin.geometry.getAttribute("color"), bind = skin.geometry.getAttribute("position");
  const id = p.spec.id;
  skin.geometry.computeBoundingBox();
  const top = skin.geometry.boundingBox!.max.y;
  const slots = new Float32Array(bind.count * 3);
  const dye = new THREE.Color(dyes[id]), apron = new THREE.Color(id === "seller" ? "#b2a083" : "#ac9474");
  const complexion = new THREE.Color({ carrier: "#d4a47b", seller: "#dc9a79", carpenter: "#ba805d",
    fisher: "#b78867", child: "#e5b68a", old: "#caa087" }[id] ?? "#d4a47b");
  const pigment = new THREE.Color("#cf9e78"), leather = new THREE.Color("#4b382d");
  const trousers = new THREE.Color({ carrier: "#504b44", seller: "#524052", old: "#4d463a",
    fisher: "#424d4b", child: "#4b505b", carpenter: "#51453a" }[id] ?? "#51453a");
  const binding = dye.clone().multiplyScalar(.55);
  const jointIndices = skin.geometry.getAttribute("skinIndex"), weights = skin.geometry.getAttribute("skinWeight");
  const dominant = skin.skeleton.bones.map(bone => bone.name);
  const arms = dominant.map(name => /upperarm|lowerarm/.test(name));
  const palms = dominant.map(name => /hand|thumb|index|middle|ring|pinky/.test(name));
  const footwear = dominant.map(name => /foot|ball|toe/.test(name));
  for (let i = 0; i < colours.count; i++) {
    const r = colours.getX(i), g = colours.getY(i), b = colours.getZ(i);
    const y = bind.getY(i), px = bind.getX(i), x = Math.abs(px), front = bind.getZ(i);
    if (y > top - .25 && x < .13 && b <= g + .06) {
      const sculpt = residentFace(p.spec.body, id, top, px, y, front);
      slots.set(sculpt.uv, i * 3);
      bind.setXYZ(i, sculpt.x, sculpt.y, sculpt.z);
      const tone = r > .35 ? .91 + (r - .58) * .43 : .82;
      colours.setXYZ(i, complexion.r * tone, complexion.g * tone, complexion.b * tone);
      continue;
    }
    let primary = 0;
    for (let j = 1; j < 4; j++)
      if (weights.getComponent(i, j) > weights.getComponent(i, primary)) primary = j;
    const bone = jointIndices.getComponent(i, primary);
    if (y < .92 && x < .25) {
      const tint = y < .09 || footwear[bone] && y < .17 ? leather : trousers;
      const crease = .87 + .11 * Math.cos(px * 49 + front * 18 + y * 12);
      colours.setXYZ(i, tint.r * crease, tint.g * crease, tint.b * crease);
      continue;
    }
    if (arms[bone] && x > (p.spec.body === "female" ? .25 : .23)) {
      const limit = p.spec.body === "female" ? .49 : .39;
      if (x < limit) {
        const tint = x > limit - .035 ? binding : dye;
        const crease = .87 + .13 * Math.cos(front * 51 + y * 41 + px * 28);
        colours.setXYZ(i, tint.r * crease, tint.g * crease, tint.b * crease);
        continue;
      }
    }
    if (palms[bone] || b <= g + .06) {
      if ((y > 1.48 || palms[bone] || x > .31 && y > .75) && r > .35) {
        const cheek = .99 + .06 * Math.sin(px * 37 + y * 94) * Math.max(0, front * 5);
        colours.setXYZ(i, r * (.51 + .7 * complexion.r) * cheek, g * (.74 + .8 * complexion.g), b * (.80 + complexion.b));
      } else if (y < .16 && (id === "fisher" || id === "child" || id === "carrier")) {
        const strap = y < .021 || Math.abs(front + .032 + px * .21) < .019 || Math.abs(front - .035 - px * .24) < .012;
        const tint = strap ? leather : pigment;
        colours.setXYZ(i, tint.r, tint.g, tint.b);
      }
      continue;
    }
    const bib = (id === "carpenter" || id === "seller") && y > .97 && y < 1.38 &&
      x < (y > 1.19 ? .105 : .19) && front > .035;
    const loose = Math.max(0, 1 - Math.abs(y - 1.12) / .26);
    if (x < .25) bind.setXYZ(i, px * (1 + loose * .11), y, front * (1 + loose * .17));
    const tint = bib ? apron : dye;
    const fold = .92 + .08 * Math.sin(px * 48 + y * 11);
    colours.setXYZ(i, tint.r * b * fold, tint.g * b * fold, tint.b * b * fold);
  }
  skin.geometry.setAttribute("faceInk", new THREE.BufferAttribute(slots, 3));
  if (id === "seller" || id === "carrier" || id === "carpenter") {
    const prior = skin.geometry;
    skin.geometry = overskirt(skin, id, id === "carrier" ? dye : apron);
    if (skin.geometry !== prior) prior.dispose();
  }
  const joints = bank.names.map(name => skin.skeleton.getBoneByName(name)!);
  const head = skin.skeleton.getBoneByName("Head")!, hand = skin.skeleton.getBoneByName("hand_r")!;
  rig.updateMatrixWorld(true);
  const capAt = head.getWorldPosition(new THREE.Vector3());
  skin.geometry.computeBoundingBox();
  const height = skin.geometry.boundingBox!.max.y;
  const hat = new THREE.Mesh(painted(headwear(p.spec.id, capAt.x, height, capAt.z, p.spec.body === "female")), ink);
  // Build the hat in the unscaled character's bind space, then let the head bone carry it.
  rig.add(hat);
  head.attach(hat);
  root.scale.fromArray(p.spec.scale);
  const parts = carried(p.spec.id);
  const prop = parts.length ? new THREE.Mesh(painted(parts), ink) : null;
  if (prop) {
    hand.add(prop);
    prop.position.set(-.039, p.spec.body === "female" ? .096 : .116, 0);
    if (id === "carrier") prop.rotation.y = Math.PI / 2;
  }

  const hip = joints[bank.clips.idle.pelvis], hipRest = hip.position.clone();
  const axis = new THREE.Vector3().fromArray(bank.clips.idle.axis);
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), look = new THREE.Quaternion();
  const fingers = joints.flatMap((joint, index) => {
    const match = /^(index|middle|ring|pinky|thumb)_0([123])_r$/.exec(joint.name);
    if (!match) return [];
    const digit = Number(match[2]);
    const curl = match[1] === "thumb" ? [.26, .46, .41][digit - 1] : [.93, 1.31, .82][digit - 1];
    return [{ index, closed: joint.quaternion.clone().multiply(new THREE.Quaternion()
      .setFromAxisAngle(new THREE.Vector3(1, 0, 0), curl)) }];
  });
  let grip = 0;
  const gestureArm = skin.skeleton.getBoneByName("upperarm_l");
  const armTilt = new THREE.Quaternion(), relative = new THREE.Quaternion();
  const right = new THREE.Vector3(), other = new THREE.Vector3(), target = new THREE.Vector3();
  let speechAge = 0, talking = false, gazeYaw = 0, gazePitch = 0, gesture = 0;
  let speakerLine = -1, nextBlink = -1;
  const blinkLength = .15;
  const bounds = new THREE.Sphere(new THREE.Vector3(), p.spec.id === "fisher" ? 2.1 : 1.45);
  const up = new THREE.Vector3(0, 1, 0), exit = joints.map(j => j.quaternion.clone());
  const stride = joints.length * 4 + 1;
  const upper = bank.names.map(name => /clavicle|upperarm|lowerarm|hand/i.test(name));
  let current = "", mix = 1, lastTime = -Infinity, lastDistance = 0, since = 0, exitY = 0, hipY = 0;
  return {
    root,
    update(time: number, blend: number, camera: THREE.Vector3, frustum: THREE.Frustum | null, compile: boolean, speaker: World["speech"], hero: World["heroes"][number]) {
      const x = THREE.MathUtils.lerp(p.prev.x, p.pos.x, blend), z = THREE.MathUtils.lerp(p.prev.z, p.pos.z, blend);
      const distance = Math.hypot(camera.x - x, camera.y - p.pos.y - .85, camera.z - z);
      bounds.center.set(x, p.pos.y + .85, z);
      root.visible = compile || (distance <= 65 && (!frustum || frustum.intersectsSphere(bounds)));
      if (!root.visible) return;
      const dt = Math.max(0, Math.min(.1, time - lastTime));
      lastTime = time;
      root.rotation.y = p.prevYaw + angle(p.yaw - p.prevYaw) * blend;
      const seated = p.spec.id === "old" && p.action === "sit" ? 1 : 0;
      root.position.set(x + .42 * seated, p.pos.y + .035 * seated, z);
      const addressed = speaker.person === p && !p.alarm && speaker.hero >= 0;
      if (addressed && (!talking || speakerLine !== speaker.line)) {
        speechAge = 0;
        speakerLine = speaker.line;
      }
      talking = addressed;
      speechAge += dt;
      if (nextBlink < 0 || time - nextBlink > blinkLength) nextBlink = time + 2.6 + 1.9 * (.5 + .5 * Math.sin(time + p.spec.phase));
      const blinkAge = time - nextBlink;
      face.blink.value = 0;
      if (blinkAge >= 0 && blinkAge <= blinkLength)
        face.blink.value = Math.sin(Math.PI * blinkAge / blinkLength) ** .6;
      const motion = (p.action === "carry" && p.pace < .15 || addressed && p.spec.id === "carrier") ? "basket"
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
        grip = THREE.MathUtils.lerp(grip, prop && (p.action === p.spec.job || p.action === "carry" || addressed) ? 1 : 0,
          Math.min(1, since * 12));
        for (const { index, closed } of fingers) joints[index].quaternion.slerp(closed, grip);
        hipY = THREE.MathUtils.lerp(exitY, THREE.MathUtils.lerp(frames[a + stride - 1], frames[b + stride - 1], f) / 1000, mix);
        hip.position.copy(hipRest).addScaledVector(axis, hipY);
        // The hips settle in the job pose while the head and free arm respond to the speaker.
        const dx = hero.pos.x - x, dz = hero.pos.z - z;
        const headY = head.getWorldPosition(target).y;
        const dy = hero.pos.y + hero.height * .92 - headY;
        const yaw = addressed ? THREE.MathUtils.clamp(angle(Math.atan2(dx, dz) - root.rotation.y), -.62, .62) : p.gaze;
        const pitch = addressed ? THREE.MathUtils.clamp(Math.atan2(dy, Math.hypot(dx, dz)), -.29, .29) : 0;
        const follow = Math.min(1, since * 10);
        face.gaze.value = addressed ? THREE.MathUtils.clamp((yaw - gazeYaw) * 8, -1, 1) : 0;
        gazeYaw = THREE.MathUtils.lerp(gazeYaw, yaw, follow);
        gazePitch = THREE.MathUtils.lerp(gazePitch, pitch, follow);
        relative.copy(head.parent!.getWorldQuaternion(q1)).invert();
        up.set(0, 1, 0).applyQuaternion(relative);
        right.set(Math.cos(root.rotation.y), 0, -Math.sin(root.rotation.y)).applyQuaternion(relative);
        head.quaternion.premultiply(look.setFromAxisAngle(up, gazeYaw));
        head.quaternion.premultiply(look.setFromAxisAngle(right, -gazePitch));
        if (gestureArm) {
          const beat = THREE.MathUtils.clamp((speechAge - .14) / .86, 0, 1);
          const lift = addressed ? Math.sin(Math.PI * beat) ** 2 * (id === "old" ? .10 : .23) : 0;
          gesture = THREE.MathUtils.lerp(gesture, lift, follow);
          other.set(0, 0, 1);
          gestureArm.quaternion.multiply(armTilt.setFromAxisAngle(other, gesture));
        }
        since = 0;
      }
      lastDistance = distance;
      const settled = seated * mix;
      root.position.set(x + .42 * settled, p.pos.y + .035 * settled, z);
      if (prop) prop.visible = grip > .18;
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
  const ink = material(), residentInk = material(), atlas = residentFaceAtlas();
  residentInk.emissiveNode = vec3(.135);
  const people = world.life.people.map(p =>
    figure(p, (p.spec.body === "male" ? male : female).scene, bank[p.spec.body], frames, residentInk, atlas));
  for (const p of people) root.add(p.root);
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const details = harbourDetails(root, ink);
  const birds = birdModels(root, world.life.birds, ink);
  const animals = world.life.animals && animalModels(root, world.life.animals, ink);
  return {
    root,
    update(time: number, blend: number, eye: THREE.Vector3, compile: boolean, camera?: THREE.PerspectiveCamera) {
      if (camera) {
        camera.updateMatrixWorld();
        projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        frustum.setFromProjectionMatrix(projection, camera.coordinateSystem);
      }
      for (const p of people) p.update(time, blend, eye, camera ? frustum : null, compile, world.speech, world.heroes[world.active]);
      birds(time, blend, eye, compile);
      details(time, eye, compile);
      animals?.(time, blend, eye, compile);
    },
  };
}
