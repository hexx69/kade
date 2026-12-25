// The light draws one skinned silhouette per actor, from the asset's far mesh.
import * as THREE from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const SILHOUETTE_LAYER = 1;

/** Keep the combined sun map between animation ticks. Cuts duplicate static submissions on fast displays. */
export function shadowCadence() {
  let previous = -1;
  return (seconds: number, force: boolean) => {
    const tick = Math.floor(seconds * 30 + .0001);
    if (tick === previous && !force) return false;
    previous = tick;
    return true;
  };
}

export function skinSilhouette(lod: THREE.Object3D) {
  const sources: THREE.SkinnedMesh[] = [];
  lod.traverse((object) => {
    const mesh = object as THREE.SkinnedMesh;
    if (mesh.isSkinnedMesh) sources.push(mesh);
  });
  const first = sources[0];
  if (!first) return false;
  // Both assets have one skin. Keep ordinary shadows if a replacement uses different binds.
  if (sources.some((mesh) => !mesh.bindMatrix.equals(first.bindMatrix)
    || mesh.skeleton.bones.some((bone, i) => bone !== first.skeleton.bones[i])
    || mesh.parent !== first.parent
    || !mesh.position.equals(first.position) || !mesh.quaternion.equals(first.quaternion) || !mesh.scale.equals(first.scale))) return false;
  const parts = sources.map((mesh) => {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (!["position", "normal", "skinIndex", "skinWeight"].includes(name)) g.deleteAttribute(name);
    }
    // Only the cloak carries a morph, and merging needs all parts alike; its small lift is not worth a second shadow draw.
    g.morphAttributes = {}; g.morphTargetsRelative = false;
    return g;
  });
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  if (!geometry) return false;
  const silhouette = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }));
  silhouette.bind(first.skeleton, first.bindMatrix);
  silhouette.position.copy(first.position);
  silhouette.quaternion.copy(first.quaternion);
  silhouette.scale.copy(first.scale);
  silhouette.layers.set(SILHOUETTE_LAYER);
  silhouette.castShadow = true;
  silhouette.frustumCulled = false;
  // Keep the low mesh's parent transform, but leave the silhouette outside the switched LOD.
  if (first.parent === lod) lod.parent!.add(silhouette);
  else {
    const anchor = new THREE.Group();
    anchor.position.copy(first.parent!.position);
    anchor.quaternion.copy(first.parent!.quaternion);
    anchor.scale.copy(first.parent!.scale);
    anchor.add(silhouette);
    lod.parent!.add(anchor);
  }
  return silhouette;
}
