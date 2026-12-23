import { NodeIO } from '@gltf-transform/core';
import { Ray, Vector3 } from 'three';
import { readFile } from 'node:fs/promises';

// Work directly on the GLB so bind matrices, animations and the existing actor
// nodes survive exactly. Positions are in the mesh's bind space in metres.
const [input, atlas, output] = process.argv.slice(2);
const io = new NodeIO();
const doc = await io.read(input);
const root = doc.getRoot();
const texture = doc.createTexture('hero_taper_atlas').setMimeType('image/png')
  .setImage(await readFile(atlas));
const tau = Math.PI * 2;

function scalpSampler(mesh) {
  const triangles = [];
  for (const p of mesh.listPrimitives().filter(p => /_head$/.test(p.getMaterial().getName()))) {
    const position = p.getAttribute('POSITION');
    const index = p.getIndices().getArray();
    for (let i = 0; i < index.length; i += 3) {
      const triangle = Array.from(index.subarray(i, i + 3), j => new Vector3().fromArray(position.getElement(j, [])));
      if (triangle.some(v => v.y > 1.638) && triangle.every(v => Math.abs(v.x) < .099)) {
        triangles.push(triangle);
      }
    }
  }
  const center = new Vector3(0, 1.713, -.019);
  const hit = new Vector3();
  return (azimuth, t, lift = 0) => {
    const front = Math.cos(azimuth);
    const side = Math.abs(Math.sin(azimuth));
    const limit = 1.58 - .55 * front - .14 * side +
      .075 * Math.cos(3 * azimuth + .3) + .014 * Math.cos(13 * azimuth + .4);
    const angle = Math.max(.001, t) * limit;
    const normal = new Vector3(
      Math.sin(angle) * Math.sin(azimuth),
      Math.cos(angle),
      Math.sin(angle) * front,
    );
    const ray = new Ray(center, normal);
    let distance = 0;
    for (const [a, b, c] of triangles) {
      if (ray.intersectTriangle(a, b, c, false, hit)) {
        // Ears protrude beyond the head. Keep the sideburns over the temple.
        const length = hit.distanceTo(center);
        if (length < .126 && (side < .84 || Math.abs(hit.x) < .084)) {
          distance = Math.max(distance, length);
        }
      }
    }
    if (!distance) throw new Error(`Scalp miss at azimuth ${azimuth} and depth ${t}`);
    return { point: ray.at(distance + lift, new Vector3()), normal };
  };
}

function hairMesh(node) {
  const mesh = node.getMesh();
  const old = mesh.listPrimitives().find(p => /opacity/.test(p.getMaterial().getName()));
  const material = old.getMaterial();
  material.setBaseColorTexture(texture).setBaseColorFactor([1, 1, 1, 1])
    .setName('m013_opacity').setMetallicFactor(0).setRoughnessFactor(.88)
    .setAlphaMode('MASK').setAlphaCutoff(.38).setDoubleSided(true);

  const sample = scalpSampler(mesh);
  const vertices = [], normals = [], uv = [], indices = [];
  const close = node.getName() === 'near';
  const segments = close ? 88 : 52;
  const rings = close ? 21 : 13;
  const vertex = ({point,normal}, u, v) => {
    vertices.push(...point);
    normals.push(...normal);
    uv.push(u, v);
    return vertices.length / 3 - 1;
  };
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    for (let i = 0; i <= segments; i++) {
      const azimuth = tau * i / segments;
      const upper = Math.max(0, 1 - t / .91);
      const height = .00045 + upper ** 1.5 * (.0024 + .001 * Math.cos(azimuth - .33));
      const a = vertex(sample(azimuth, t, height), .004 + i / segments * .490, .005 + t * .988);
      const stride = segments + 1;
      if (!ring || !i) continue;
      if (ring > 1) indices.push(a - stride - 1, a - 1, a - stride);
      indices.push(a - stride, a - 1, a);
    }
  }

  let randState = 92;
  const random = () => ((randState = (Math.imul(1664525, randState) + 1013904223) >>> 0) / 4294967296);
  const cardCount = close ? 460 : 112;
  for (let i = 0; i < cardCount; i++) {
    const crown = i < cardCount * .46;
    const azimuth = random() * tau;
    const t = crown ? .06 + random() * .57 : .36 + random() ** .54 * .56;
    const upper = Math.max(0, 1 - t / .98);
    const span = Math.min(.995 - t, .08 + random() * (crown ? .40 : .13));
    const width = (.022 + random() * .040) * (1 + (1 - t) * .82);
    const sweep = (.12 + random() * .53) * (1 - .62 * t);
    const liftScale = crown ? .010 + .020 * random() : .0025 + .0048 * random();
    const card = i % 4;
    for (let rung = 0; rung < 5; rung++) {
      const f = rung / 4;
      const depth = t + f * span;
      const az = azimuth + (Math.sin(azimuth + .8) * .8 + .48) * sweep * f -
        Math.sin(f * Math.PI) * .12;
      const scalp = Math.max(0, 1 - depth / .91) ** 1.5 *
        (.0024 + .001 * Math.cos(az - .33));
      const rise = Math.sin(Math.PI * f * .84) * liftScale * upper;
      const lift = .00040 + scalp + rise;
      for (const side of [-1, 1]) {
        const bend = side * width * (1 - f * .48);
        const point = sample(az + bend, depth, lift);
        const a = vertex(point, .5 + (card + (side < 0 ? .015 : .985)) / 8, .994 - f * .985);
        if (rung && side === 1) indices.push(a - 3, a - 1, a - 2, a - 2, a - 1, a);
      }
    }
  }

  const skin = node.getSkin();
  const head = skin.listJoints().findIndex(j => j.getName() === 'Bip01_Head');
  if (head < 0) throw new Error('Expected Bip01_Head on the source skin');
  const count = vertices.length / 3;
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    joints[i * 4] = head;
    weights[i * 4] = 1;
  }
  const accessor = (type, data) => doc.createAccessor().setType(type).setArray(data).setBuffer(root.listBuffers()[0]);
  old.setIndices(accessor('SCALAR', new Uint16Array(indices)))
    .setAttribute('POSITION', accessor('VEC3', new Float32Array(vertices)))
    .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
    .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uv)))
    .setAttribute('JOINTS_0', accessor('VEC4', joints))
    .setAttribute('WEIGHTS_0', accessor('VEC4', weights));
}

for (const node of root.listNodes().filter(n => n.getMesh() && ['near', 'far'].includes(n.getName()))) {
  hairMesh(node);
  const faces = node.getMesh().listPrimitives().reduce((sum, p) => sum + p.getIndices().getCount() / 3, 0);
  if (node.getName() === 'near' && faces > 35000) throw new Error('Near triangle budget exceeded');
  console.log(node.getName(), faces);
}
for (const tex of root.listTextures()) {
  if (!tex.listParents().some(parent => parent.propertyType === 'Material')) tex.dispose();
}
await io.write(output, doc);
