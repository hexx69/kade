import * as THREE from "three/webgpu";
import { attribute, positionLocal, sin, vec3 } from "three/tsl";
import { time } from "./materials.ts";
import { painted } from "./life.ts";

type Part = Parameters<typeof painted>[0][number];
const beam = (x: number, y: number, z: number, a: number, b: number, c: number) =>
  new THREE.BoxGeometry(a, b, c).translate(x, y, z);
const rope = (points: THREE.Vector3[], r: number, count = 14) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), count, r, 5, false);
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function washing(ink: THREE.Material) {
  const parts: Part[] = [[rope([at(-1.75, .17, 0), at(0, 0, 0), at(1.75, .17, 0)], .011), "#5d5546"]];
  const garments = [
    { x: -1.12, width: .58, drop: .62, dye: "#c7c4ab" },
    { x: -.30, width: .53, drop: .89, dye: "#7b8a84" },
    { x: .59, width: .88, drop: .64, dye: "#d1bba1" },
    { x: 1.26, width: .27, drop: .41, dye: "#9b7255" },
  ];
  for (const [i, cloth] of garments.entries()) {
    const g = new THREE.PlaneGeometry(cloth.width, cloth.drop, 8, 8), p = g.getAttribute("position");
    for (let j = 0; j < p.count; j++) {
      const x = p.getX(j), y = p.getY(j) - cloth.drop / 2, u = -y / cloth.drop;
      const sag = .17 * ((x + cloth.x) / 1.75) ** 2;
      p.setXYZ(j, cloth.x + x + Math.sin(y * 4 + i) * u * .04, y + sag, Math.sin(x * 29 + i) * .047 * u);
    }
    g.computeVertexNormals();
    parts.push([g, cloth.dye]);
    for (const side of [-1, 1])
      parts.push([beam(cloth.x + side * cloth.width * .36, .16 * (cloth.x / 1.75) ** 2, .017, .022, .056, .031), "#80725c"]);
  }
  const g = painted(parts), p = g.getAttribute("position"), weights = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) weights[i] = Math.max(0, -p.getY(i));
  g.setAttribute("sway", new THREE.BufferAttribute(weights, 1));
  const mat = ink.clone() as THREE.MeshLambertNodeMaterial, w = attribute("sway", "float");
  mat.side = THREE.DoubleSide;
  const gust = sin(time.mul(.7).add(positionLocal.x.mul(.19))).mul(.45).add(.8);
  mat.positionNode = positionLocal.add(vec3(
    gust.mul(w).mul(.08), sin(time.mul(2.1).add(positionLocal.x.mul(13))).mul(w).mul(.075),
    gust.mul(w).mul(.19).add(sin(time.mul(5.1).add(positionLocal.x.mul(13)).add(positionLocal.y.mul(11))).mul(w).mul(.125)),
  ));
  const line = new THREE.Mesh(g, mat);
  line.position.set(-7.05, 3.4, -23.12);
  return line;
}

function hull(ink: THREE.Material) {
  const parts: Part[] = [];
  const shades = ["#625141", "#765a46", "#8b674e", "#a27d5a", "#625745"];
  const row = (height: number, i: number, side: number) => {
    const z = (i / 14 * 2 - 1) * 1.75, u = Math.abs(z / 1.75), lift = Math.pow(u, 4) * .30;
    return [side * (.065 + height * 1.43) * Math.pow(1 - u, .57), height + lift, z];
  };
  for (let j = 0; j < 5; j++) {
    const vertices: number[] = [];
    for (const side of [-1, 1]) for (let i = 0; i < 14; i++) {
      const a = row(j * .088, i, side), b = row(j * .088, i + 1, side);
      const c = row((j + 1) * .088, i, side), d = row((j + 1) * .088, i + 1, side);
      vertices.push(...a, ...b, ...c, ...c, ...b, ...d, ...a, ...c, ...b, ...c, ...d, ...b);
    }
    const geo = new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    parts.push([geo, shades[j]]);
  }
  for (const z of [-.85, 0, .76]) parts.push([beam(0, .375, z, .94 - Math.abs(z) * .42, .058, .19), "#8d765b"]);
  parts.push([beam(0, .153, 0, .47, .047, 2.1), "#645541"]);
  for (const side of [-1, 1])
    parts.push([rope(Array.from({ length: 15 }, (_, i) => at(...row(.44, i, side) as [number, number, number])), .025), "#ac9470"]);
  const boat = new THREE.Mesh(painted(parts), ink);
  boat.position.set(4.85, -.96, -31.3);
  boat.rotation.order = "YXZ";
  return boat;
}

export function harbourDetails(root: THREE.Group, ink: THREE.Material) {
  root.add(washing(ink));
  const boat = hull(ink), tie = at(3.77, .37, -29.72), tip = at(0, .67, -1.6);
  const cord = new THREE.Mesh(painted([
    [rope([at(0, 0, 0), at(0, -.24, .42), at(0, 0, 1)], .015), "#75644c"],
  ]), ink);
  const puff = painted([
    [new THREE.IcosahedronGeometry(.2, 0).scale(1, 1.28, .8), "#a49c86"],
    [new THREE.IcosahedronGeometry(.135, 0).scale(1.3, 1.1, 1).translate(.09, .12, 0), "#b4ab95"],
  ]);
  const chimney = new THREE.Mesh(painted([
    [beam(0, .14, 0, .33, .45, .32), "#8a7561"],
    [beam(0, .37, 0, .43, .09, .41), "#705d49"],
  ]), ink);
  chimney.position.set(12.0, 4.28, -22.0);
  const vapor = ink.clone() as THREE.MeshLambertNodeMaterial;
  vapor.transparent = true;
  vapor.opacity = .48;
  vapor.depthWrite = false;
  const smoke = new THREE.InstancedMesh(puff, vapor, 5), pose = new THREE.Object3D(), end = new THREE.Vector3();
  smoke.frustumCulled = false;
  root.add(boat, cord, chimney, smoke);
  let last = -1;
  return (t: number, camera: THREE.Vector3, compiling: boolean) => {
    const tick = Math.floor(t * 5), far = tick !== last;
    last = tick;
    if (compiling || far || camera.distanceToSquared(boat.position) < 45 ** 2) {
      const wave = t * 1.78;
      boat.position.y = -.96 + Math.sin(wave) * .122;
      boat.rotation.set(Math.sin(wave + .53) * .079, 1.26 + Math.sin(t * .49) * .047, Math.sin(wave * .9 + 1.25) * .103);
      boat.updateMatrix();
      end.copy(tip).applyMatrix4(boat.matrix).sub(tie);
      const d = end.length();
      cord.position.copy(tie);
      cord.rotation.set(-Math.asin(end.y / d), Math.atan2(end.x, end.z), 0, "YXZ");
      cord.scale.set(1, Math.min(1.2, d), d);
    }
    if (compiling || far || camera.distanceToSquared(chimney.position) < 45 ** 2) {
      const gust = .8 + .45 * Math.sin(t * .7 + chimney.position.x * .19 + chimney.position.z * .13);
      for (let i = 0; i < 5; i++) {
        const age = (t * .19 + i / 5) % 1;
        pose.position.set(chimney.position.x + age * age * gust * 2.1, 4.73 + age * 2.45, -22 + Math.sin(age * 4 + t * .9) * age * .26);
        pose.rotation.set(t * .22, i * 2.74, t * .43);
        pose.scale.setScalar((.23 + age * 2.36) * Math.sin(Math.PI * age) ** .52);
        pose.updateMatrix(); smoke.setMatrixAt(i, pose.matrix);
      }
      smoke.instanceMatrix.needsUpdate = true;
    }
  };
}
