// Alpha-tested projections keep the density of the Kevin field at walking height.
import * as THREE from "three/webgpu";
import { attribute, color, length, max, mix, positionLocal, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from "three/tsl";
import { random } from "../town/shape.ts";
import type { World } from "../world.ts";
import { time, unlit } from "./materials.ts";
import { detailCoverage, detailMask, showDetail } from "./detail.ts";
import { noise } from "./noise.ts";

const tau = Math.PI * 2;

export function wheatField(
  world: World, atlas: THREE.Texture, ground: (x: number) => number, path: (x: number) => number,
  east: number, north: number, width: number, depth: number,
) {
  const root = new THREE.Group();
  const r = random(117);
  const actors = [world.heroes[0].pos, world.heroes[1].pos, world.dog.pos];
  const tracks = Array.from({ length: 8 }, () => ({ mark: uniform(new THREE.Vector4()), until: -1 }));
  const feet = actors.map(() => uniform(new THREE.Vector3()));
  const cursor = actors.map(() => ({ x: 0, z: 0 }));
  let next = 0;

  const p = positionLocal, origin = attribute("clump", "vec3"), seed = attribute("variance", "vec3");
  const angle = seed.x.mul(tau);
  const x = p.x.mul(angle.cos()).sub(p.z.mul(angle.sin()));
  const z = p.x.mul(angle.sin()).add(p.z.mul(angle.cos()));
  const gust = sin(origin.x.mul(.55).sub(origin.z.mul(.25)).sub(time.mul(2.6))
    .add(noise(origin.xz.mul(.12).add(vec2(time.mul(.2), 0))).mul(1.5))).mul(.5).add(.5);
  let lean: typeof origin.xz = vec2(gust.mul(gust).mul(.17).add(.05), gust.mul(-.058));
  let pressed = seed.x.mul(0);
  for (const foot of feet) {
    const delta = origin.sub(foot);
    const close = smoothstep(1.18, .19, length(delta));
    lean = lean.add(delta.xz.mul(close.mul(1.43)));
    pressed = max(pressed, close.mul(.56));
  }
  for (const { mark } of tracks) {
    const close = smoothstep(.71, .15, length(origin.xz.sub(mark.xz))).mul(mark.w);
    pressed = max(pressed, close.mul(.60));
  }
  const bend = p.y.mul(p.y), height = seed.y.mul(p.y).mul(pressed.oneMinus());
  const atlasUv = vec2(uv().x.mul(.982).add(.009).add(seed.z), uv().y.oneMinus());
  const card = texture(atlas, atlasUv.mul(vec2(.25, 1)));
  const straw = card.rgb.mul(vec3(1.075,1.036,1.002));
  const material = unlit(straw, { side: THREE.DoubleSide });
  material.maskNode = card.a.greaterThan(.32);
  material.positionNode = origin.add(vec3(x.add(lean.x.mul(bend)), height, z.add(lean.y.mul(bend))));

  const nearMaterial = detailMask(material.clone(), true), farMaterial = detailMask(material, false);
  const points: { near: THREE.Mesh; far: THREE.Mesh; bounds: THREE.Sphere }[] = [];
  for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) {
    const sizeX = depth / 3, sizeZ = width / 4;
    const x0 = east - (i + 1) * sizeX, z0 = north + j * sizeZ;
    const centre = new THREE.Vector3(x0 + sizeX / 2, ground(x0 + sizeX / 2), z0 + sizeZ / 2);
    const bounds = new THREE.Sphere(centre, Math.hypot(sizeX / 2 + 1, sizeZ / 2 + 1, 2));
    const make = (step: number, span: number, planes: number) => {
      const pos: number[] = [], tex: number[] = [], clump: number[] = [], variance: number[] = [];
      for (let i = 0; i < planes; i++) {
        const a = i * Math.PI / planes, x = Math.cos(a) * span / 2, z = Math.sin(a) * span / 2;
        pos.push(-x,0,-z,x,0,z,x,1.28,z,-x,0,-z,x,1.28,z,-x,1.28,-z);
        tex.push(0,0,1,0,1,1,0,0,1,1,0,1);
      }
      for (let x = x0 + step / 2; x < x0 + sizeX; x += step) for (let z = z0 + step / 2; z < z0 + sizeZ; z += step) {
        const px = x + (r() - .5) * step * .67, pz = z + (r() - .5) * step * .67;
        const lane = Math.abs(pz - path(px));
        if (lane < .97 + Math.sin(px * 1.4) * .11 || Math.hypot(px + 28, pz + 6) < 2.45
          || Math.hypot(px + 35.2, pz - 4.2) < 1.75 || (px < -30 && Math.abs(pz + 14) < .58)) continue;
        const hollow = Math.sin(px * .63 + pz * .18) * Math.cos(pz * .58);
        const scale = .87 + r() * .18 - smoothstepNumber(hollow) * .22 - (lane < 1.51 ? .24 : 0);
        clump.push(px, ground(px) - .012, pz);
        variance.push(r(),scale,Math.floor(r()*4));
      }
      const mesh = new THREE.InstancedBufferGeometry();
      mesh.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
      mesh.setAttribute("uv",new THREE.Float32BufferAttribute(tex,2));
      mesh.setAttribute("clump",new THREE.InstancedBufferAttribute(new Float32Array(clump),3));
      mesh.setAttribute("variance",new THREE.InstancedBufferAttribute(new Float32Array(variance),3));
      mesh.instanceCount = clump.length/3;
      mesh.boundingSphere = bounds;
      return mesh;
    };
    const near = new THREE.Mesh(make(.42, .59, 2), nearMaterial);
    const far = new THREE.Mesh(make(.82, 1.08, 2), farMaterial);
    root.add(near, far); points.push({ near, far, bounds });
  }
  return { root, update(camera: THREE.PerspectiveCamera, compiling: boolean, range: number, simulationTime: number) {
    for (let i = 0; i < actors.length; i++) {
      const a = actors[i], last = cursor[i];
      feet[i].value.set(a.x,a.y,a.z);
      if (a.x >= east || a.x <= east-depth || a.z <= north || a.z >= north+width || Math.abs(ground(a.x)-a.y) > .36
        || Math.hypot(a.x-last.x,a.z-last.z) < .74) continue;
      last.x = a.x; last.z = a.z;
      const track = tracks[next++ % tracks.length];
      track.until = simulationTime + 6;
      track.mark.value.set(a.x,0,a.z,1);
    }
    for (const { mark, until } of tracks) mark.value.w = Math.min(1,Math.max(0,(until - simulationTime) / 4));
    for (const { bounds, near, far } of points) {
      const distance = bounds.distanceToPoint(camera.position);
      const coverage = detailCoverage(distance, 13 * range);
      showDetail(near, coverage, true, compiling);
      showDetail(far, coverage, false, compiling);
      near.renderOrder = far.renderOrder = Math.floor(distance);
    }
  } };
}

function smoothstepNumber(x: number) {
  return Math.max(0,(x-.58)/.42);
}

export function fieldGround(scan: THREE.Texture, q: ReturnType<typeof vec2>, stain: ReturnType<typeof noise>, track: ReturnType<typeof length>) {
  const dry = texture(scan,q.mul(.46)).rgb;
  const soil = mix(color("#aa906b"),color("#7e694e"),noise(q.mul(14)).mul(.5).add(.5));
  const ruts = smoothstep(.15,.035,track.sub(.49).abs()).mul(.24);
  return mix(dry.mul(.76),soil.mul(ruts.oneMinus()),smoothstep(1.07,.78,track.add(stain.mul(.18))));
}
