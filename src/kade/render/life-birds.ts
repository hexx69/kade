import * as THREE from "three/webgpu";
import type { Bird } from "../life/birds.ts";
import { painted } from "./life.ts";

type Part = Parameters<typeof painted>[0][number];
const ball = (a: number, b: number, c: number, y = 0, z = 0) =>
  new THREE.SphereGeometry(1, 10, 6).scale(a, b, c).translate(0, y, z);

function wing(swallow: boolean) {
  // Span stations describe the leading edge, camber, trailing edge and swept primary feathers.
  const shape = [
    [0, .008, .075], [.14, .024, .116], [.30, .015, .083], [.50, -.014, -.023],
    [.57, -.018, -.087], [.49, -.025, -.074], [.426, -.027, -.114], [.395, -.022, -.091],
    [.31, -.021, -.124], [.242, -.017, -.108], [.12, -.015, -.098], [0, -.009, -.078],
  ];
  const centre = [.18, .035, .016], light: number[] = [], dark: number[] = [];
  for (let i = 0; i < shape.length; i++) {
    const p = shape[i], q = shape[(i + 1) % shape.length];
    const front = i >= 2 && i <= 8 ? dark : light;
    front.push(...centre, ...q, ...p, centre[0], -.027, centre[2], ...p, ...q);
  }
  const part = (coords: number[], colour: string): Part => {
    const g = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(coords, 3));
    if (swallow) g.scale(.55, .68, .69).rotateY(.26);
    g.computeVertexNormals();
    return [g, colour];
  };
  return painted([part(light, swallow ? "#26313a" : "#a1a5a0"), part(dark, "#242722")]);
}

function body(swallow: boolean) {
  const parts: Part[] = [
    [ball(.083, .092, .204), swallow ? "#d2cbc0" : "#ded8c4"],
    [ball(.065, .064, .144, .067, -.003), swallow ? "#26313a" : "#9d9c91"],
    [ball(.056, .056, .084, .062, .152), swallow ? "#343338" : "#eee6d3"],
    [new THREE.ConeGeometry(.024, .095, 6).rotateX(Math.PI / 2).translate(0, .045, .245), swallow ? "#433025" : "#a8853b"],
    [new THREE.BoxGeometry(.14, .014, .16).translate(0, .015, -.213), swallow ? "#20242a" : "#8d8d7f"],
  ];
  if (swallow) {
    for (const side of [-1, 1])
      parts.push([new THREE.ConeGeometry(.033, .21, 3).rotateX(-Math.PI / 2).rotateY(side * -.28).translate(side * .068, .01, -.31), "#20242a"]);
  }
  for (const side of [-1, 1]) {
    parts.push([ball(.011, .009, .014, .079, .178).translate(side * .046, 0, 0), "#181b18"]);
    if (!swallow) parts.push([new THREE.CylinderGeometry(.009, .009, .077, 5).translate(side * .035, -.106, .007), "#9c7843"]);
  }
  const mesh = painted(parts);
  if (swallow) mesh.scale(.62, .62, .62);
  return mesh;
}

export function birdModels(root: THREE.Group, birds: Bird[], ink: THREE.Material) {
  const groups = ["gull", "swallow"].map(kind => {
    const swallow = kind === "swallow", flock = birds.filter(b => b.spec.kind === kind);
    const bodies = new THREE.InstancedMesh(body(swallow), ink, flock.length);
    const wings = new THREE.InstancedMesh(wing(swallow), ink, flock.length * 2);
    bodies.frustumCulled = wings.frustumCulled = false;
    root.add(bodies, wings);
    return { flock, bodies, wings };
  });
  const pivot = new THREE.Object3D(), pin = new THREE.Object3D(), matrix = new THREE.Matrix4();
  let farTick = -1;
  return (time: number, blend: number, camera: THREE.Vector3, compile: boolean) => {
    const tick = Math.floor(time * 5), far = tick !== farTick;
    farTick = tick;
    for (const { flock, bodies, wings } of groups) {
      let dirty = false;
      for (let i = 0; i < flock.length; i++) {
        const b = flock[i];
        if (!compile && !far && camera.distanceToSquared(pivot.position.set(b.pos.x, b.pos.y, b.pos.z)) > 45 ** 2) continue;
        dirty = true;
        pivot.position.set(THREE.MathUtils.lerp(b.prev.x, b.pos.x, blend), THREE.MathUtils.lerp(b.prev.y, b.pos.y, blend), THREE.MathUtils.lerp(b.prev.z, b.pos.z, blend));
        pivot.rotation.set(b.pitch, b.yaw, b.bank, "YXZ");
        pivot.updateMatrix();
        bodies.setMatrixAt(i, pivot.matrix);
        for (let j = 0; j < 2; j++) {
          const side = j === 0 ? 1 : -1;
          pin.position.set(side * .026, .019, .012);
          pin.rotation.set(0, side * b.fold * 1.21, j === 0 ? b.flap : Math.PI - b.flap, "YZX");
          pin.scale.set(1 - b.fold * .48, 1, 1);
          pin.updateMatrix();
          wings.setMatrixAt(i * 2 + j, matrix.multiplyMatrices(pivot.matrix, pin.matrix));
        }
      }
      if (dirty) bodies.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = true;
    }
  };
}
