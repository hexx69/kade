// The drowned landing, batched separately from its swimming and swaying life.
import * as THREE from "three/webgpu";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { abs, attribute, cameraPosition, color, fract, length, mix, positionLocal, positionWorld, sin, smoothstep, texture, vec2, vec3 } from "three/tsl";
import { SEA } from "../swim.ts";
import type { World } from "../world.ts";
import { column } from "../town/masonry.ts";
import { one, random, rgb, Shape, type P } from "../town/shape.ts";
import { ink, time, unlit } from "./materials.ts";
import { noise } from "./noise.ts";
import { shapeGeometry } from "./beach.ts";

const bed = -8.2;
const tau = Math.PI * 2;
const paint = (hex: string) => ({ colour: rgb(hex) });
const stone = ["#abb19b", "#8e9985", "#b5b69d", "#93977d"].map(paint);
const dark = paint("#334a41");
const bronze = paint("#593e31");

function attenuation() {
  const p = positionWorld;
  return length(p.sub(cameraPosition)).mul(.028).add(p.y.negate().add(SEA).mul(.065)).clamp(0, .95);
}

function waterColour(base: typeof positionWorld) {
  return mix(base, color("#142d2c"), attenuation());
}

function shaftLight(p: typeof positionWorld) {
  const depth = p.y.negate().add(SEA);
  const entry = p.xz.add(vec2(depth.mul(-.48),depth.mul(.40)));
  const lane = entry.x.mul(.62).add(entry.y.mul(.23)).add(sin(time.mul(.62)).mul(.22));
  return smoothstep(.17,.037,abs(fract(lane).sub(.5))).mul(smoothstep(-.12,.24,noise(entry.mul(.18))));
}

export function belowSky() {
  // Sample slanting patches of sunlight at increasing distances through the water.
  const ray = positionWorld.sub(cameraPosition).normalize();
  const shaft = [2,5,9,14].map(d => shaftLight(cameraPosition.add(ray.mul(d))));
  const light = shaft[0].mul(.37).add(shaft[1].mul(.30)).add(shaft[2].mul(.21)).add(shaft[3].mul(.12));
  const shallows = smoothstep(-7.9,SEA,cameraPosition.y).mul(ray.y.mul(.48).add(.53));
  return mix(mix(color("#112a2a"),color("#28514b"),shallows),color("#678b77"),light.mul(shallows).mul(.41));
}

function engravedWater(base: typeof positionWorld) {
  const q = positionWorld.xz, p = positionWorld;
  const wave = noise(q.mul(.84).add(vec2(time.mul(.18), time.mul(-.11))));
  const a = abs(fract(q.x.mul(1.72).add(q.y.mul(.93)).add(wave.mul(.44)).add(time.mul(.21))).sub(.5));
  const b = abs(fract(q.y.mul(1.88).sub(q.x.mul(.81)).sub(wave.mul(.37)).sub(time.mul(.18))).sub(.5));
  const distance = length(p.sub(cameraPosition));
  const shafts = shaftLight(p).mul(.27);
  const light = smoothstep(.061, .02, a.min(b)).mul(smoothstep(22, 8, distance)).add(shafts);
  return waterColour(base.mul(light.mul(.72).add(1)));
}

function landing() {
  const s = new Shape(), r = random(442), z = -59.0;
  for (let row = 0; row < 5; row++) for (let i = 0; i < 7; i++) {
    const x = 12.1 + i * 1.43, pz = z + 1.1 + row * 1.21;
    if (row > 2 && (i === 0 || r() < .22)) continue;
    s.box([x, bed - .02, pz], 1.34, .13 + r() * .07, 1.14, (r() - .5) * .09, one(r, stone));
  }
  for (let j = 0; j < 4; j++) {
    s.box([16.6, bed + .13, z + 1 - j * .53], 8.2 - .13 * j, .14 * (j + 1), .53, 0, one(r, stone));
  }
  for (const x of [12.7, 16.55, 20.4]) column(s, r, [x, bed + .66, z - .9], 2.37, .37);
  for (const x of [12.7, 16.55]) {
    const center = x + 1.925, y = bed + 3.03;
    for (let i = 0; i < 11; i++) {
      const a = Math.PI * i / 11 + .012, b = Math.PI * (i + 1) / 11 - .012;
      const point = (t: number, rim: number, side: number): P => [
        center - Math.cos(t) * (1.925 + rim), y + Math.sin(t) * (1.41 + rim), z - .9 + side * (.36 + .06 * (i % 3)),
      ];
      const c = one(r, stone);
      if (i === 2 || i === 7) {
        const p = point((a+b)/2, .29, 1.05);
        s.tri(point(a,.12,1.05), p, point(b,.25,1.05), dark, [0,0,1]);
      }
      for (const side of [-1, 1]) s.quad(point(a, 0, side), point(b, 0, side), point(b, .41, side), point(a, .41, side), c, [0, 0, side]);
      for (const rim of [0, .41]) s.quad(point(a, rim, -1), point(a, rim, 1), point(b, rim, 1), point(b, rim, -1), c, [0, rim ? 1 : -1, 0]);
      for (const t of [a, b]) s.quad(point(t, 0, -1), point(t, 0, 1), point(t, .41, 1), point(t, .41, -1), dark, [t === a ? -1 : 1, 0, 0]);
    }
  }
  column(s, r, [23.6, bed + .1, -61.1], 1.23, .35);
  for (const [x, z, a] of [[17.5, -54.4, .76], [19, -55.2, -.75], [11.6, -57.6, 2.1]]) {
    const end: P = [x + Math.cos(a) * .85, bed + .36, z + Math.sin(a) * .85];
    s.tube([[x, bed + .39, z], end], .41, .38, 14, one(r, stone));
    const face = [Math.cos(a), 0, Math.sin(a)] as P;
    for (let k = 0; k < 14; k++) {
      const t = k * tau / 14, u = (k + 1) * tau / 14;
      const point = (p: number): P => [end[0] - Math.sin(a) * Math.cos(p) * .38, end[1] + Math.sin(p) * .38, end[2] + Math.cos(a) * Math.cos(p) * .38];
      s.tri(end, point(t), point(u), stone[k % 2], face);
    }
  }
  const jar = [paint("#8c6249"), paint("#ae7955"), dark];
  for (const [x, z, size] of [[15.2,-56.2,1], [14.6,-56.8,.8], [21.6,-59.2,1.17]]) {
    const rings = [[0,.11],[.14,.23],[.5,.3],[.7,.18],[.79,.1],[.87,.11],[.9,.13],[.92,.083],[.78,.08]];
    const y = bed + .11;
    const p = (i: number, a: number): P => [x + Math.cos(a) * rings[i][1] * size, y + rings[i][0] * size, z + Math.sin(a) * rings[i][1] * size];
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < 14; k++) {
      const a = k * tau / 14, b = (k + 1) * tau / 14;
      s.quad(p(i,a),p(i,b),p(i+1,b),p(i+1,a),jar[i > 6 ? 2 : i % 2], [Math.cos(a),0,Math.sin(a)]);
    }
    for (const d of [-1, 1]) s.tube([[x+d*.11*size,y+.8*size,z],[x+d*.3*size,y+.83*size,z],[x+d*.32*size,y+.63*size,z],[x+d*.25*size,y+.52*size,z]],.04,.042,6,jar[0]);
  }
  const ax = 12.4, az = -53.9, ay = bed + .2;
  s.tube([[ax,ay,az],[ax+.13,ay+.18,az+1.65]],.079,.062,7,bronze);
  s.tube([[ax-.78,ay+.18,az+.52],[ax-.46,ay,az+.05],[ax,ay,az],[ax+.48,ay,az+.06],[ax+.83,ay+.19,az+.51]],.074,.054,7,bronze);
  for (const d of [-1,1]) s.tri([ax+d*.83,ay+.23,az+.66],[ax+d*.64,ay+.09,az+.26],[ax+d*.99,ay+.09,az+.29],bronze,[0,1,0]);
  for (let i = 0; i < 18; i++) {
    const x = ax + .13 + Math.sin(i*.2)*.48 + i*.055, z = az + 1.65 + i*.136, y = bed + .18 + (i%2)*.034;
    s.tube(Array.from({length:9},(_,k):P => [x+Math.cos(k*tau/8)*.065*(i%2 ? .36 : 1),y+Math.cos(k*tau/8)*.053*(i%2),z+Math.sin(k*tau/8)*.108]),.018,.018,4,bronze);
  }
  statue(s);
  // Plank seams and open ribs on the wreck give its broken sheer a readable silhouette.
  const bx = 21.9, bz = -55, wood = [paint("#635444"),paint("#796556"),paint("#403d32")];
  const plank = (u: number, v: number, side: number): P => {
    const w = Math.max(0, Math.cos(u * Math.PI / 2));
    return [bx + u * 2 + side * v * w * .43, bed + .2 + v ** 1.6 * .59 + (1-w)*.45 + v*side*.14, bz + u * .72 + side * (.14 + v*.63)*w];
  };
  for (const side of [-1,1]) for (let j = 0; j < 5; j++) for (let i = 0; i < 12; i++) {
    if (side === -1 && j > 1 && i > 5 && i < 10) continue;
    const a = i / 6 - 1, b = (i + 1) / 6 - 1;
    s.quad(plank(a,j*.2,side),plank(b,j*.2,side),plank(b,(j+1)*.2-.017,side),plank(a,(j+1)*.2-.017,side),wood[j%2]);
  }
  for (let i = 1; i < 8; i++) {
    const u = i / 4 - 1;
    s.tube([plank(u,1,-1),plank(u,.35,-1),plank(u,0,1),plank(u,.35,1),plank(u,1,1)],.049,.049,5,wood[2]);
  }
  return s;
}

// The fallen head is tilted, with the eyes and the fracture cut into the face.
function statue(s: Shape) {
  const x = 14.35, y = bed + .68, z = -54.65;
  const p = (u: number, v: number, d: number): P => [x + u*.86 + v*.48,y + v*.86-u*.48,z+d];
  const rings = [[-.61,.24,.31],[-.36,.43,.42],[.01,.54,.49],[.39,.51,.47],[.62,.32,.32],[.69,.09,.11]];
  for (let j = 0; j < rings.length-1; j++) for (let k = 0; k < 14; k++) {
    const ring = (i: number, n: number) => {
      const [v,w,d] = rings[i], a = n*tau/14;
      return p(Math.sin(a)*w,v,Math.cos(a)*d);
    };
    s.quad(ring(j,k),ring(j,k+1),ring(j+1,k+1),ring(j+1,k),stone[(k+j)%4],[Math.sin(k*tau/14),0,Math.cos(k*tau/14)]);
  }
  for (const side of [-1,1]) {
    s.quad(p(side*.11,.19,.479),p(side*.36,.24,.393),p(side*.34,.105,.414),p(side*.13,.1,.49),dark,[0,0,1]);
    s.tube([p(side*.1,.225,.51),p(side*.24,.26,.474),p(side*.4,.205,.387)],.047,.026,5,stone[2]);
    s.tri(p(0,.24,.50),p(side*.116,-.125,.49),p(0,-.09,.635),stone[side+1],[0,0,1]);
  }
  s.tube([p(-.19,-.27,.371),p(0,-.24,.432),p(.15,-.26,.386)],.019,.014,5,dark);
  s.tube([p(-.16,.66,.23),p(-.09,.5,.409),p(-.22,.36,.445),p(-.17,.26,.459)],.017,.012,5,dark);
}

function seabedLife() {
  const s = new Shape(), r = random(57), greens = ["#3e6145","#526c45","#6e7948","#274d40"].map(paint);
  for (let g = 0; g < 30; g++) {
    const x = 8 + r()*19, z = -52 - r()*13;
    if (x > 12 && x < 21 && z < -54 && z > -61) continue;
    for (let i = 0; i < 30; i++) {
      const a = r()*tau, t = r()*.86, px = x + Math.cos(a)*t, pz = z + Math.sin(a)*t;
      const h = g % 4 === 0 ? .34 + r()*1.35 : .15 + r()*.47, w = h*.063, lean = .1+r()*.28;
      const p = (u: number, side: number): P => [px+Math.cos(a)*u*u*lean-Math.sin(a)*w*side*(1-u),bed+h*u,pz+Math.sin(a)*u*u*lean+Math.cos(a)*w*side*(1-u)];
      for (let k = 0; k < 3; k++) {
        const a = k/3, b = (k+1)/3;
        s.quad(p(a,-1),p(a,1),p(b,1),p(b,-1),{...greens[(k+i)%4],sway:[a*a*h*.18,a*a*h*.18,b*b*h*.18,b*b*h*.18]});
      }
    }
  }
  for (let i = 0; i < 80; i++) {
    const x = 9+r()*16, z = -52-r()*11, y = bed + .046, rad = .05 + r()*.09;
    const c = [paint("#9f6247"),paint("#b8ad89"),paint("#323a38")][i%3];
    const p = (a: number, radius: number, high: number): P => [x+Math.cos(a)*radius,y+high,z+Math.sin(a)*radius];
    for (let j = 0; j < (i%3 === 1 ? 7 : 10); j++) {
      const a = j*tau/10, b = a+tau/20;
      s.tri(p(0,0,rad*.38),p(a,rad*(j%2 ? .41 : 1),0),p(b,rad*.43,0),c,[0,1,0]);
      s.tri(p(0,0,rad*.38),p(b,rad*.43,0),p(b+tau/20,rad*(j%2 ? 1 : .41),0),c,[0,1,0]);
      if (i%3 === 2) s.tri(p(a,rad*.31,.04),p(a+.1,rad*.52,.04),p(a,rad,.08),dark,[0,1,0]);
    }
  }
  return s;
}

function fish(wide: boolean) {
  const s = new Shape(), back = paint(wide ? "#557579" : "#46615c"), belly = paint(wide ? "#b7baa1" : "#a7b9ac");
  const h = wide ? .12 : .072;
  for (const side of [-1,1]) {
    const p: P = [0,h,0], q: P = [0,-h*.71,0], mid: P = [-.02,.003,side*h*.58];
    const head: P = [.23,0,0], tail: P = [-.2,0,0];
    s.tri(tail,p,mid,back,[0,0,side]); s.tri(p,head,mid,back,[0,0,side]);
    s.tri(tail,mid,q,belly,[0,0,side]); s.tri(q,mid,head,belly,[0,0,side]);
    s.tri([.13,.012,side*h*.29],[.17,.013,side*h*.19],[.146,.046,side*h*.23],dark);
  }
  s.tri([-.17,0,0],[-.29,h*.88,0],[-.26,0,.01],back);
  s.tri([-.17,0,0],[-.3,-h*.72,.01],[-.26,0,.01],belly);
  return shapeGeometry(s);
}

async function scannedRocks(bytes: ArrayBuffer, material: THREE.Material) {
  const model = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
  const source = (model.scene.getObjectByName("far") as THREE.Mesh).geometry.clone();
  source.computeBoundingBox();
  const bounds = source.boundingBox!, size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  source.translate(-center.x,-bounds.min.y,-center.z).scale(1/size.x,1/size.y,1/size.z);
  const n = source.getAttribute("normal"), colours = new Float32Array(n.count*3), tint = rgb("#718878");
  for (let i = 0; i < n.count; i++) {
    const light = .72 + Math.max(0,n.getY(i))*.28;
    colours.set(tint.map(c => c * light),i*3);
  }
  source.setAttribute("color",new THREE.BufferAttribute(colours,3));
  const rocks = new THREE.InstancedMesh(source,material,13);
  const r = random(72), m = new THREE.Object3D();
  for (let i = 0; i < rocks.count; i++) {
    m.position.set(8.6 + r()*17,bed-.13,i < 4 ? -52-r()*1.8 : -61-r()*6);
    m.rotation.y = r()*tau;
    m.scale.set(.7+r()*2.4,.53+r()*1.45,.6+r()*1.8);
    m.updateMatrix(); rocks.setMatrixAt(i,m.matrix);
  }
  rocks.computeBoundingSphere();
  return rocks;
}

export async function createBelow(world: World, sand: THREE.Texture, rockBytes: ArrayBuffer) {
  const root = new THREE.Group();
  const p = positionWorld, q = p.xz;
  const stoneMaterial = ink(engravedWater(attribute("color","vec3")));
  stoneMaterial.side = THREE.DoubleSide;
  const cut = sin(p.x.mul(11).add(p.y.mul(8)).add(q.y.mul(6)).add(noise(q.mul(2.1)).mul(1.4)));
  const engraving = smoothstep(-.99, -.89, cut).mul(.19).add(.81);
  const carved = ink(engravedWater(attribute("color","vec3")), engraving as Parameters<typeof ink>[1]);
  carved.side = THREE.DoubleSide;
  const ruins = new THREE.Mesh(shapeGeometry(landing()),carved);
  const rocks = await scannedRocks(rockBytes,stoneMaterial);
  for (const mesh of [ruins,rocks]) { mesh.castShadow = mesh.receiveShadow = true; root.add(mesh); }
  const floorMaterial = ink(engravedWater(mix(color("#879383"),color("#a0a997"),noise(q.mul(.31)).mul(.5).add(.5))),
    textureSand(sand) as Parameters<typeof ink>[1]);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(130,140),floorMaterial);
  floor.rotation.x = -Math.PI/2; floor.position.set(10,bed-.02,-49); floor.receiveShadow = true;

  const weed = unlit(waterColour(attribute("color","vec3")),{side:THREE.DoubleSide});
  const strength = attribute("sway","float");
  weed.positionNode = positionLocal.add(vec3(sin(time.mul(1.38).add(positionLocal.z.mul(.72))).mul(strength),0,sin(time.add(positionLocal.x.mul(.38))).mul(strength).mul(.55)));
  root.add(new THREE.Mesh(shapeGeometry(seabedLife()),weed));

  const swimmers = unlit(waterColour(attribute("color","vec3")),{side:THREE.DoubleSide});
  const shoals = [false,true].map(wide => new THREE.InstancedMesh(fish(wide),swimmers,wide ? 15 : 23));
  for (const shoal of shoals) { shoal.frustumCulled = false; root.add(shoal); }
  // One ray takes the deeper lane and glides away as the diver closes in.
  const rayShape = new Shape();
  const nose: P = [.47,0,0], throat: P = [.07,.10,0], tail: P = [-.39,0,0];
  for (const side of [-1,1]) {
    const tip: P = [-.22,-.045,side*.88], wing: P = [-.04,.045,side*.42];
    rayShape.tri(nose,throat,wing,paint("#78847a"),[0,1,0]);
    rayShape.tri(nose,wing,tip,paint("#667b72"),[0,1,0]);
    rayShape.tri(wing,tail,tip,paint("#435f59"),[0,1,0]);
    rayShape.tri(wing,throat,tail,paint("#65756a"),[0,1,0]);
  }
  rayShape.tube([tail,[-.72,.015,.034],[-1.04,.02,.08]],.041,.008,6,dark);
  const rayMaterial = swimmers.clone();
  rayMaterial.positionNode = positionLocal.add(vec3(0,sin(time.mul(4.7).sub(abs(positionLocal.z).mul(4))).mul(positionLocal.z.mul(positionLocal.z)).mul(.23),0));
  const ray = new THREE.Mesh(shapeGeometry(rayShape),rayMaterial);
  root.add(ray);
  const marker = new THREE.Object3D();
  let rayFlee = 0, lastTime = 0;
  const dust = new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),unlit(waterColour(vec3(...rgb("#92aaa1")))),113);
  const r = random(541);
  const drifting = Array.from({length:dust.count},()=>[8+r()*17,-7.9+r()*6,-65+r()*15,.007+r()*.022,r()*tau]);
  dust.frustumCulled = false; root.add(dust);
  return { root, floor, update(now: number, submerged: boolean, eye: THREE.Vector3, compiling: boolean) {
    floor.visible = compiling || submerged;
    root.visible = compiling || (submerged && eye.distanceToSquared(centerOfSite) < 36**2);
    if (!root.visible) return;
    const hero = world.heroes[world.active].pos;
    const a = now*.23;
    const x = 17.9 + Math.cos(a)*5.8, z = -58+Math.sin(a)*2.3;
    const dx = x-hero.x, dz = z-hero.z;
    const gap = Math.hypot(dx,hero.y+5.8,dz);
    const dt = Math.max(0,Math.min(.12,now-lastTime));
    lastTime = now;
    rayFlee += (Math.max(0,3.4-gap)*1.18-rayFlee)*Math.min(1,dt*3.8);
    const away = 1 / Math.max(.5,Math.hypot(dx,dz));
    ray.position.set(x+dx*away*rayFlee,-6.2+.51*Math.sin(a*2),z+dz*away*rayFlee);
    ray.rotation.y = Math.atan2(-Math.cos(a)*2.3,-Math.sin(a)*5.8);
    for (let g = 0; g < shoals.length; g++) {
      const shoal = shoals[g];
      for (let i = 0; i < shoal.count; i++) {
        const a = now*.36 + i*.068, radius = 3.4 + (i%5)*.39;
        const x = 15 + g*4 + Math.cos(a)*radius;
        const z = -55 - g*5 + Math.sin(a)*radius*.67;
        const y = -4.23 - g*1.5 + Math.sin(a*1.31+i)*.52;
        const dx = x-hero.x, dy = y-hero.y-.6, dz = z-hero.z, gap = Math.hypot(dx,dy,dz);
        const flee = Math.max(0,2.6-gap)**2*.22 / Math.max(.2,gap);
        marker.position.set(x+dx*flee,y+dy*flee,z+dz*flee);
        marker.rotation.set(0,Math.atan2(-Math.cos(a)*.67,-Math.sin(a)) + Math.sin(now*9+i)*.17,0);
        marker.scale.setScalar(.8+(i%6)*.094);
        marker.updateMatrix(); shoal.setMatrixAt(i,marker.matrix);
      }
      shoal.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < drifting.length; i++) {
      const [x,y,z,size,a] = drifting[i];
      marker.position.set(x+Math.sin(now*.34+a)*.54,y+Math.sin(now*.47+a)*.31,z+Math.cos(now*.29+a)*.44);
      marker.scale.set(size,size*1.45,size);
      marker.updateMatrix(); dust.setMatrixAt(i,marker.matrix);
    }
    dust.instanceMatrix.needsUpdate = true;
  } };
}

const centerOfSite = new THREE.Vector3(16,-5,-58);
function textureSand(sand: THREE.Texture) {
  return texture(sand,positionWorld.xz.mul(vec2(.8,.95))).r.mul(.36).add(.64);
}
