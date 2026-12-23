import * as THREE from 'three/webgpu';
import type { Node } from "three/webgpu";
import { float, mix, normalView, positionViewDirection, positionWorld, sin, smoothstep, uniform, vec3, vec4 } from "three/tsl";
import { illustrated, stipple } from "./illustrated.ts";
import { DAMAGE } from "./damage.ts";
import type { CarDamageState } from "./damage.ts";

// Chassis-local metres; origin is on the road at the centre of the wheelbase.
export const ROADSTER = {
  box: [-.87, .12, -1.92, .87, 1.38, 1.92], kg: 1050,
  wheels: {
    FL: { at: [-.76, .31, 1.18], r: .31 }, FR: { at: [.76, .31, 1.18], r: .31 },
    RL: { at: [-.76, .31, -1.18], r: .31 }, RR: { at: [.76, .31, -1.18], r: .31 },
  },
  cockpit: {
    driver: [.39, .41, -.30], tallDriverDrop: .065, passenger: [-.39, .41, -.30], eye: [.39, 1.16, -.31],
    sill: .37, roof: 1.32, steering: [.39, .91, .04], pedals: [.39, .24, .59],
  },
  pivots: { leftDoor: [-.78, .45, .5], rightDoor: [.78, .45, .5], roof: [0, 1.22, -.78] },
} as const;

export const WHEEL_KEYS = ["FL", "FR", "RL", "RR"] as const;
export const DOOR_ANGLE = 1.12, DOOR_LENGTH = 1.08;
export const STEERING_RADIUS = .17, STEERING_TILT = -.32;
export const REAR_ROOF_LENGTH = .6, FRONT_ROOF_LENGTH = .66, ROOF_RISE = .13;
export const roofBaseAngle = (t: number) => -3.60 * Math.max(0, t * 2 - 1);
export const roofLeafAngle = (t: number) => -Math.PI * Math.min(1, t * 2);
export const ROADSTER_VENT = [0, .708, 1.15] as const;
const WINDSCREEN = [0, 1.05, .574] as const;
const WINDOW_Y = .585, WINDOW_Z = -.487, WINDOW_X = .053;
export const ROADSTER_FASCIAS = [
  { bit: 1, y: .44, z: 1.91, halfWidth: .61 },
  { bit: 2, y: .45, z: -1.91, halfWidth: .62 },
] as const;

/** Projects the proxy contact back onto one measured pane before emitting shards. */
export function roadsterGlass(at: THREE.Vector3, ray: THREE.Vector3, shot: boolean, phase: number, rightWindow: number) {
  let mask = 0, distance = Infinity, resultX = 0, resultY = 0, resultZ = 0;
  const pane = (bit: number, x: number, y: number, z: number, nx: number, ny: number, nz: number, w: number, h: number) => {
    const offset = (x - at.x) * nx + (y - at.y) * ny + (z - at.z) * nz;
    const incidence = ray.x * nx + ray.y * ny + ray.z * nz;
    if (Math.abs(incidence) < .28) return;
    const t = offset / incidence, reach = shot ? .34 : .20;
    if (Math.abs(t) > reach || Math.abs(t) >= distance) return;
    const px = at.x + ray.x * t, py = at.y + ray.y * t, pz = at.z + ray.z * t;
    const across = nx ? pz - z : px - x;
    const up = nx ? py - y : (py - y) * nz - (pz - z) * ny;
    if (Math.abs(across) > w || Math.abs(up) > h) return;
    mask = bit; distance = Math.abs(t); resultX = px; resultY = py; resultZ = pz;
  };
  pane(4, ...WINDSCREEN, 0, Math.sin(.56), Math.cos(.56), .695, .295);
  if (phase < .18) {
    for (const side of [-1, 1]) {
      const [x, y, z] = side < 0 ? ROADSTER.pivots.leftDoor : ROADSTER.pivots.rightDoor;
      const drop = Math.max(phase * 5, side > 0 ? rightWindow : 0) * .518;
      const halfHeight = (.52 - drop) * .5;
      if (halfHeight > .02) pane(side < 0 ? 1 : 2, x - side * WINDOW_X, y + WINDOW_Y - drop * .5,
        z + WINDOW_Z, side, 0, 0, .415, halfHeight);
    }
  }
  if (phase <= .2) pane(8, 0, ROADSTER.pivots.roof[1] + .059, ROADSTER.pivots.roof[2] + .02, 0, 0, 1, .54, .0715);
  if (mask) at.set(resultX, resultY, resultZ);
  return mask;
}

export interface RoadsterPose {
  leftDoor: number; rightDoor: number; leftWindow: number; rightWindow: number;
  roof: number; steering: number; accel: number; brake: number;
  windows: number; exploded: boolean; head: number; brakeLight: number;
  damage?: CarDamageState;
}

/** One instance, mounted by its caller using the chassis matrix. Fractions are 0..1. */
export function createRoadsterModel() {
  const root = new THREE.Group();
  root.matrixAutoUpdate = false;
  const paint = new THREE.MeshStandardNodeMaterial({ color: 0x527476, metalness: .55, roughness: .3 });
  const inverse = uniform(new THREE.Matrix4());
  const marks = Array.from({ length: DAMAGE.dentSlots }, () => uniform(new THREE.Vector4()));
  const strengths = Array.from({ length: DAMAGE.dentSlots }, () => uniform(0));
  const finish = uniform(new THREE.Color(0x527476));
  const point = inverse.mul(vec4(positionWorld, 1)).xyz;
  let scar: Node<"float"> = float(0);
  let scuff: Node<"float"> = float(0);
  for (let i = 0; i < marks.length; i++) {
    const at = marks[i];
    const rel = point.sub(at.xyz);
    const edge = float(1).sub(rel.length().div(at.w.max(.001))).clamp(0, 1);
    const weight = edge.pow(1.6).mul(strengths[i]);
    const bend = sin(rel.x.mul(7).add(rel.z.mul(9))).mul(.014);
    const cut = rel.y.add(rel.z.mul(.24)).add(rel.x.mul(.1)).add(bend);
    const groove = smoothstep(.003, .021, cut.abs()).oneMinus();
    const chips = sin(rel.x.mul(92).add(rel.z.mul(47)))
      .mul(sin(rel.z.mul(63).sub(rel.y.mul(36)))).mul(.5).add(.5).pow(5);
    scar = scar.max(groove.mul(.6).add(chips.mul(.55)).mul(weight));
    scuff = scuff.max(weight);
  }
  const grazing = float(1).sub(normalView.dot(positionViewDirection).abs().clamp(0, 1)).pow(3);
  const pigment = finish.rgb.mul(vec3(1).add(vec3(-.20, .02, .24).mul(grazing)
    .add(stipple(point.xz.mul(5).add(point.y.mul(3))).mul(.26)).mul(illustrated)));
  paint.colorNode = mix(pigment, vec3(.39, .34, .28), scar.mul(4.5).min(.8));
  paint.roughnessNode = mix(mix(float(.30), float(.38).sub(grazing.mul(.08)), illustrated),
    float(.67), scuff.mul(2.2).min(.85));
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x202627, roughness: .76 });
  const trim = new THREE.MeshStandardNodeMaterial({ color: 0x84908d, metalness: .8, roughness: .28 });
  trim.roughnessNode = mix(float(.28), stipple(point.zy.mul(9)).mul(.22).add(.37), illustrated);
  const seat = new THREE.MeshStandardNodeMaterial({ color: 0x754c39, roughness: .8 });
  const glass = new THREE.MeshStandardNodeMaterial({ color: 0x9bbfc3, transparent: true, opacity: .3, roughness: .15, metalness: .1, depthWrite: false, side: THREE.DoubleSide });
  const lamp = new THREE.MeshStandardNodeMaterial({ color: 0xe7e1c6, emissive: 0xffe7bb, emissiveIntensity: 0, roughness: .22 });
  const tail = new THREE.MeshStandardNodeMaterial({ color: 0x9c2521, emissive: 0xff210d, emissiveIntensity: 0, roughness: .3 });
  const box = (parent: THREE.Object3D, mat: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); parent.add(m); return m;
  };
  // Nose and tail loft independently, leaving space for the doors, cabin and tyres.
  const loft = (sections: number[][]) => {
    const positions: number[] = [], indices: number[] = [];
    const ring = [[-.83, 0], [-1, .29], [-1, .66], [-.83, .93], [-.55, 1],
      [.55, 1], [.83, .93], [1, .66], [1, .29], [.83, 0]];
    for (const [z, halfWidth, bottom, top] of sections) {
      for (const [x, y] of ring) positions.push(x * halfWidth, bottom + y * (top - bottom), z);
    }
    const n = ring.length;
    for (let row = 1; row < sections.length; row++) for (let i = 0; i < n; i++) {
      const a = (row - 1) * n + i, b = (row - 1) * n + (i + 1) % n;
      indices.push(a, a + n, b, b, a + n, b + n);
    }
    const end = (sections.length - 1) * n;
    for (let i = 1; i < n - 1; i++) indices.push(0, i, i + 1, end, end + i + 1, end + i);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    root.add(new THREE.Mesh(geometry, paint));
  };
  loft([[.53, .74, .26, .78], [.94, .66, .35, .73], [1.33, .64, .38, .68],
    [1.69, .77, .23, .60], [1.87, .74, .23, .55], [1.92, .61, .27, .46]]);
  loft([[-1.92, .62, .29, .59], [-1.87, .75, .24, .64], [-1.63, .79, .25, .69],
    [-1.25, .65, .36, .73], [-.91, .69, .31, .76], [-.61, .74, .25, .79]]);
  box(root, dark, 1.46, .11, 3.10, 0, .235, 0);
  const fascias = ROADSTER_FASCIAS.map(({ bit, y, z, halfWidth }) => {
    const panel = new THREE.Group();
    panel.position.set(0, y, z);
    root.add(panel);
    const side = Math.sign(z);
    box(panel, paint, halfWidth * 2, .092, .079, 0, .006, 0);
    for (const x of [-1, 1]) {
      const end = box(panel, paint, .116, .084, .074, x * halfWidth, .006, -side * .027);
      end.rotation.y = x * side * .62;
      box(root, trim, .048, .033, .032, x * .49, y, z - side * .056);
    }
    if (bit === 1) {
      box(panel, dark, .86, .061, .045, 0, -.002, .042);
      for (let i = -3; i <= 3; i++) box(panel, trim, .012, .044, .014, i * .106, -.002, .07);
    } else box(panel, trim, .23, .065, .018, 0, -.003, -.043);
    return panel;
  });
  const wheels = {} as Record<typeof WHEEL_KEYS[number], THREE.Group>;
  const tyreGeo = new THREE.CylinderGeometry(.31, .31, .19, 28).rotateZ(Math.PI / 2);
  for (const s of [-1, 1]) {
    box(root, paint, .14, .18, 1.13, s * .75, .27, -.04);
    // Bridge the door shut lines into the fenders without filling the tyre openings.
    const quarter = (sections: number[][]) => {
      const positions: number[] = [], indices: number[] = [];
      for (const [z, low, top, outer] of sections) {
        positions.push(s * .67, low, z, s * outer, low + .015, z,
          s * outer, top - .057, z, s * .69, top, z);
      }
      for (let i = 4; i < positions.length / 3; i += 4) for (let j = 0; j < 4; j++) {
        const a = i - 4 + j, b = i - 4 + (j + 1) % 4;
        if (s > 0) indices.push(a, b, a + 4, b, b + 4, a + 4);
        else indices.push(a, a + 4, b, b, a + 4, b + 4);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setIndex(indices); geometry.computeVertexNormals();
      root.add(new THREE.Mesh(geometry, paint));
    };
    quarter([[-.98, .61, .76, .845], [-.83, .46, .77, .83], [-.72, .28, .78, .812], [-.587, .29, .797, .811]]);
    quarter([[.511, .29, .795, .812], [.67, .30, .78, .816], [.81, .47, .755, .835], [.97, .60, .74, .848]]);
    for (const z of [-1.18, 1.18]) {
      const archGeo = new THREE.TorusGeometry(.375, .045, 8, 20, Math.PI);
      archGeo.scale(1, 1.13, 2.05);
      const arch = new THREE.Mesh(archGeo, paint);
      arch.rotation.y = Math.PI / 2; arch.position.set(s * .78, .31, z); root.add(arch);
      const wheel = new THREE.Group();
      wheel.matrixAutoUpdate = false;
      wheels[`${z > 0 ? "F" : "R"}${s < 0 ? "L" : "R"}`] = wheel;
      wheel.add(new THREE.Mesh(tyreGeo, dark));
      const rim = new THREE.Mesh(new THREE.TorusGeometry(.198, .018, 8, 28), trim);
      rim.rotation.y = Math.PI / 2; rim.position.x = s * .101; wheel.add(rim);
      for (let i = 0; i < 5; i++) {
        const angle = i * Math.PI * .4;
        const spoke = box(wheel, trim, .025, .038, .174, s * .091, Math.sin(angle) * .094, Math.cos(angle) * .094);
        spoke.rotation.x = -angle;
      }
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(.057, .057, .03, 12), trim);
      hub.rotation.z = Math.PI / 2; hub.position.x = s * .098; wheel.add(hub);
    }
    box(root, lamp, .31, .11, .035, s * .53, .52, 1.87);
    box(root, tail, .31, .10, .035, s * .53, .52, -1.91);
    box(root, seat, .45, .13, .55, s * .39, s > 0 ? .29 : .345, -.30);
    const back = box(root, seat, .45, .60, .13, s * .39, .66, -.59); back.rotation.x = -.13;
    box(root, dark, .29, .14, .12, s * .39, 1.01, -.63);
    const tower = box(root, dark, .062, .43, .086, s * .657, 1.005, -.774);
    tower.rotation.x = .15;
  }
  box(root, dark, 1.45, .18, .25, 0, .74, .62);
  const wind = box(root, glass, 1.39, .59, .025, ...WINDSCREEN); wind.rotation.x = -.56;
  for (const s of [-1, 1]) { const pillar = box(root, trim, .037, .61, .037, s * .706, 1.05, .574); pillar.rotation.x = -.56; }
  box(root, dark, 1.44, .036, .038, 0, 1.30, .419);
  box(root, dark, .19, .065, .04, 0, 1.24, .443);
  box(root, trim, .164, .047, .008, 0, 1.24, .419);
  box(root, dark, .17, .18, .65, 0, .47, -.02);
  const column = new THREE.Group();
  column.position.set(...ROADSTER.cockpit.steering); column.rotation.x = STEERING_TILT; root.add(column);
  const [wx, wy, wz] = ROADSTER.cockpit.steering;
  const dashY = .70, dashZ = .58, dy = dashY - wy, dz = dashZ - wz;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.036, .045, Math.hypot(dy, dz), 12), dark);
  shaft.rotation.x = Math.atan2(dz, dy);
  shaft.position.set(wx, (wy + dashY) * .5, (wz + dashZ) * .5); root.add(shaft);
  const steering = new THREE.Group(); column.add(steering);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(STEERING_RADIUS, .018, 8, 24), dark); steering.add(ring);
  box(steering, trim, .30, .025, .025, 0, 0, 0); box(steering, trim, .025, .16, .025, 0, -.08, 0);
  const [, pedalY, pedalZ] = ROADSTER.cockpit.pedals;
  const accel = box(root, trim, .07, .17, .035, .29, pedalY, pedalZ);
  const brake = box(root, trim, .11, .14, .035, .47, pedalY, pedalZ);
  const doors: THREE.Group[] = [], windows: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const door = new THREE.Group();
    const [x, y, z] = s > 0 ? ROADSTER.pivots.rightDoor : ROADSTER.pivots.leftDoor;
    door.position.set(x, y, z);
    root.add(door); doors.push(door);
    box(door, paint, .094, .446, DOOR_LENGTH - .016, 0, .13, -DOOR_LENGTH * .5);
    box(door, dark, .043, .11, .995, -s * .052, .26, -.54);
    box(door, trim, .025, .025, .17, s * .055, .26, -.82);
    box(door, dark, .175, .095, .17, s * .11, .38, -.06);
    box(door, trim, .146, .068, .012, s * .11, .38, -.151);
    const window = box(door, glass, .025, .52, .83, -s * WINDOW_X, WINDOW_Y, WINDOW_Z); windows.push(window);
  }
  // Rear hinge rotates the two leaves together, then folds the front leaf back.
  const roof = new THREE.Group(); roof.position.set(...ROADSTER.pivots.roof); root.add(roof);
  box(roof, dark, 1.40, .053, REAR_ROOF_LENGTH - .012, 0, ROOF_RISE, REAR_ROOF_LENGTH * .5);
  for (const x of [-.656, .656]) box(roof, dark, .063, .151, .085, x, .067, .043);
  const leaf = new THREE.Group(); leaf.position.set(0, ROOF_RISE + .037, REAR_ROOF_LENGTH); roof.add(leaf);
  box(leaf, dark, 1.40, .053, FRONT_ROOF_LENGTH - .012, 0, -.037, FRONT_ROOF_LENGTH * .5);
  const rearGlass = box(roof, glass, 1.08, .143, .024, 0, .059, .02);
  roof.rotation.x = 0;
  root.traverse((object) => {
    if (object instanceof THREE.Mesh) { object.castShadow = object.material !== glass; object.receiveShadow = true; }
  });
  for (const key of WHEEL_KEYS) wheels[key].traverse((object) => {
    if (object instanceof THREE.Mesh) { object.castShadow = true; object.receiveShadow = true; }
  });
  const clamp = (v: number) => Math.max(0, Math.min(1, v));
  function pose(p: RoadsterPose) {
    doors[0].rotation.y = clamp(p.leftDoor) * DOOR_ANGLE; doors[1].rotation.y = -clamp(p.rightDoor) * DOOR_ANGLE;
    windows[0].position.y = .585 - clamp(p.leftWindow) * .518;
    windows[1].position.y = .585 - clamp(p.rightWindow) * .518;
    windows[0].visible = !p.exploded && !(p.windows & 1);
    windows[1].visible = !p.exploded && !(p.windows & 2);
    wind.visible = !p.exploded && !(p.windows & 4);
    rearGlass.visible = !p.exploded && !(p.windows & 8);
    const t = clamp(p.roof); leaf.rotation.x = roofLeafAngle(t); roof.rotation.x = roofBaseAngle(t);
    steering.rotation.z = p.steering; accel.rotation.x = clamp(p.accel) * .28; brake.rotation.x = clamp(p.brake) * .28;
    lamp.emissiveIntensity = p.exploded ? 0 : p.head * 2;
    tail.emissiveIntensity = p.exploded ? 0 : p.brakeLight * 1.8 + p.head * .32;
    finish.value.setHex(p.exploded ? 0x221f1c : 0x527476);
    inverse.value.copy(root.matrix).invert();
    for (let i = 0; i < marks.length; i++) {
      const d = p.damage?.dents, slot = i * 8;
      marks[i].value.set(d?.[slot] ?? 0, d?.[slot + 1] ?? 0, d?.[slot + 2] ?? 0, d?.[slot + 3] ?? 0);
      strengths[i].value = d?.[slot + 7] ?? 0;
    }
    for (let i = 0; i < fascias.length; i++) fascias[i].visible = !((p.damage?.panels ?? 0) & ROADSTER_FASCIAS[i].bit);
  }
  return { root, wheels, pose, fascias };
}
