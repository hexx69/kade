// node lab/build-quay.mjs
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';

let seed = 7234;
function random(min = 0, max = 1) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return min + (max - min) * seed / 4294967296;
}

function stone(x, y, z, width, height, depth, chipped, lean = 0, bevelLimit = .085) {
  const w = width / 2, d = depth / 2;
  const clip = Array.from({ length: 4 }, () => random(.35, 1) * chipped);
  const rim = [
    [-w + clip[0], -d], [w - clip[1], -d], [w, -d + clip[1]], [w, d - clip[2]],
    [w - clip[2], d], [-w + clip[3], d], [-w, d - clip[3]], [-w, -d + clip[0]],
  ];
  if (bevelLimit < .02) {
    for (const edge of [6, 4, 2, 0]) {
      const left = rim[edge], right = rim[edge + 1];
      const axis = edge % 4 === 0 ? 1 : 0;
      const dent = (left[axis] < 0 ? 1 : -1) * random(.003, .018);
      rim.splice(edge + 1, 0, [
        (left[0] + right[0]) / 2 + (axis === 0 ? dent : 0),
        (left[1] + right[1]) / 2 + (axis === 1 ? dent : 0),
      ]);
    }
  }
  const vertices = [];
  const bevel = Math.min(chipped * .41, height * .18, bevelLimit);
  for (const [level, inset] of [[-height, 0], [-bevel, 0], [0, bevel]]) {
    for (const [u, v] of rim) {
      vertices.push(x + u * (1 - inset / w) + lean * (1 + level / height),
        y + level - random(0, bevel * .50), z + v * (1 - inset / d));
    }
  }
  vertices.push(x + lean, y - bevel * .38, z);
  const indices = [];
  const n = rim.length;
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    for (const j of [0, n]) indices.push(j + i, j + i + n, j + next, j + next, j + i + n, j + next + n);
    indices.push(2 * n + next, 2 * n + i, 3 * n);
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  mesh.setIndex(indices);
  const facets = mesh.toNonIndexed();
  facets.computeVertexNormals();
  return facets;
}

const groups = { paving: [], blocks: [], cliff: [], farCliff: [], thyme: [], thymeFlowers: [], petals: [], cracks: [], foam: [] };
function plant(x, y, z) {
  // Flat leaves on short woody stems identify thyme against the taller grass.
  if (Math.sin(x * 49 + z * 31) > .53) {
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5, h = random(.055, .106);
      const dx = Math.cos(a) * .056, dz = Math.sin(a) * .056;
      const start = new THREE.Vector3(x, y, z), tip = new THREE.Vector3(x + dx, y + h, z + dz);
      const stem = new THREE.CylinderGeometry(.0021, .0032, start.distanceTo(tip), 4);
      stem.rotateX(Math.atan2(dz, h));
      stem.rotateZ(-Math.atan2(dx, h));
      groups.thyme.push(stem.translate(x + dx / 2, y + h / 2, z + dz / 2).toNonIndexed());
      for (const side of [-1, 1]) {
        groups.thyme.push(new THREE.SphereGeometry(1, 5, 3).scale(.022, .005, .010)
          .rotateY(a).translate(x + dx * .6 + side * dz * .25, y + h * .62, z + dz * .6 - side * dx * .25).toNonIndexed());
      }
      groups.thymeFlowers.push(new THREE.IcosahedronGeometry(.012, 0).scale(1, .62, 1).translate(tip.x, tip.y, tip.z));
    }
    return;
  }
  const blade = new THREE.PlaneGeometry(.028, .14, 1, 2);
  for (let i = 0; i < 7; i++) {
    const g = blade.clone();
    const p = g.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const h = p.getY(j) + .07;
      p.setXYZ(j, p.getX(j) * (1 - h * 6.5) + h * h * 4, h * random(.7, 1.25), 0);
    }
    g.computeVertexNormals();
    groups.thyme.push(g.rotateY(random(0, 6.28)).translate(x + random(-.045, .045), y, z + random(-.04, .04)).toNonIndexed());
  }
}

function paving(x0, x1, z0, z1, base, rowMin, rowMax, stair = false) {
  for (let z = z0; z < z1 - .001;) {
    const remaining = z1 - z;
    const depth = remaining < rowMax + .25 ? remaining : random(rowMin, rowMax);
    for (let x = x0; x < x1 - .001;) {
      const gap = x1 - x;
      const width = gap < 1.8 ? gap : random(.58, 1.75);
      const cx = x + width / 2, cz = z + depth / 2;
      const rut = Math.exp(-((cx + 1.4 + .45 * Math.sin(cz * .35)) ** 2) / 1.8) * .038;
      const y = base - rut + random(-.009, .009);
      groups.paving.push(stone(cx, y, cz, width - .009, stair ? .335 : .115, depth - .008, random(.014, .070), 0, .013));
      if (random() < .35 && Math.abs(cx + 1.2) > 1.25) plant(x + .025, base - .048, z + random(.02, depth - .02));
      if (random() < .35) {
        const points = [], length = Math.min(width * .8, random(.23, .65));
        const zz = cz + random(-.25, .25) * depth;
        for (let j = 0; j < 5; j++) {
          const u = cx + (j / 4 - .5) * length, v = zz + j * .016 + random(-.08, .08);
          points.push(u, y + .003, v, u, y + .003, v + random(.006, .015) * (1 - j / 5));
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
        g.setIndex([0,1,2,1,3,2,2,3,4,3,5,4,4,5,6,5,7,6,6,7,8,7,9,8]);
        const ribbon = g.toNonIndexed();
        ribbon.computeVertexNormals();
        groups.cracks.push(ribbon);
      }
      x += width;
    }
    z += depth;
  }
}

paving(-6, 7, -2, 13, 12, .55, .96);
paving(-6, 3, -26, -14, 6, .46, .83);
for (let i = 0; i < 20; i++) paving(-4.4, 2, -2.65 - i * .6, -2.035 - i * .6, 12 - i * .30, .6, .72, true);

function wall(x, z0, z1, bottom, top, depth) {
  for (let y = bottom; y < top - .01;) {
    const height = Math.min(random(.30, .52), top - y);
    for (let z = z0; z < z1 - .01;) {
      const length = z1 - z < 1.65 ? z1 - z : random(.62, 1.6);
      groups.blocks.push(stone(x + random(-.04, .045), y + height, z + length / 2,
        depth, height - .017, length - .019, random(.028, .10), random(-.045, .045)));
      z += length;
    }
    y += height;
  }
}
wall(10.04, -14.9, 10.7, 5.6, 17.45, .38);
wall(-5.81, -1.8, 12.8, 6.2, 11.94, .30);
wall(-5.88, -25.8, -14.05, .12, 5.97, .28);
for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
  const z = -3 - i * 2, top = 12 + .43 - i * 1.02;
  wall(-1.2 + side * 3.5, z - .99, z + .99, top - 1.74, top, .61);
}

const breakwater = [];
for (let x = -21; x < -6; x += 1.05) {
  const z = -25.5 + .036 * (x + 8) ** 2;
  const foundation = stone(x, 2.52, z, 1.056, 2.95, 2.05, .082);
  breakwater.push(foundation);
  groups.blocks.push(foundation);
  for (let row = 0; row < 3; row++) {
    const lean = (row % 2 ? -.18 : .16);
    groups.blocks.push(stone(x + lean, 2.38 - row * .38, z + 1.03, 1.028, .352, .33, .075));
  }
  groups.paving.push(stone(x, 2.64, z, 1.026, .22, 2.21, .079));
  if (Math.round(x) % 4 === 0) groups.blocks.push(stone(x, 3.28, z + .55, .27, .66, .28, .04));
}

const outcrops = [
  [-6, -2, 6, 6, 13, 9], [-8.5, -3, -4, 5, 8, 8], [-7, -2, -18, 5, 6, 9],
  [-15.7, -1.1, -14.4, 3.3, 2.3, 2.6], [3, -2, -28, 8, 8, 7], [12, -3, -30, 9, 24, 9], [16, -4, -46, 12, 39, 14],
  [-1, -2, -30, 7, 5, 5], [-34, -1, -78, 7.5, 5, 5], [-41, -1, -84, 4.5, 3, 3],
  [-14, -1, -120, 7.5, 5, 5], [22, -2, -150, 13.5, 9, 9],
  [14, -2, -375, 69, 105, 49], [62, -2, -372, 63, 76, 52],
  [-48, -3, -385, 53, 55, 43], [118, -3, -400, 59, 49, 48], [-17, -2, -331, 39, 26, 29],
];

function fracturedPillar(width, height, depth) {
  const sides = 8;
  const heading = random(-.4, .4);
  const facets = Array.from({ length: sides }, (_, i) => {
    const angle = i / sides * Math.PI * 2 + random(-.24, .24) + heading;
    const radius = random(.71, 1.19);
    return [Math.cos(angle) * radius * width * .5, Math.sin(angle) * radius * depth * .5, random(-.10, .1)];
  });
  const points = [], triangles = [];
  const ledge = random(.28, .65), lean = width * random(-.26, .26);
  const shelves = [[0, 1.04], [ledge * .55, 1.03], [ledge - .055, 1.02], [ledge, .89], [.84, .85], [.96, .76], [1, .61]];
  for (const [level, taper] of shelves) {
    for (const [x, z, shear] of facets) {
      const offset = (level ? shear * .36 + random(-.016, .016) : 0) * height;
      const shift = Math.sin(level * 2.1) * lean;
      points.push(x * taper + shift, level * height + offset, z * taper + shift * .28);
    }
  }
  for (let j = 0; j < shelves.length - 1; j++) for (let i = 0; i < sides; i++) {
    const a = j * sides + i, b = j * sides + (i + 1) % sides;
    triangles.push(a, a + sides, b, b, a + sides, b + sides);
  }
  const cap = (shelves.length - 1) * sides;
  points.push(lean * .85, height * .987, 0);
  for (let i = 0; i < sides; i++) triangles.push(cap + (i + 1) % sides, cap + i, cap + sides);
  const g = new THREE.BufferGeometry();
  g.setIndex(triangles);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  const faces = g.toNonIndexed();
  faces.computeVertexNormals();
  return faces;
}

for (const [x, y, z, rx, height, rz] of outcrops) {
  const cliff = rz > 24;
  const target = cliff ? groups.farCliff : groups.cliff;
  for (let i = 0; i < (cliff ? 45 : 28); i++) {
    const angle = random(0, Math.PI * 2), radius = Math.sqrt(random());
    const bx = x + Math.cos(angle) * rx * radius, bz = z + Math.sin(angle) * rz * radius;
    const h = height * (1 - .66 * radius ** 2) * random(.6, 1.02);
    const w = rx * random(.22, .56), d = rz * random(.23, .58);
    target.push(fracturedPillar(w, h, d).rotateZ(random(-.18, .15)).rotateY(angle * .38).translate(bx, y, bz));
    if (i % 3 === 0) {
      target.push(fracturedPillar(w * .73, h * random(.21, .40), d * .73)
        .rotateZ(random(-.53, .43)).rotateY(angle).translate(bx - w * .24, y, bz + d * .3));
    }
  }
}

for (const [x, y, z] of [[-5.7, 12, 2], [4.3, 12, -1.5], [-4.23, 10.5, -5.3], [-4.8, 6, -20.5]]) {
  for (let i = 0; i < 44; i++) {
    const radius = random(.02, .65), angle = random(0, Math.PI * 2);
    groups.petals.push(new THREE.CircleGeometry(random(.012, .034), 5).rotateX(-Math.PI / 2 + random(-.3, .3))
      .rotateY(angle).translate(x + Math.cos(angle) * radius, y + random(.011, .028), z + Math.sin(angle) * radius).toNonIndexed());
  }
}

// Slice all shoreline relief at sea level so foam follows each exposed edge.
for (const part of [...groups.cliff, ...groups.farCliff, ...breakwater, stone(-1.5, 5.58, -20, 8.95, 6.05, 11.95, .08)]) {
  const pos = part.attributes.position;
  const vertices = [];
  for (let i = 0; i < pos.count; i += 3) {
    const cut = [];
    for (let j = 0; j < 3; j++) {
      const a = i + j, b = i + (j + 1) % 3;
      const ay = pos.getY(a) - .08, by = pos.getY(b) - .08;
      if ((ay < 0) === (by < 0)) continue;
      const t = ay / (ay - by);
      cut.push([THREE.MathUtils.lerp(pos.getX(a), pos.getX(b), t), THREE.MathUtils.lerp(pos.getZ(a), pos.getZ(b), t)]);
    }
    if (cut.length !== 2) continue;
    const [[x, z], [u, v]] = cut;
    const length = Math.hypot(u - x, v - z);
    if (length < .03) continue;
    const nx = (v - z) / length, nz = (x - u) / length;
    for (const [a, b, c] of [[x,z,-.20],[u,v,-.20],[x,z,.20],[u,v,-.20],[u,v,.20],[x,z,.20]]) {
      vertices.push(a + nx * c, .075, b + nz * c);
    }
  }
  if (vertices.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    g.computeVertexNormals();
    groups.foam.push(g);
  }
}

const scene = new THREE.Scene();
for (const [name, parts] of Object.entries(groups)) {
  for (const part of parts) part.deleteAttribute('uv');
  const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(parts)), new THREE.MeshStandardMaterial());
  mesh.name = name;
  scene.add(mesh);
}
// GLTFExporter uses the browser FileReader interface to finish writing its binary buffer.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const binary = await new GLTFExporter().parseAsync(scene, { binary: true });
await writeFile(new URL('./public/quay-relief.glb', import.meta.url), new Uint8Array(binary));
