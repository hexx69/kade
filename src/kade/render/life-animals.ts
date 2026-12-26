import * as THREE from "three/webgpu";
import type { Animals } from "../life/animals.ts";
import { painted } from "./life.ts";

type Part = Parameters<typeof painted>[0][number];
const oval = (x: number, y: number, z: number, a: number, b: number, c: number) =>
  new THREE.SphereGeometry(1, 10, 6).scale(a, b, c).translate(x, y, z);
const cone = (r: number, h: number, n = 5) => new THREE.ConeGeometry(r, h, n);
const dirt = "#8a6249", dark = "#463529", linen = "#b8a58a", comb = "#8d3e2c";
const mesh = (parts: Part[], ink: THREE.Material) => new THREE.Mesh(painted(parts), ink);
const ease = (t: number) => t * t * (3 - 2 * t);
const beat = [0.22, 0.72, 0, 0.5];

export function animalModels(root: THREE.Group, animals: Animals, ink: THREE.Material) {
  const cat = new THREE.Group(), catBody = new THREE.Group();
  root.add(cat); cat.add(catBody);
  const body = mesh([
    [oval(0, 0, -.072, .105, .102, .214), dirt],
    [oval(0, .011, .14, .093, .10, .11), dirt],
    [oval(0, -.045, .039, .063, .052, .183), linen],
    ...[0, 1, 2, 3].map(i => [oval(0, .064, -.22 + i * .075, .079, .043, .021), dark] as Part),
  ], ink);
  const head = new THREE.Group(), eyes = new THREE.Group();
  head.add(mesh([
    [oval(0, 0, .041, .076, .065, .083), dirt],
    [oval(0, -.035, .09, .054, .037, .044), linen],
    [oval(0, -.026, .13, .019, .011, .009), dark],
    ...[-1, 1].flatMap(s => [0, 1, 2].map(i => [new THREE.CylinderGeometry(.0012, .0016, .085, 3)
      .rotateZ(s * (1.3 + i * .24)).rotateY(s * -.12).translate(s * .066, -.032 - i * .008, .108), "#c8b197"] as Part)),
  ], ink));
  const ears = [-1, 1].map(side => {
    const ear = mesh([
      [cone(.041, .093, 3).scale(1, 1, .73).translate(0, .032, 0), dark],
      [cone(.026, .062, 3).scale(1, 1, .62).translate(0, .038, .018), "#aa796b"],
    ], ink);
    ear.position.set(side * .051, .048, .023); head.add(ear);
    return ear;
  });
  eyes.add(mesh([-1, 1].map(s => [oval(s * .044, .009, .101, .024, .01, .009), "#ad9751"]), ink));
  eyes.add(mesh([-1, 1].map(s => [oval(s * .045, .009, .108, .004, .01, .004), "#251e1a"]), ink));
  head.add(eyes);
  const tail = mesh([
    [new THREE.CylinderGeometry(.024, .033, .16, 6).rotateX(-1.19).translate(0, .035, -.074), dirt],
  ], ink);
  const tailTip = mesh([
    [new THREE.CylinderGeometry(.017, .024, .14, 6).rotateX(-.93).translate(0, .046, -.052), dark],
    [oval(0, .092, -.105, .021, .022, .032), dark],
  ], ink);
  tailTip.position.set(0, .06, -.135); tail.add(tailTip);
  tail.position.set(0, .015, -.243);
  const paws = new THREE.InstancedMesh(painted([
    [oval(0, -.060, .012, .033, .093, .034), dirt],
    [oval(0, -.139, .032, .035, .024, .048), linen],
  ]), ink, 4);
  cat.add(paws);
  catBody.add(body, head, tail);

  const bodies = new THREE.InstancedMesh(painted([
    [oval(0, 0, -.016, .13, .138, .20), "#ded5c1"],
    ...[-2, -1, 0, 1, 2].map(i => [oval(i * .025, .11 + (2 - Math.abs(i)) * .018, -.202,
      .021, .024, .123).rotateX(.48).rotateY(i * -.13), i % 2 ? "#b5a78e" : "#897d69"] as Part),
  ]), ink, animals.hens.length);
  const wings = new THREE.InstancedMesh(painted([
    [oval(0, 0, -.033, .043, .076, .098), "#ab9c85"],
    ...[0, 1, 2, 3, 4].map(i => [oval(0, .034 - i * .022, -.069 - i * .005, .037, .019, .095)
      .rotateX(-.13 + i * .10), i % 2 ? "#a0927c" : "#c3b49b"] as Part),
  ]), ink, animals.hens.length * 2);
  const heads = new THREE.InstancedMesh(painted([
    [oval(0, .026, .027, .06, .091, .066), "#d7cdb6"],
    [oval(0, .09, .062, .053, .056, .057), "#e0d8c8"],
    [cone(.027, .072).rotateX(Math.PI / 2).translate(0, .077, .138), "#bb9453"],
    [oval(0, .028, .101, .027, .033, .022), comb],
    ...[0, 1, 2].map(i => [oval(0, .14 + i * .008, .015 + i * .032, .013, .021, .019), comb] as Part),
    ...[-1, 1].map(s => [oval(s * .043, .10, .088, .009, .009, .009), "#1b1c18"] as Part),
  ]), ink, animals.hens.length);
  const legs = new THREE.InstancedMesh(painted([
    [new THREE.CylinderGeometry(.009, .012, .105, 5).translate(0, -.042, 0), "#a1743e"],
    ...[-1, 0, 1].map(s => [new THREE.CylinderGeometry(.004, .007, .057, 4).rotateX(Math.PI / 2).rotateY(s * .45)
      .translate(s * .015, -.09, .019), "#a1743e"] as Part),
  ]), ink, animals.hens.length * 2);
  const dye = new THREE.Color();
  animals.hens.forEach((h, i) => bodies.setColorAt(i, dye.set(h.dye)));
  for (const o of [paws, bodies, heads, legs, wings]) o.frustumCulled = false;
  root.add(bodies, heads, legs, wings);
  const pose = new THREE.Object3D(), child = new THREE.Object3D(), mat = new THREE.Matrix4();
  let stamp = -1;
  return (t: number, k: number, camera: THREE.Vector3, compiling: boolean) => {
    const tick = Math.floor(t * 5), limited = tick === stamp;
    stamp = tick;
    const c = animals.cat;
    if (compiling || !limited || camera.distanceToSquared(pose.position.set(c.pos.x, c.pos.y, c.pos.z)) < 45 ** 2) {
      cat.position.set(THREE.MathUtils.lerp(c.prev.x, c.pos.x, k), c.pos.y, c.pos.z);
      cat.rotation.y = c.yaw;
      const breathe = Math.sin(t * 2.36) * .008, awake = Math.max(c.awake, c.speed > 0 ? 1 : 0);
      const stretch = Math.sin(c.stretch / .95 * Math.PI);
      catBody.position.y = .092 + awake * .116 + breathe;
      catBody.scale.set(1, .68 + awake * .32, 1 + stretch * .2);
      const walk = Math.min(1, c.speed * 2.4), flank = c.walk * 23;
      catBody.rotation.set(stretch * .19, walk * Math.sin(flank) * .054, walk * Math.sin(flank) * .038);
      head.position.set(0, .012 + awake * .027 - stretch * .05, .21);
      head.rotation.set(.36 * (1 - awake) - stretch * .22, Math.sin(t * .89) * awake * .12, 0);
      const blink = Math.pow(Math.max(0, Math.cos(t * 1.61)), 30);
      eyes.scale.y = Math.max(.07, awake * (1 - .94 * blink));
      for (const [i, ear] of ears.entries()) {
        const side = i * 2 - 1, flick = Math.pow(Math.max(0, Math.sin(t * 2.7 + i * 1.4)), 16);
        ear.rotation.set(.25 * (1 - awake) + flick * .28, side * flick * .6, side * -.22);
      }
      tail.rotation.set(.10 + awake * .67, .63 * (1 - awake) + Math.sin(t * 3.2) * (.12 + awake * .19), 0);
      tailTip.rotation.set(.21 + Math.sin(t * 3.2 - .6) * .22, Math.sin(t * 3.2 - .7) * .43, 0);
      for (let i = 0; i < 4; i++) {
        const phase = (c.walk * (23 / (2 * Math.PI)) + beat[i]) % 1;
        const swing = Math.max(0, (phase - .62) / .38);
        const step = (phase < .62 ? .5 - phase / .62 : ease(swing) - .5) * walk;
        const lift = Math.sin(Math.PI * swing) * walk;
        child.position.set((i % 2 ? 1 : -1) * .063, .145 + .058 * lift, (i < 2 ? .145 : -.17) + step * .169);
        child.rotation.set(step * -.39 - lift * .25, 0, 0);
        child.scale.set(1, .38 + awake * .62, 1);
        child.updateMatrix(); paws.setMatrixAt(i, child.matrix);
      }
      paws.instanceMatrix.needsUpdate = true;
    }
    let dirty = false;
    for (let i = 0; i < animals.hens.length; i++) {
      const h = animals.hens[i];
      if (!compiling && limited && camera.distanceToSquared(pose.position.set(h.pos.x, h.pos.y, h.pos.z)) > 45 ** 2) continue;
      dirty = true;
      const phase = h.walk * 27, bob = Math.cos(phase * 2) * Math.min(.023, h.speed * .028);
      pose.position.set(THREE.MathUtils.lerp(h.prev.x, h.pos.x, k), h.pos.y, THREE.MathUtils.lerp(h.prev.z, h.pos.z, k));
      pose.rotation.set(0, h.yaw, 0); pose.updateMatrix();
      child.position.set(0, .214 + bob, 0); child.rotation.set(h.flee ? .15 : 0, 0, 0);
      child.scale.setScalar(1); child.updateMatrix();
      bodies.setMatrixAt(i, mat.multiplyMatrices(pose.matrix, child.matrix));
      child.position.set(0, .27 + bob - .18 * h.peck, .138 + .12 * h.peck);
      child.rotation.set(h.peck * .64, Math.sin(h.clock * 2.8) * (h.speed > 0 ? .10 : .42) * (1 - h.peck), 0);
      child.updateMatrix();
      heads.setMatrixAt(i, mat.multiplyMatrices(pose.matrix, child.matrix));
      for (let j = 0; j < 2; j++) {
        const stride = Math.sin(phase + j * Math.PI) * Math.min(1, h.speed * 1.8);
        child.position.set((j * 2 - 1) * .047, .095 + .049 * Math.max(0, stride), .015 + stride * .048);
        child.rotation.x = stride * -.37; child.updateMatrix();
        legs.setMatrixAt(i * 2 + j, mat.multiplyMatrices(pose.matrix, child.matrix));
        const side = j * 2 - 1, opening = h.flee ? (.45 + Math.sin(h.clock * 33) * .38) * Math.min(1, h.speed) : 0;
        child.position.set(side * .112, .221 + bob, -.015);
        child.rotation.set(stride * .14, -side * opening * .46, side * opening);
        child.updateMatrix();
        wings.setMatrixAt(i * 2 + j, mat.multiplyMatrices(pose.matrix, child.matrix));
      }
    }
    if (dirty) bodies.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = legs.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true;
  };
}
