import { Vector3, type Mesh, type Object3D } from "three/webgpu";

export function createCloak(root: Object3D) {
  const hems: { weights: number[]; lift: number }[] = [];
  root.traverse((node) => {
    const mesh = node as Mesh;
    const lift = mesh.morphTargetDictionary?.CloakLift;
    if (lift !== undefined && mesh.morphTargetInfluences) hems.push({ weights: mesh.morphTargetInfluences, lift });
  });
  if (!hems.length) return;

  const legs = ["L", "R"].flatMap((side) => {
    const hip = root.getObjectByName(`Bip01_${side}_Thigh`);
    const knee = root.getObjectByName(`Bip01_${side}_Calf`);
    return hip && knee ? [{ hip, knee }] : [];
  });
  const hipPoint = new Vector3(), kneePoint = new Vector3();
  let swing = 0, speed = 0;
  return {
    reset() { swing = 0; speed = 0; },
    update(travel: number, climbing: boolean, delta: number) {
      let clearance = 0;
      for (const { hip, knee } of legs) {
        hipPoint.setFromMatrixPosition(hip.matrixWorld);
        kneePoint.setFromMatrixPosition(knee.matrixWorld);
        root.worldToLocal(hipPoint.lerp(kneePoint, .52));
        clearance = Math.max(clearance, (-hipPoint.z - .14) / .153);
      }
      const target = climbing ? 1 : Math.min(.86, travel * .16);
      const dt = Math.min(delta, .05);
      speed += ((target - swing) * 95 - speed * 15) * dt;
      swing = Math.min(1, Math.max(0, swing + speed * dt));
      // Apply clearance immediately as the leg swings back, then let the spring settle the hem.
      const lift = Math.min(1, Math.max(swing, clearance));
      for (const hem of hems) hem.weights[hem.lift] = lift;
    },
  };
}
