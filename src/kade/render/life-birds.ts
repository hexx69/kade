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
  ];
  if (swallow) {
    for (const side of [-1, 1])
      parts.push([new THREE.ConeGeometry(.033, .21, 3).rotateX(-Math.PI / 2).rotateY(side * -.28).translate(side * .068, .01, -.31), "#20242a"]);
  } else {
    for (let i = -3; i <= 3; i++)
      parts.push([ball(.022, .008, .104, .014 - Math.abs(i) * .003, -.223).rotateY(i * -.075), i % 2 ? "#c4c0ad" : "#d6cbb4"]);
  }
  const mesh = painted(parts);
  if (swallow) mesh.scale(.62, .62, .62);
  return mesh;
}

function head(swallow: boolean) {
  const parts: Part[] = [
    [ball(.057, .059, .083, .041, .042), swallow ? "#343338" : "#eee6d3"],
    [ball(.036, .028, .048, .012, .087), swallow ? "#a76249" : "#f0e6cc"],
    [new THREE.ConeGeometry(.023, swallow ? .055 : .099, 6)
      .scale(.88, 1, .58).rotateX(Math.PI / 2).translate(0, .029, .140), swallow ? "#433025" : "#b49143"],
    ...[-1, 1].map(side => [ball(.009, .009, .012, .055, .075).translate(side * .048, 0, 0), "#181b18"] as Part),
  ];
  return painted(parts);
}

function toes() {
  return painted([
    [new THREE.CylinderGeometry(.008, .010, .087, 5).translate(0, -.04, 0), "#a7834f"],
    ...[-1, 0, 1].map(i => [new THREE.CylinderGeometry(.0025, .0035, .053, 4).rotateX(Math.PI / 2)
      .rotateY(i * .39).translate(i * .011, -.08, .020), "#a7834f"] as Part),
  ]);
}

export function birdModels(root: THREE.Group, birds: Bird[], ink: THREE.Material) {
  const groups = ["gull", "swallow"].map(kind => {
    const swallow = kind === "swallow", flock = birds.filter(b => b.spec.kind === kind);
    const bodies = new THREE.InstancedMesh(body(swallow), ink, flock.length);
    const wings = new THREE.InstancedMesh(wing(swallow), ink, flock.length * 2);
    const heads = new THREE.InstancedMesh(head(swallow), ink, flock.length);
    const feet = swallow ? null : new THREE.InstancedMesh(toes(), ink, flock.length * 2);
    for (const part of [bodies, wings, heads, feet]) {
      if (part) { part.frustumCulled = false; root.add(part); }
    }
    return { flock, bodies, wings, heads, feet, swallow };
  });
  const pivot = new THREE.Object3D(), pin = new THREE.Object3D(), matrix = new THREE.Matrix4();
  let farTick = -1;
  return (time: number, blend: number, camera: THREE.Vector3, compile: boolean) => {
    const tick = Math.floor(time * 5), far = tick !== farTick;
    farTick = tick;
    for (const { flock, bodies, wings, heads, feet, swallow } of groups) {
      let dirty = false;
      for (let i = 0; i < flock.length; i++) {
        const b = flock[i];
        if (!compile && !far && camera.distanceToSquared(pivot.position.set(b.pos.x, b.pos.y, b.pos.z)) > 45 ** 2) continue;
        dirty = true;
        pivot.position.set(THREE.MathUtils.lerp(b.prev.x, b.pos.x, blend), THREE.MathUtils.lerp(b.prev.y, b.pos.y, blend), THREE.MathUtils.lerp(b.prev.z, b.pos.z, blend));
        pivot.rotation.set(b.pitch, b.yaw, b.bank, "YXZ");
        pivot.updateMatrix();
        bodies.setMatrixAt(i, pivot.matrix);
        const size = swallow ? .62 : 1;
        const search = Math.sin(b.age * .99) * .55 + Math.sin(b.age * 2.48 + b.spec.phase) * .24;
        const examine = Math.pow(Math.max(0, Math.sin(b.age * 1.7 + b.spec.phase)), 8) * b.fold;
        pin.position.set(0, .032 * size - examine * .031, (.109 + examine * .048) * size);
        pin.rotation.set(-b.pitch * .72 + examine * .55, b.fold * search, -b.bank * .75, "YXZ");
        pin.scale.setScalar(size); pin.updateMatrix();
        heads.setMatrixAt(i, matrix.multiplyMatrices(pivot.matrix, pin.matrix));
        for (let j = 0; j < 2; j++) {
          const side = j === 0 ? 1 : -1;
          pin.position.set(side * .026, .019, .012);
          pin.rotation.set(side * b.flap * .19, side * (b.fold * 1.21 + Math.max(0, b.flap) * .24), j === 0 ? b.flap : Math.PI - b.flap, "YZX");
          pin.scale.set(1 - b.fold * .48, 1, 1);
          pin.updateMatrix();
          wings.setMatrixAt(i * 2 + j, matrix.multiplyMatrices(pivot.matrix, pin.matrix));
          if (feet) {
            const extended = b.mode === "land" ? Math.min(1, b.elapsed / 1.7) : b.fold;
            pin.position.set(side * .036, -.067, -.022);
            pin.rotation.set((1 - extended) * 1.30 + side * examine * .13, side * .09, 0);
            pin.scale.setScalar(1); pin.updateMatrix();
            feet.setMatrixAt(i * 2 + j, matrix.multiplyMatrices(pivot.matrix, pin.matrix));
          }
        }
      }
      if (dirty) {
        bodies.instanceMatrix.needsUpdate = wings.instanceMatrix.needsUpdate = heads.instanceMatrix.needsUpdate = true;
        if (feet) feet.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
