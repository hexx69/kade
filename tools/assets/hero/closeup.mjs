// Run "extract" on the current player, generate the maps and hair, then "build"
// from the hair pass. Reuse the source joints, bind matrices, and material slots.
import { NodeIO } from '@gltf-transform/core';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Ray, Triangle, Vector3 } from 'three';

const [mode, input, maps, output] = process.argv.slice(2);
const io = new NodeIO();
const doc = await io.read(input);
const root = doc.getRoot();
if (mode === 'extract') {
  await mkdir(maps, { recursive: true });
  for (const texture of root.listTextures()) {
    if (/^m013_(head|body)_(color|normal)\.jpg$/.test(texture.getName())) {
      await writeFile(join(maps, texture.getName()), texture.getImage());
    }
  }
  process.exit(0);
}
if (mode !== 'build') throw new Error('Use extract or build');
for (const part of ['body', 'head']) {
  const material = root.listMaterials().find(m => m.getName() === 'm013_' + part);
  const color = material.getBaseColorTexture().setImage(await readFile(join(maps, part + '-color.jpg')));
  material.getNormalTexture().setName(part + '_normal_roughness').setMimeType('image/png')
    .setImage(await readFile(join(maps, part + '-surface.png')));
  if (part === 'head') root.listMaterials().find(m => m.getName() === 'hero_eye').setBaseColorTexture(color);
}

const smooth = (lo, hi, x) => {
  const v = Math.max(0, Math.min(1, (x - lo) / (hi - lo)));
  return v * v * (3 - 2 * v);
};
const gaussian = (d, w) => Math.exp(-((d / w) ** 2));
const mix = (a, b, t) => a + (b - a) * t;
const vertexOf = (primitive, i, names) => {
  const position = primitive.getAttribute('POSITION').getElement(i, []);
  const normal = primitive.getAttribute('NORMAL').getElement(i, []);
  const uv = primitive.getAttribute('TEXCOORD_0').getElement(i, []);
  const j = primitive.getAttribute('JOINTS_0').getElement(i, []);
  const w = primitive.getAttribute('WEIGHTS_0').getElement(i, []);
  return { position, normal, uv, j, w, bone: names[j[w.indexOf(Math.max(...w))]] };
};

function blendVertices(vertices, weights) {
  const blend = key => vertices[0][key].map((_, j) => vertices.reduce((n, v, i) => n + v[key][j] * weights[i], 0));
  const skin = new Map();
  for (const [i, v] of vertices.entries()) {
    for (const [k, j] of v.j.entries()) skin.set(j, (skin.get(j) ?? 0) + v.w[k] * weights[i]);
  }
  const best = [...skin].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = best.reduce((n, v) => n + v[1], 0);
  while (best.length < 4) best.push([0, 0]);
  return {
    position: blend('position'), normal: new Vector3(...blend('normal')).normalize().toArray(), uv: blend('uv'),
    j: best.map(v => v[0]), w: best.map(v => v[1] / total), bone: vertices[0].bone,
  };
}

function faceFit(vertex, eye) {
  const [x, y, z] = vertex.position;
  if (eye || z < .018 || y < 1.58) return;
  const face = smooth(.022, .078, z);
  const ocular = gaussian(Math.abs(x) - .033, .025) * gaussian(y - 1.687, .023);
  const jaw = gaussian(y - 1.614, .033) * smooth(.035, .061, Math.abs(x));
  vertex.position[0] = x * (1 + jaw * .035) + face * .0015 * gaussian(y - 1.65, .047);
  vertex.position[1] = y - face * ocular * (y - 1.687) * .16;
  vertex.position[2] = z - face * .0036 * gaussian(y - 1.655, .020) * gaussian(x, .018) +
    .0023 * face * gaussian(y - 1.664, .034) * gaussian(Math.abs(x) - .047, .02);
}

function clothFlex(vertex) {
  const [x, y, z] = vertex.position;
  const [u, v] = vertex.uv;
  if (/Hand|Finger/.test(vertex.bone)) return [0, 0, 0, 0];
  const arm = /Forearm|UpperArm/.test(vertex.bone);
  const front = smooth(.01, .09, z);
  const nearEdge = gaussian(Math.abs(x) - .061, .034) * front * smooth(.017, .060, Math.abs(u - .50));
  const hem = !arm && v > .16 ? smooth(.842, .899, y) * (1 - smooth(.905, 1.14, y)) : 0;
  const sleeve = arm ? gaussian(Math.abs(x) - .49, .092) * smooth(.015, .15, v) : 0;
  const cuff = arm ? gaussian(Math.abs(x) - .579, .065) : 0;
  const knee = /Thigh|Calf/.test(vertex.bone) ? gaussian(y - .494, .115) : 0;
  return [hem, nearEdge * smooth(.89, 1.03, y) * (1 - smooth(1.38, 1.50, y)), cuff, x < 0 ? -(sleeve + knee * 2) : sleeve + knee * 2];
}

const make = (type, data) => doc.createAccessor().setType(type).setArray(data).setBuffer(root.listBuffers()[0]);
const ray = new Ray(new Vector3(), new Vector3(0, 0, -1));
const triangle = new Triangle(), point = new Vector3(), bary = new Vector3();

function trim(vertices, triangles, indices) {
  // Sample the original front panels in bind space and carry their interpolated
  // weights through the raised facing. Both rows follow the garment motion mask.
  for (const side of [-1, 1]) {
    let previous = -1;
    for (let row = 0; row <= 33; row++) {
      const y = mix(.903, 1.395, row / 33);
      const width = mix(.058, .102, smooth(1.19, 1.40, y));
      let nearest = .038, sample;
      ray.origin.set(side * width, y, .45);
      for (const ids of triangles) {
        const found = ids.map(i => vertices[i]);
        if (found.some(v => /Arm|Hand|Finger/.test(v.bone))) continue;
        triangle.a.fromArray(found[0].position);
        triangle.b.fromArray(found[1].position);
        triangle.c.fromArray(found[2].position);
        if (ray.intersectTriangle(triangle.a, triangle.b, triangle.c, false, point) && point.z > nearest) {
          nearest = point.z;
          sample = blendVertices(found, triangle.getBarycoord(point, bary).toArray());
        }
      }
      if (!sample) { previous = -1; continue; }
      const first = vertices.length;
      for (let col = 0; col < 3; col++) {
        const vertex = { ...sample, position: [...sample.position], uv: [sample.uv[0] + side * col * .002, sample.uv[1]] };
        vertex.position[0] += side * col * .0020;
        vertex.position[2] += col === 1 ? .0034 : .0008;
        vertices.push(vertex);
      }
      if (previous >= 0) {
        for (let col = 0; col < 2; col++) {
          const a = previous + col, b = first + col;
          indices.push(...(side === 1 ? [a, b + 1, b, a, a + 1, b + 1] : [a, b, b + 1, a, b + 1, a + 1]));
        }
      }
      previous = first;
    }
  }
}

for (const node of root.listNodes().filter(n => n.getMesh() && ['near', 'far'].includes(n.getName()))) {
  const mesh = node.getMesh();
  const close = node.getName() === 'near';
  const names = node.getSkin().listJoints().map(n => n.getName());
  const grouped = Map.groupBy(mesh.listPrimitives(), p => p.getMaterial());
  for (const [material, parts] of grouped) {
    const kind = material.getName();
    if (kind.includes('opacity')) continue;
    const isBody = kind.endsWith('body');
    const isEye = kind.includes('eye');
    const vertices = [], triangles = [], indices = [], mids = new Map();
    const attributes = new Map();
    for (const part of parts) {
      const key = part.getAttribute('POSITION');
      if (!attributes.has(key)) attributes.set(key, new Map());
      const remap = attributes.get(key);
      const ids = part.getIndices().getArray();
      for (let i = 0; i < ids.length; i += 3) {
        triangles.push(Array.from(ids.subarray(i, i + 3), index => {
          if (!remap.has(index)) {
            const vertex = vertexOf(part, index, names);
            if (!isBody) faceFit(vertex, isEye);
            remap.set(index, vertices.push(vertex) - 1);
          }
          return remap.get(index);
        }));
      }
    }
    const midpoint = (a, b) => {
      const key = Math.min(a, b) + ':' + Math.max(a, b);
      if (!mids.has(key)) mids.set(key, vertices.push(blendVertices([vertices[a], vertices[b]], [.5, .5])) - 1);
      return mids.get(key);
    };
    for (const [a, b, c] of triangles) {
      const clothes = isBody && ![a, b, c].every(i => /Hand|Finger/.test(vertices[i].bone));
      if (close && clothes) {
        const ab = midpoint(a, b), bc = midpoint(b, c), ca = midpoint(c, a);
        indices.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      } else indices.push(a, b, c);
    }
    if (close && isBody) trim(vertices, triangles, indices);
    const primitive = doc.createPrimitive().setMaterial(material);
    for (const [semantic, key, type, ArrayType] of [
      ['POSITION', 'position', 'VEC3', Float32Array], ['NORMAL', 'normal', 'VEC3', Float32Array],
      ['TEXCOORD_0', 'uv', 'VEC2', Float32Array], ['JOINTS_0', 'j', 'VEC4', Uint8Array],
      ['WEIGHTS_0', 'w', 'VEC4', Float32Array],
    ]) {
      primitive.setAttribute(semantic, make(type, new ArrayType(vertices.flatMap(v => v[key]))));
    }
    if (isBody) primitive.setAttribute('_HERO_FLEX', make('VEC4',
      new Float32Array(vertices.flatMap(v => close ? clothFlex(v) : [0, 0, 0, 0]))));
    primitive.setIndices(make('SCALAR', new Uint16Array(indices)));
    mesh.addPrimitive(primitive);
    for (const part of parts) part.dispose();
  }
  const triangles = mesh.listPrimitives().reduce((n, p) => n + p.getIndices().getCount() / 3, 0);
  if (triangles > 35000 || mesh.listPrimitives().length > 4) throw new Error('Hero draw budget exceeded');
  console.log(node.getName(), triangles, 'triangles;', mesh.listPrimitives().length, 'primitives');
}
for (const accessor of root.listAccessors()) {
  if (!accessor.listParents().some(p => p !== root)) accessor.dispose();
}
if (root.listTextures().some(t => Math.max(...t.getSize()) > 2048)) throw new Error('Hero atlas too large');
await io.write(output, doc);
