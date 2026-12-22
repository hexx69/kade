import { copyFile, mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { join, basename, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  AnimationClip, AnimationMixer, Box3, BufferAttribute, DoubleSide, Group,
  LoadingManager, Matrix4, MeshStandardMaterial, Quaternion, QuaternionKeyframeTrack,
  Skeleton, Texture, Vector3, VectorKeyframeTrack,
} from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { NodeIO } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';

const here = dirname(fileURLToPath(import.meta.url));
const output = process.env.KADE_PEOPLE_OUTPUT || join(here, '../../../raw/people');
const scratch = process.argv[2] || '/tmp/kade-people';
const sources = JSON.parse(await readFile(join(here, 'sources.json'), 'utf8'));
const io = new NodeIO();
await MeshoptSimplifier.ready;

globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const manager = new LoadingManager();
manager.addHandler(/.*/, {
  setPath(path) { this.path = path; },
  load(path) {
    const texture = new Texture();
    texture.userData.file = basename(path.replaceAll('\\', '/'));
    return texture;
  },
});

async function loadFbx(path) {
  const data = await readFile(path);
  const scene = new FBXLoader(manager).parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  scene.updateMatrixWorld(true);
  return scene;
}

async function exportBinary(scene, animations = []) {
  return new Uint8Array(await new GLTFExporter().parseAsync(scene, { binary: true, animations }));
}

function lod(geometry, limit) {
  const index = geometry.index.array;
  const position = geometry.attributes.position.array;
  const uv = geometry.attributes.uv.array;
  const normal = geometry.attributes.normal.array;
  const weights = geometry.attributes.skinWeight.array;
  const attributes = new Float32Array(position.length / 3 * 9);
  for (let i = 0; i < position.length / 3; i++) {
    attributes.set(uv.subarray(i * 2, i * 2 + 2), i * 9);
    attributes.set(normal.subarray(i * 3, i * 3 + 3), i * 9 + 2);
    attributes.set(weights.subarray(i * 4, i * 4 + 4), i * 9 + 5);
  }
  const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: index.length, materialIndex: 0 }];
  const materialFaces = new Map();
  for (const { start, count, materialIndex } of groups) {
    const faces = materialFaces.get(materialIndex) ?? [];
    for (let i = start; i < start + count; i++) faces.push(index[i]);
    materialFaces.set(materialIndex, faces);
  }
  const far = geometry.clone();
  far.clearGroups();
  const result = [];
  let offset = 0;
  for (const [materialIndex, sourceFaces] of materialFaces) {
    const faces = Uint32Array.from(sourceFaces);
    const target = 3 * Math.max(1, Math.floor(limit * faces.length / index.length));
    let [simplified] = MeshoptSimplifier.simplifyWithAttributes(faces, position, 3, attributes, 9,
      [.8, .8, .1, .1, .1, .12, .12, .12, .12], null, target, .05, ['Permissive', 'Prune']);
    if (!simplified.length) {
      // Small disconnected opacity cards can all be pruned before reaching the target.
      [simplified] = MeshoptSimplifier.simplifyWithAttributes(faces, position, 3, attributes, 9,
        [.8, .8, .1, .1, .1, .12, .12, .12, .12], null, target, 1, ['Permissive']);
    }
    if (simplified.length > target) {
      [simplified] = MeshoptSimplifier.simplifySloppy(faces, position, 3, null, target, 1);
    }
    if (simplified.length > target || !simplified.length) throw new Error(`Cannot simplify material ${materialIndex} from ${faces.length / 3} to ${target / 3} triangles (got ${simplified.length / 3})`);
    far.addGroup(offset, simplified.length, materialIndex);
    offset += simplified.length;
    result.push(...simplified);
  }
  const combined = Uint32Array.from(result);
  const [remap, count] = MeshoptSimplifier.compactMesh(combined);
  for (const [name, attribute] of Object.entries(far.attributes)) {
    const stride = attribute.itemSize;
    const values = new attribute.array.constructor(count * stride);
    for (let i = 0; i < remap.length; i++) {
      if (remap[i] === 0xffffffff) continue;
      values.set(attribute.array.subarray(i * stride, (i + 1) * stride), remap[i] * stride);
    }
    far.setAttribute(name, new BufferAttribute(values, stride, attribute.normalized));
  }
  far.setIndex(new BufferAttribute(combined, 1));
  return far;
}

function smoothCurlyHair(geometry, index) {
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const scalp = new Box3();
  const vertex = new Vector3();
  const original = new Vector3();
  const vertices = new Set();
  for (const group of geometry.groups) {
    if (group.materialIndex !== index) continue;
    for (let i = group.start; i < group.start + group.count; i++) vertices.add(i);
  }
  for (const i of vertices) scalp.expandByPoint(vertex.fromBufferAttribute(positions, i));
  if (scalp.isEmpty()) return;
  const center = scalp.getCenter(new Vector3());
  center.y -= .025;
  // Light the dense curls as a volume while preserving the source cards and cutout.
  for (const i of vertices) {
    vertex.fromBufferAttribute(positions, i).sub(center).normalize();
    original.fromBufferAttribute(normals, i);
    vertex.lerp(original, .15).normalize();
    normals.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
}

async function person(label, source, shouldWrite = true) {
  const name = basename(source);
  const base = join(scratch, 'Assets/Avatars', source);
  const fbx = await loadFbx(join(base, 'Export', name + '.fbx'));
  const meshes = [];
  fbx.traverse(node => { if (node.isSkinnedMesh) meshes.push(node); });
  const mesh = meshes.sort((a, b) => b.geometry.attributes.position.count - a.geometry.attributes.position.count)[0];
  if (!mesh) throw new Error('No Rocketbox skin in ' + source);
  const original = mesh.skeleton;
  const geometry = mesh.geometry.clone();
  geometry.applyMatrix4(mesh.bindMatrix);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const center = box.getCenter(new Vector3());
  const heightCm = box.max.y - box.min.y;
  const cm = Math.min(1.9 / heightCm, Math.max(.01, 1.6 / heightCm));
  const convert = new Matrix4().makeScale(cm, cm, cm).setPosition(-center.x * cm, -box.min.y * cm, -center.z * cm);
  geometry.applyMatrix4(convert);
  for (const k of Object.keys(geometry.attributes)) {
    if (!['position', 'normal', 'uv', 'skinIndex', 'skinWeight'].includes(k)) geometry.deleteAttribute(k);
  }
  if (name === 'Male_Adult_04') {
    const hair = [mesh.material].flat().findIndex(material => /opacity/i.test(material.name));
    smoothCurlyHair(geometry, hair);
  }
  mesh.geometry = mergeVertices(geometry, 1e-5);
  mesh.normalizeSkinWeights();
  const height = heightCm * cm;
  if (mesh.geometry.index.count > 60000) throw new Error('Too many triangles for ' + label);

  const rootBone = fbx.getObjectByName('Bip01');
  const rootPose = rootBone.matrixWorld.clone();
  rootBone.removeFromParent();
  rootPose.decompose(rootBone.position, rootBone.quaternion, rootBone.scale);
  const rig = new Group();
  rig.name = 'motion_root';
  rig.add(rootBone);
  rootBone.traverse(bone => bone.position.multiplyScalar(cm));
  rootBone.position.add(new Vector3().setFromMatrixPosition(convert));
  const invert = convert.clone().invert();
  const scale = new Matrix4().makeScale(cm, cm, cm);
  const invBinds = original.boneInverses.map(inv => scale.clone().multiply(inv).multiply(invert));
  const skeleton = new Skeleton(original.bones, invBinds);

  const materialSources = new Map();
  const materials = [mesh.material].flat().map(src => {
    const mask = /opacity/i.test(src.name);
    materialSources.set(src.name, { mask, color: src.map?.userData.file, normal: src.normalMap?.userData.file,
      roughness: src.specularMap?.userData.file });
    return new MeshStandardMaterial({ name: src.name, metalness: 0, roughness: mask ? .87 : .62,
      alphaTest: mask ? .4 : 0, side: mask ? DoubleSide : 0 });
  });
  mesh.material = materials.length === 1 ? materials[0] : materials;
  mesh.name = 'near';
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.setScalar(1);
  mesh.bind(skeleton, new Matrix4());
  const model = new Group();
  model.name = label;
  model.add(rig, mesh);
  model.updateMatrixWorld(true);
  if (!shouldWrite) return { model, rig, rootBone, mesh };

  const far = mesh.clone();
  far.name = 'far';
  far.geometry = lod(mesh.geometry, 3000);
  far.bind(skeleton, new Matrix4());
  model.add(far);
  const document = await io.readBinary(await exportBinary(model));
  for (const material of document.getRoot().listMaterials()) {
    const { mask, color, normal, roughness } = materialSources.get(material.getName());
    async function texture(filename, kind) {
      if (!filename) return null;
      const extension = kind === 'mask' ? 'png' : 'jpg';
      const encoded = join(scratch, [label, filename, kind, extension].join('.'));
      execFileSync(process.env.KADE_PEOPLE_PYTHON ?? join(scratch, 'venv/bin/python'), [join(here, 'textures.py'), join(base, 'Textures', filename), encoded, kind, kind === 'normal' || kind === 'roughness' ? '512' : '1024']);
      return document.createTexture(filename).setImage(await readFile(encoded))
        .setMimeType(extension === 'png' ? 'image/png' : 'image/jpeg');
    }
    if (!color) throw new Error('No color source for ' + material.getName());
    material.setBaseColorTexture(await texture(color, mask ? 'mask' : 'color'));
    if (normal) material.setNormalTexture(await texture(normal, 'normal')).setNormalScale(.75);
    if (roughness) material.setMetallicRoughnessTexture(await texture(roughness, 'roughness')).setRoughnessFactor(1);
  }
  const nearNode = document.getRoot().listNodes().find(node => node.getName() === 'near');
  const farNode = document.getRoot().listNodes().find(node => node.getName() === 'far');
  const duplicateSkin = farNode.getSkin();
  farNode.setSkin(nearNode.getSkin()).setExtras({ lod: 'far', initiallyHidden: true });
  if (duplicateSkin !== nearNode.getSkin()) duplicateSkin.dispose();
  const path = join(output, label + '.glb');
  await io.write(path, document);
  const result = { source, near: mesh.geometry.index.count / 3, far: far.geometry.index.count / 3,
    height, bytes: (await stat(path)).size, bones: original.bones.length };
  console.log(label, result);
  return { model, rig, rootBone, mesh, result };
}

await mkdir(output, { recursive: true });
const selected = process.argv.slice(3);
const catalogPath = join(output, 'people.json');
const catalog = selected.length ? await readFile(catalogPath, 'utf8').then(JSON.parse, error => {
  if (error.code !== 'ENOENT') throw error;
  return {};
}) : {};
for (const [label, source] of Object.entries(sources.people)) {
  if (selected.length && !selected.includes(label)) continue;
  const { result } = await person(label, source);
  catalog[label] = result;
}
if (!selected.length || selected.some(label => label in sources.people)) {
  await writeFile(catalogPath, JSON.stringify(catalog, null, 2) + '\n');
  await copyFile(join(scratch, 'LICENSE.md'), join(output, 'ROCKETBOX-LICENSE.md'));
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function contactSpeed(feet) {
  const speeds = [];
  for (const samples of feet) {
    const lowest = Math.min(...samples.map(point => point.y));
    for (let i = 1; i < samples.length; i++) {
      const left = samples[i - 1];
      const right = samples[i];
      if (Math.max(left.y, right.y) > lowest + .035) continue;
      const backwards = (left.z - right.z) * 30;
      if (backwards > 0) speeds.push(backwards);
    }
  }
  if (!speeds.length) throw new Error('No locomotion contact samples');
  const speed = median(speeds);
  return { speed: +speed.toFixed(3), contactSamples: speeds.length,
    medianContactSpeedError: +median(speeds.map(value => Math.abs(value - speed))).toFixed(3) };
}

async function motionLibrary() {
  const { model, rig, rootBone, mesh } = await person('player', sources.motionRig, false);
  const target = new Map();
  rootBone.traverse(node => target.set(node.name, node));
  const targetRest = new Map([...target].map(([name, node]) => [name, node.quaternion.clone()]));
  const info = {};
  const clips = [];

  // Vertices near the original sole give a contact height without assuming a bare foot or a flat ankle.
  const position = mesh.geometry.attributes.position;
  const soles = [];
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) < .045) soles.push(i);
  }
  const vertex = new Vector3();
  function soleHeight() {
    model.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const id of soles) {
      vertex.fromBufferAttribute(position, id);
      mesh.applyBoneTransform(id, vertex);
      lowest = Math.min(lowest, vertex.y);
    }
    return lowest;
  }

  for (const [name, { source, tags, loops, groundFeet, start = 0, end }] of Object.entries(sources.motions)) {
    const [kind, filename] = source.split('/');
    const fbx = await loadFbx(join(scratch, 'Assets/Animations', 'all_animations_max_motextr_' + kind, filename + '.max.fbx'));
    const take = fbx.animations[0];
    const sourceRoot = fbx.getObjectByName('Bip01');
    const sourceBones = new Map();
    sourceRoot.traverse(node => sourceBones.set(node.name, node));
    const mixer = new AnimationMixer(fbx);
    const action = mixer.clipAction(take).play();
    action.clampWhenFinished = true;
    const frames = Math.round(((end ?? take.duration) - start) * 30);
    const times = Float32Array.from({ length: frames + 1 }, (_, i) => i / 30);
    const loop = loops;
    const locomotion = /^(walk_|run$|sprint$)/.test(name);
    const matched = [...target].filter(([bone]) => sourceBones.has(bone));
    const keys = new Map(matched.map(([bone]) => [bone, []]));
    const feet = ['Bip01_L_Toe0', 'Bip01_R_Toe0'].map(bone => ({ bone: target.get(bone), samples: [] }));
    const pelvis = [];
    const heights = [];
    const grounds = [];
    for (let frame = 0; frame <= frames; frame++) {
      mixer.setTime(Math.min(start + frame / 30, take.duration - 1e-6));
      fbx.updateMatrixWorld(true);
      pelvis.push(sourceRoot.getWorldPosition(new Vector3()).multiplyScalar(.01));
      for (const [bone, node] of matched) {
        const sourceBone = sourceBones.get(bone);
        const rot = bone === 'Bip01' ? sourceBone.getWorldQuaternion(new Quaternion()) : sourceBone.quaternion.clone();
        if (keys.get(bone).at(-1)?.dot(rot) < 0) rot.set(-rot.x, -rot.y, -rot.z, -rot.w);
        keys.get(bone).push(rot);
        node.quaternion.copy(rot);
      }
      rig.position.y = pelvis.at(-1).y - rootBone.position.y;
      model.updateMatrixWorld(true);
      for (const foot of feet) foot.samples.push(foot.bone.getWorldPosition(new Vector3()));
      grounds.push(soleHeight());
      heights.push(rig.position.y);
    }

    // Preserve the measured hip bob with one floor offset for the whole clip.
    const correction = -median(grounds);
    const seam = locomotion ? 3 : Math.min(12, Math.floor(frames / 4));
    const tracks = [];
    for (const [bone, rotations] of keys) {
      if (loop) {
        for (let i = 1; i <= seam; i++) {
          const progress = i / seam;
          rotations[frames - seam + i].slerp(rotations[0], progress * progress * (3 - 2 * progress));
        }
        rotations[frames].copy(rotations[0]);
      }
      tracks.push(new QuaternionKeyframeTrack(bone + '.quaternion', times, rotations.flatMap(q => q.toArray())));
    }
    if (loop) {
      for (let i = 1; i <= seam; i++) {
        const index = frames - seam + i;
        const progress = i / seam;
        heights[index] += (heights[0] - heights[index]) * progress * progress * (3 - 2 * progress);
      }
      heights[frames] = heights[0];
    }
    const vertical = heights.map((height, frame) => {
      const offset = height + correction;
      if (!locomotion && !groundFeet) return [0, offset, 0];
      for (const [bone, node] of matched) node.quaternion.copy(keys.get(bone)[frame]);
      rig.position.y = offset;
      // Lift only where a sole would otherwise penetrate. Keep the captured aerial phases.
      const penetration = Math.min(0, soleHeight() + .002);
      return [0, offset - penetration, 0];
    });
    if (loop) vertical[frames] = vertical[0];
    tracks.push(new VectorKeyframeTrack('motion_root.position', times, vertical.flat()));
    clips.push(new AnimationClip(name, frames / 30, tracks));
    info[name] = { source, length: frames / 30, loops: loop, keysPerSecond: 30, tags,
      ...(locomotion ? contactSpeed(feet.map(foot => foot.samples)) : {}) };
    console.log(name, info[name]);
    for (const [bone, node] of target) node.quaternion.copy(targetRest.get(bone));
    rig.position.set(0, 0, 0);
  }
  model.remove(mesh);
  const data = await exportBinary(model, clips);
  await writeFile(join(output, 'motions.glb'), data);
  await writeFile(join(output, 'motions.json'), JSON.stringify(info, null, 2) + '\n');
}

if (!selected.length || selected.includes('motions')) await motionLibrary();
