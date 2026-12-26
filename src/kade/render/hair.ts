import { Float32BufferAttribute, type Mesh, type Object3D } from "three/webgpu";

const fade = (from: number, to: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/** Bend the loose hair and beard tips in rest space so they follow the head's skinning. */
export function createHair(root: Object3D) {
  const tips: { weight: number[]; first: number }[] = [];
  root.traverse(node => {
    const mesh = node as Mesh;
    if (!mesh.isMesh || !/^(Curls|Locks)/.test(mesh.name)) return;
    const locks = mesh.name.startsWith("Locks"), g = mesh.geometry;
    const p = g.attributes.position;
    const side = new Float32BufferAttribute(p.count * 3, 3), back = new Float32BufferAttribute(p.count * 3, 3);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), z = p.getZ(i);
      const beard = locks ? (1 - fade(1.47, 1.55, y)) * fade(.035, .09, z) : 0;
      const crown = fade(1.59, 1.72, y), nape = locks ? (1 - fade(1.49, 1.65, y)) * (1 - fade(-.08, .015, z)) : 0;
      const bend = Math.max(crown * .016, nape * .026, beard * .023);
      side.setXYZ(i, bend, 0, 0);
      back.setXYZ(i, 0, beard * .003, bend);
    }
    side.name = "HairSide"; back.name = "HairBack";
    const poses = g.morphAttributes.position ?? [];
    g.morphTargetsRelative = true;
    g.morphAttributes.position = [...poses, side, back];
    mesh.updateMorphTargets();
    if (mesh.morphTargetInfluences) tips.push({ weight: mesh.morphTargetInfluences, first: poses.length });
  });
  return (side: number, back: number) => {
    for (const { weight, first } of tips) {
      weight[first] = side;
      weight[first + 1] = back;
    }
  };
}
