// Sand and the drift line where the working harbour meets the water.
import * as THREE from "three/webgpu";
import { attribute, cameraPosition, color, length, mix, positionWorld, smoothstep, texture, vec2, vec3 } from "three/tsl";
import type { World } from "../world.ts";
import { detailCoverage, detailMask, showDetail } from "./detail.ts";
import { SEA } from "../swim.ts";
import { beachHeight, beachSurface } from "../physics.ts";
import { random, rgb, one, Shape, type P } from "../town/shape.ts";
import { noise } from "./noise.ts";
import { wash } from "./swash.ts";
import { belowSky, createBelow, engravedWater } from "./below.ts";
import { ink, unlit } from "./materials.ts";

export function shapeGeometry(s: Shape) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(s.position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(s.normal, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(s.color, 3));
  g.setAttribute("sway", new THREE.Float32BufferAttribute(s.sway, 1));
  return g;
}
const tint = (hex: string) => ({ colour: rgb(hex) });
const paintRope = tint("#75624a");
const crabShelters = [[11.2,-33.99,.83],[20.6,-34.73,1.15]] as const;

function shoreDressing(x: number, z: number, w: number, d: number, ground: (x: number, z: number) => number) {
  const s = new Shape(), r = random(81);
  for (let i = 0; i < 140; i++) {
    const px = x + (r() - .5) * (w - 1), pz = z + d * .70 + Math.sin(px * .45) * .6 + (r() - .5) * 2;
    const y = ground(px, pz) + .018, a = r() * 6.28, size = .035 + r() ** 2 * .13;
    if (i % 3) {
      const pale = tint(one(r, ["#d8c3a3", "#e6d5b7", "#a49581"]));
      const apex: P = [px + size * .25, y + size * .55, pz];
      for (let rib = 0; rib < 5; rib++) {
        const p = (k: number): P => [px + Math.cos(a + k * .46) * size, y, pz + Math.sin(a + k * .46) * size];
        s.tri(apex, p(rib), p(rib + 1), rib % 2 ? pale : tint("#8d7d68"), [0, 1, 0]);
      }
    } else {
      const weed = tint(one(r, ["#333924", "#535232", "#6e6941"]));
      for (let j = 0; j < 4; j++) {
        const dx = Math.cos(a + j) * size * 2.4, dz = Math.sin(a + j) * size * 1.4;
        s.quad([px, y, pz], [px + .03, y, pz - .024], [px + dx * .6, y + .06, pz + dz * .65], [px + dx, ground(px + dx, pz + dz) + .025, pz + dz], weed, [0, 1, 0]);
      }
    }
  }
  for (const [dx, dz, len] of [[-9, 14.5, 1.7], [7, 15, 2.6], [12.5, 13.7, 1.3]]) {
    const px = x + dx, pz = z + dz, y = ground(px, pz) + .06;
    const bark = tint("#554232");
    s.tube([[px - len / 2, y, pz - .04], [px - .35, y + .1, pz + .1], [px + len / 2, y + .12, pz - .14]], .095, .047, 6, bark);
    s.tube([[px - .22, y + .08, pz + .08], [px + .1, y + .19, pz + .41], [px + .28, y + .25, pz + .53]], .05, .012, 5, tint("#7c6249"));
  }
  // Squill springs from the dry seam above the last wash.
  for (let i = 0; i < 22; i++) {
    const x = 15.8 + r() * 4.6, z = -31.5 + r() * 1.08, y = ground(x, z);
    const tall = .16 + r() * .31, stem = tint("#566549");
    s.tri([x, y, z], [x + .014, y, z], [x + .029, y + tall, z], stem);
    for (let k = 0; k < 6; k++) {
      const a = k * 2.4, y0 = y + tall - .018 * k, dx = Math.cos(a) * .042, dz = Math.sin(a) * .042;
      s.tri([x + .027, y0, z], [x + dx, y0 - .018, z + dz], [x + dx - dz * .38, y0 + .011, z + dz + dx * .38],
        tint(k % 2 ? "#7c839f" : "#a0a3c0"));
    }
  }
  // The net is stretched across two stakes beside the beached boat.
  const nx = 9.7, nz = -33.55, rope = tint("#6b6548");
  for (const dx of [0, 2.15]) s.tube([[nx + dx, ground(nx, nz), nz], [nx + dx, ground(nx, nz) + .85, nz]], .065, .048, 6, tint("#514236"));
  const net = (u: number, v: number): P => [nx + 2.15 * u, ground(nx, nz) + .74 - Math.sin(u * Math.PI) * .28 - v * .36, nz + v * .55];
  for (let i = 0; i <= 12; i++) s.tube([net(i / 12, 0), net(i / 12, 1)], .009, .009, 3, rope);
  for (let i = 0; i <= 5; i++) s.tube(Array.from({ length: 9 }, (_, k) => net(k / 8, i / 5)), .009, .009, 3, rope);
  for (const [x,z] of [[10.4,-34.16],[17.2,-34.62],[21.12,-35.1]]) {
    const y = ground(x,z)+.027;
    const rope = paintRope;
    s.tube(Array.from({length:42},(_,i): P => {
      const angle = i*.47, radius = .06 + i*.0075;
      return [x+Math.cos(angle)*radius,y+.015*Math.sin(i*.7),z+Math.sin(angle)*radius*.83];
    }),.028,.021,5,rope);
    for (let i = 0; i < 7; i++) {
      const u = x+.28+i*.124,v = z+.31+Math.sin(i*.5)*.16;
      const altitude = ground(u,v)+.026;
      s.tube([[u-.054,altitude,v],[u+.044,altitude+.013,v+.019]],.035,.027,7,tint(i%3 ? "#a98256" : "#705339"));
    }
    s.tube(Array.from({length:9},(_,i):P => [x+.26+i*.122,y-.018,z+.31+Math.sin(i*.5)*.16]),.012,.012,4,rope);
  }
  for (const [x,z,scale] of crabShelters) {
    const py = ground(x,z)+.027, strands = ["#8a6a49","#a68459","#6c543f"].map(tint);
    for (let i = 0; i < 7; i++) {
      const ring = (.18+i*.019)*scale;
      s.tube(Array.from({length:23},(_,j):P => {
        const a = j*6.283/22;
        return [x+Math.cos(a)*ring,py+i*.039*scale,z+Math.sin(a)*ring];
      }),.020*scale,.020*scale,5,strands[i%3]);
    }
    for (let j = 0; j < 19; j++) {
      const a = j*6.283/19;
      s.tube([[x+Math.cos(a)*.18*scale,py,z+Math.sin(a)*.18*scale],
        [x+Math.cos(a)*.307*scale,py+.256*scale,z+Math.sin(a)*.307*scale]],.012,.015,4,strands[j%3]);
    }
    s.tube([[x-.24*scale,py+.19*scale,z],[x-.12*scale,py+.48*scale,z],[x+.10*scale,py+.48*scale,z],[x+.26*scale,py+.19*scale,z]],.026,.025,5,strands[0]);
    for (let j = 0; j < 26; j++) {
      const px = x+.45+j*.067, pz = z+Math.sin(j*.18)*.35+(j%2 ? -.12 : .12);
      const y = ground(px,pz)+.019;
      s.tri([px-.019,y,pz],[px+.018,y,pz-.014],[px+.014,y,pz+.023],tint("#8b765a"),[0,1,0]);
    }
  }
  return s;
}

export async function createBeach(world: World, bytes: ArrayBuffer, rockBytes: ArrayBuffer) {
  const root = new THREE.Group();
  const bay = world.area.pieces.find(p => p.material === "beach");
  if (!bay) return { root, update() {} };
  const [x, y, z] = bay.at, [w, h, d] = bay.size;
  const ground = (px: number, pz: number) => beachHeight(x - w / 2, x + w / 2, z, z + d, y, y + h, px, pz);
  const surface = beachSurface(x, y, z, w, h, d), g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(surface.vertices, 3));
  g.setIndex(new THREE.BufferAttribute(surface.indices, 1));
  g.computeVertexNormals();
  const image = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
  const scan = new THREE.Texture(image);
  scan.wrapS = scan.wrapT = THREE.RepeatWrapping; scan.needsUpdate = true;
  const p = positionWorld, q = p.xz, ripple = noise(q.mul(.33));
  const tide = wash(vec2(p.x,p.z),p.y.sub(SEA).div(h / d));
  const wet = smoothstep(-.17,1.68,tide.edge.add(ripple.mul(.23)));
  const base = mix(color("#586c5b"),color("#8b7359"),smoothstep(SEA-.87,SEA+.045,p.y));
  let sandColour = mix(base,color("#d6bd8b"),wet);
  sandColour = mix(sandColour,color("#c4d9cb"),tide.foam);
  const ridged = texture(scan, q.mul(vec2(.43, .65)).add(vec2(ripple.mul(.1), 0))).r;
  const murk = smoothstep(20, 53, length(p.sub(cameraPosition))).mul(smoothstep(SEA, SEA - .12, cameraPosition.y));
  const shallow = smoothstep(-4, -2.15, p.y);
  const seabedColour = engravedWater(mix(color("#879383"), color("#a0a997"), ripple.mul(.5).add(.5)), true);
  const bottomColour = mix(mix(seabedColour, sandColour, shallow), belowSky(p), murk);
  const tone = mix(ridged.mul(.64).add(.36), 1, murk);
  const sandMaterial = ink(bottomColour, tone as Parameters<typeof ink>[1], murk as Parameters<typeof ink>[2]);
  // Scattered light softens the underside of the slope where the direct beam is cut.
  sandMaterial.emissiveNode = vec3(smoothstep(SEA + .04, SEA - .6, p.y).mul(.15));
  const sand = new THREE.Mesh(g, sandMaterial);
  sand.position.y = .008; sand.receiveShadow = true;
  root.add(sand);

  const detail = new THREE.Mesh(shapeGeometry(shoreDressing(x, z, w, d, ground)), detailMask(ink(attribute("color", "vec3")), true));
  detail.receiveShadow = true;
  const crabs = beachCrabs(world,ground);
  root.add(crabs.mesh);
  root.add(detail);
  const seaLife = await createBelow(world, rockBytes);
  root.add(seaLife.root);

  const sole = new THREE.CircleGeometry(1, 9);
  sole.rotateX(-Math.PI / 2);
  const prints = new THREE.InstancedMesh(sole, unlit(color("#715e47")), 32);
  prints.count = 0; prints.frustumCulled = false; root.add(prints);
  const stamp = new THREE.Object3D(), records = Array.from({ length: 32 }, () => ({ x: 0, z: 0, yaw: 0, since: -30 }));
  const foot = world.heroes.map(() => ({ x: 0, z: 0, left: false }));
  let cursor = 0;
  const bayCentre = new THREE.Vector3(x, y + h / 2, z + d / 2);
  return { root, update(camera: THREE.PerspectiveCamera, now: number, compiling: boolean, range: number) {
    const submerged = camera.position.y < SEA - .09;
    const beachDistance = camera.position.distanceToSquared(bayCentre);
    showDetail(detail, detailCoverage(Math.sqrt(beachDistance), 62 * range), true, compiling);
    detail.castShadow = beachDistance < 23 ** 2;
    seaLife.update(now, submerged, camera.position, compiling);
    crabs.update(now,camera,compiling);
    for (let i = 0; i < foot.length; i++) {
      const h = world.heroes[i], f = foot[i], p = h.pos;
      if (!h.grounded || !h.water.wet || p.z < z || p.z >= z + d || Math.abs(p.x - x) > w / 2
          || Math.abs(ground(p.x, p.z) - p.y) > .14 || h.anim.speed < .4 || Math.hypot(f.x - p.x, f.z - p.z) < .48) continue;
      f.x = p.x; f.z = p.z; f.left = !f.left;
      const mark = records[cursor++ % records.length], side = f.left ? .11 : -.11;
      mark.x = p.x + Math.cos(h.yaw) * side; mark.z = p.z - Math.sin(h.yaw) * side;
      mark.yaw = h.yaw; mark.since = now;
    }
    let count = 0;
    for (const m of records) {
      const age = now - m.since;
      if (age < 0 || age >= 13) continue;
      stamp.position.set(m.x, ground(m.x, m.z) + .027, m.z);
      stamp.rotation.set(Math.atan(h / d) * -1, m.yaw, 0, "XYZ");
      stamp.scale.set(.052, 1, .127).multiplyScalar(Math.min(1, (13 - age) / 3));
      stamp.updateMatrix(); prints.setMatrixAt(count++, stamp.matrix);
    }
    prints.count = count; prints.visible = count > 0;
    if (count) prints.instanceMatrix.needsUpdate = true;
  } };
}


function beachCrabs(world: World, ground: (x: number,z: number) => number) {
  const s = new Shape(), shell = tint("#9f5244"), claw = tint("#ad6755"), dark = tint("#594238");
  const core = new THREE.SphereGeometry(1,10,6).scale(.112,.048,.077).translate(0,.071,0);
  const p = core.getAttribute("position"), n = core.getAttribute("normal"), idx = core.index!;
  const point = (i: number): P => [p.getX(i),p.getY(i),p.getZ(i)];
  for (let i = 0; i < idx.count; i+=3) {
    const a = idx.getX(i), b = idx.getX(i+1), c = idx.getX(i+2);
    s.tri(point(a),point(b),point(c),shell,[n.getX(a),n.getY(a),n.getZ(a)]);
  }
  for (const side of [-1,1]) {
    for (let i = 0; i < 4; i++) {
      const z = i*.047-.078;
      s.tube([[side*.087,.052,z],[side*(.16+i%2*.025),.069,z+.023],[side*.182,.013,z+.063]],.010,.004,4,dark);
    }
    s.tube([[side*.061,.062,-.065],[side*.108,.072,-.096],[side*.111,.069,-.138]],.018,.022,5,claw);
    for (const dx of [-.019,.018]) s.tube([[side*.111,.069,-.136],[side*.11+dx,.075,-.178]],.016,.006,5,claw);
    s.tube([[side*.035,.097,-.06],[side*.039,.119,-.071]],.008,.011,5,dark);
  }
  const mesh = new THREE.InstancedMesh(shapeGeometry(s),ink(attribute("color","vec3")),2);
  mesh.frustumCulled = false;
  const marker = new THREE.Object3D(), distance = new THREE.Vector3(), roaming = [1,1];
  let previous = 0;
  return { mesh, update(now: number,camera: THREE.PerspectiveCamera,compiling: boolean) {
    mesh.visible = false;
    const dt = Math.max(0,Math.min(.08,now-previous));
    previous = now;
    let count = 0;
    for (let i = 0; i < crabShelters.length; i++) {
      const [sx,sz] = crabShelters[i], p = world.heroes[world.active].pos;
      if (!compiling && camera.position.distanceToSquared(distance.set(sx,ground(sx,sz),sz)) > 18**2) continue;
      roaming[i] += (Math.hypot(p.x-sx,p.z-sz) < 3.4 ? -1.75 : .53)*dt;
      roaming[i] = Math.min(1,Math.max(0,roaming[i]));
      if (roaming[i] < .032 && !compiling) continue;
      const a = now*.6+i*4.7, x = sx+(.41+Math.sin(a)*.52)*roaming[i], z = sz+(.48+Math.cos(a)*.28)*roaming[i];
      marker.position.set(x,ground(x,z)+Math.sin(now*19+i)**2*.012,z);
      marker.rotation.y = a*.36;
      marker.updateMatrix(); mesh.setMatrixAt(count++,marker.matrix);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  } };
}
