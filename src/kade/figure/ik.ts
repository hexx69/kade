// Two-bone reach for a leg or an arm, in world space. The bend keeps the plane the clip gave it.
import { Matrix4, Object3D, Quaternion, Vector3 } from "three";

const a = new Vector3(), b = new Vector3(), c = new Vector3(), u = new Vector3(), w = new Vector3(), axis = new Vector3();
const turn = new Quaternion(), world = new Quaternion(), parent = new Quaternion();
const line = new Vector3(), knee = new Vector3(), ankle = new Vector3();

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

/** A grounded leg always has a forward knee, even as the clip passes through extension. */
export function reachLeg(upper: Object3D, lower: Object3D, end: Object3D, target: Vector3, across: Vector3) {
  a.setFromMatrixPosition(upper.matrixWorld);
  b.setFromMatrixPosition(lower.matrixWorld);
  c.setFromMatrixPosition(end.matrixWorld);
  u.subVectors(b, a);
  const thigh = u.length(), calf = b.distanceTo(c);
  line.subVectors(target, a);
  const far = Math.min(Math.max(line.length(), Math.abs(thigh - calf) + .01), (thigh + calf) * .995);
  line.normalize();
  const along = (thigh * thigh - calf * calf + far * far) / (2 * far);
  axis.crossVectors(line, across).normalize();
  knee.copy(line).multiplyScalar(along).addScaledVector(axis, Math.sqrt(Math.max(0, thigh * thigh - along * along)));
  ankle.copy(a).addScaledVector(line, far);
  twist(upper, turn.setFromUnitVectors(u.normalize(), knee.normalize()));
  b.setFromMatrixPosition(lower.matrixWorld);
  c.setFromMatrixPosition(end.matrixWorld);
  twist(lower, turn.setFromUnitVectors(u.subVectors(c, b).normalize(), w.subVectors(ankle, b).normalize()));
}


/** Halvar's right arm has a fixed hinge plane. Build both joint frames from that plane
 * so the elbow keeps its side of the sword when the wrist crosses the chest. */
export function createSwordArm(upper: Object3D, lower: Object3D, hand: Object3D) {
  // Plane bases measured in shield idle on the baked Bip01 rig.
  const upperBasis = new Quaternion(-.752429075, 0, 0, .658673264).invert();
  const lowerBasis = new Quaternion(.719092029, 0, 0, -.694914853).invert();
  const upperReach = lower.position.length(), lowerReach = hand.position.length();
  const basis = new Matrix4(), normal = new Vector3(), from = new Vector3(), aim = new Vector3();
  const bend = new Vector3(), joint = new Vector3(), first = new Vector3(), second = new Vector3();
  const up = new Vector3(0, 1, 0), tail = new Vector3(), pose = new Quaternion();
  return (target: Vector3, yaw: number, grip: Quaternion, weight: number) => {
    if (weight <= 0) return;
    from.setFromMatrixPosition(upper.matrixWorld);
    aim.subVectors(target, from);
    const scale = upper.getWorldScale(tail).x, a = upperReach * scale, b = lowerReach * scale;
    const far = Math.min(Math.max(aim.length(), Math.abs(a - b) + .012), (a + b) * .997);
    aim.normalize();
    // An outside, low elbow keeps the hinge on the same side as the wrist crosses the chest.
    bend.set(-.48, -.80, -.31).applyAxisAngle(up, yaw).projectOnPlane(aim).normalize();
    normal.crossVectors(bend, aim).normalize();
    const along = (a * a - b * b + far * far) / (2 * far);
    joint.copy(aim).multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    first.copy(joint).normalize();
    second.copy(aim).multiplyScalar(far).sub(joint).normalize();
    pose.setFromRotationMatrix(basis.makeBasis(first, normal, tail.crossVectors(first, normal))).multiply(upperBasis);
    if (weight < 1) pose.copy(upper.getWorldQuaternion(world).slerp(pose, weight));
    face(upper, pose);
    pose.setFromRotationMatrix(basis.makeBasis(second, normal, tail.crossVectors(second, normal))).multiply(lowerBasis);
    if (weight < 1) pose.copy(lower.getWorldQuaternion(world).slerp(pose, weight));
    face(lower, pose);
    pose.copy(hand.getWorldQuaternion(world)).slerp(grip, weight);
    face(hand, pose);
  };
}
