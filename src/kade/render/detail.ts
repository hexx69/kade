import type { Mesh, NodeMaterial } from "three/webgpu";
import { floor, hash, screenCoordinate, uniform } from "three/tsl";

/** Complementary screen coverage lets the two opaque meshes trade places without sorting. */
export function detailMask(material: NodeMaterial, near: boolean) {
  const amount = uniform(1).onObjectUpdate(({ object }) => object?.userData.detailCoverage ?? 1);
  const pixel = screenCoordinate;
  const pickNear = hash(floor(pixel.x).add(floor(pixel.y).mul(4099))).lessThan(amount);
  const mask = near ? pickNear : pickNear.not();
  material.maskNode = material.maskNode ? mask.and(material.maskNode as typeof mask) : mask;
  return material;
}

export function detailCoverage(distance: number, range: number) {
  return Math.max(0, Math.min(1, (range - distance) / (range * .24)));
}

export function showDetail(mesh: Mesh, coverage: number, near = true, compiling = false) {
  mesh.userData.detailCoverage = compiling ? Number(near) : coverage;
  mesh.visible = compiling || (near ? coverage > 0 : coverage < 1);
}
