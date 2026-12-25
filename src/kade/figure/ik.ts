// Two-bone reach for a leg or an arm, in world space. The bend keeps the plane the clip gave it.
import { Object3D, Quaternion, Vector3 } from "three";

const a = new Vector3(), b = new Vector3(), c = new Vector3(), u = new Vector3(), w = new Vector3(), axis = new Vector3();
const turn = new Quaternion(), world = new Quaternion(), parent = new Quaternion();

/** Turns a bone by a rotation given in world space. */
export function twist(bone: Object3D, by: Quaternion) {
  bone.parent!.getWorldQuaternion(parent);
  bone.getWorldQuaternion(world);
  bone.quaternion.copy(parent.invert().multiply(by).multiply(world));
  bone.updateWorldMatrix(false, true);
}
/** Gives a bone this world rotation. */
export function face(bone: Object3D, to: Quaternion) {
  bone.parent!.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(to));
  bone.updateWorldMatrix(false, true);
}
/**
 * Bends `upper` and `lower` until the joint `end` is at `target`, or as near as the limb is long.
 * `bend` is the axis to use when the limb is straight and has no plane of its own.
 */
export function reach(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, bend: Vector3) {
  a.setFromMatrixPosition(upper.matrixWorld); b.setFromMatrixPosition(lower.matrixWorld); c.setFromMatrixPosition(end.matrixWorld);
  u.subVectors(a, b); w.subVectors(c, b);
  const first = u.length(), second = w.length(), far = Math.min(Math.max(target.distanceTo(a), Math.abs(first - second) + .01), (first + second) * .998);
  const now = u.angleTo(w), want = Math.acos(Math.max(-1, Math.min(1, (first * first + second * second - far * far) / (2 * first * second))));
  axis.crossVectors(u, w);
  if (axis.lengthSq() < 1e-8) axis.copy(bend); else axis.normalize();
  twist(lower, turn.setFromAxisAngle(axis, want - now));
  c.setFromMatrixPosition(end.matrixWorld);
  twist(upper, turn.setFromUnitVectors(u.subVectors(c, a).normalize(), w.subVectors(target, a).normalize()));
}
