import type { Mesh, Object3D } from "three/webgpu";

export function createCloak(root: Object3D) {
  const hems: { weights: number[]; lift: number }[] = [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    const lift = mesh.morphTargetDictionary?.CloakLift;
    if (lift !== undefined && mesh.morphTargetInfluences) hems.push({ weights: mesh.morphTargetInfluences, lift });
  });
  if (!hems.length) return;

  let swing = 0, speed = 0;
  return {
    reset() { swing = 0; speed = 0; },
    update(travel: number, climbing: boolean, delta: number) {
      const target = climbing ? 1 : Math.min(.86, travel * .16);
      const dt = Math.min(delta, .05);
      speed += ((target - swing) * 95 - speed * 15) * dt;
      swing = Math.min(1, Math.max(0, swing + speed * dt));
      for (const hem of hems) hem.weights[hem.lift] = swing;
    },
  };
}
