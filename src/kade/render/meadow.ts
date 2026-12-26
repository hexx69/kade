// Stubble and straw on a walkable terrace. Only nearby clumps have individual curved blades.
import * as THREE from "three/webgpu";
import { attribute, color, mix, normalWorld, positionLocal, positionWorld, sin, smoothstep, vec2, vec3 } from "three/tsl";
import type { World } from "../world.ts";
import { one, random, rgb, shade, Shape, unit, type P } from "../town/shape.ts";
import { shapeGeometry } from "./beach.ts";
import { ink, time, unlit } from "./materials.ts";
import { wheatField, fieldGround } from "./wheat.ts";
import { detailCoverage, detailMask, showDetail } from "./detail.ts";
import { noise } from "./noise.ts";

const ground = (x: number) => 4 + (-x - 20) * .09;
const path = (x: number) => 5 + Math.sin((x + 20) * .28) * 2.7 - Math.max(0, -x - 25) * .44;
const paint = (hex: string) => ({ colour: rgb(hex) });

function straw(s: Shape, x: number, z: number, y: number, w: number, h: number, count: number, seed: number, hollow = false) {
  const r = random(seed), strands = ["#b29858", "#a27b3d", "#d0b574", "#d9c78e", "#67512e"].map(paint);
  const bands = [1, 1.015, 1, .975, .93, .86, .76, .62, hollow ? .42 : .21];
  const sides = 44, last = bands.length - 1;
  const point = (i: number, t: number) => {
    const a = i / sides * Math.PI * 2, j = Math.min(last - 1, Math.floor(t)), f = t - j;
    const seams = .018 * Math.sin(t * 4.6 + a * 5) + .031 * Math.sin(a * 9 + t * .42);
    const radius = w * (bands[j] * (1-f) + bands[j+1]*f + seams);
    return [x + Math.cos(a)*radius, y + h*t/last, z + Math.sin(a)*radius] as P;
  };
  const normal = (p: P) => unit([p[0]-x,(p[1]-y)/h*w*.83,p[2]-z]);
  for (let i = 0; i < sides; i++) {
    for (let j = 0; j < last; j++) {
      const a = point(i,j), b = point(i+1,j), c = point(i+1,j+1), d = point(i,j+1);
      const k = .89 + .067*Math.cos(i*.71) + .061*Math.sin(i*1.45+j*.69);
      const base = { colour: shade(strands[j===0 ? 1 : 2].colour,k) };
      s.tri(a,b,c,base,normal(a),[normal(a),normal(b),normal(c)]);
      s.tri(a,c,d,base,normal(d),[normal(a),normal(c),normal(d)]);
    }
    const a = point(i,last), b = point(i+1,last);
    if (hollow) {
      const flatten = (p: P): P => [x + (p[0]-x)*.52,y+h*.45,z+(p[2]-z)*.52];
      s.quad(a,b,flatten(b),flatten(a),strands[i % 7 === 0 ? 1 : 0],[0,1,0]);
      s.tri(flatten(a),flatten(b),[x,y+h*.45,z],strands[1],[0,1,0]);
    } else s.tri(a,b,[x,y+h*1.02,z],strands[2],[0,1,0]);
  }
  if (hollow) for (let i = 0; i < 470; i++) {
    const a = r()*6.283, t = Math.sqrt(r()), k = t*.42;
    const px = x+Math.cos(a)*w*k, pz = z+Math.sin(a)*w*k;
    const py = y+h*(.45+Math.max(0,(t-.51)/.49)*.55)+.012;
    s.tri([px,py,pz],[px+.033,py+.004,pz+.005],[px+(r()-.3)*.16,py+.013,pz+.078],strands[i%4],[0,1,0]);
  }
  for (let i = 0; i < count; i++) {
    const a = r()*sides, t = r()*(last-.24), span = .13+r()*.28;
    const p = point(a,t), q = point(a+span,t+.15), end = point(a+span*(1+r()),Math.min(last,t+.35+r()*.31));
    const n = normal(p), lift = .014 + r()*.023;
    const offset = (p: P): P => [p[0]+n[0]*lift,p[1]+.014,p[2]+n[2]*lift];
    s.tri(offset(p),offset(q),offset(end),strands[i % 9 === 0 ? 4 : i % 4],n,[n,n,n]);
  }
}

function dressing(world: World) {
  const s = new Shape(), r = random(134);
  for (const p of world.area.pieces) {
    const [x, , z] = p.at;
    if (p.material === "haystack") {
      straw(s, x, z, ground(x)-.04, 1.79,1.76,3150,139,true);
      const y = ground(x);
      s.tube([[x-.34,y,z-.37],[x-.33,y+1.36,z-.36],[x-.44,y+2.3,z-.27]],.066,.037,7,paint("#71604a"));
      for (let i = 0; i < 16; i++) {
        const a = i*2.4, radius = 1.45+r()*.43;
        straw(s,x+Math.cos(a)*radius,z+Math.sin(a)*radius,y-.04,.15+r()*.18,.11+r()*.13,22,343+i);
      }
    }
    if (p.material !== "meadow-wall") continue;
    for (let row = 0; row < 4; row++) for (let k = 0; k < 4; k++) {
      const px = x - .88 + k * .5 + (row % 2) * .17 + (r() - .5) * .12;
      s.box([px, ground(px) - .13 + row * .23, z + (r() - .5) * .14], .40 + r() * .17, .17 + r() * .12, .48 + r() * .16,
        (r() - .5) * .38, paint(one(r, ["#777461", "#9c9278", "#a99d82", "#585c4c"])));
    }
  }
  for (let i = 0; i < 7; i++) {
    const x = -29.6 - i % 4 * .59, z = -8.7 - Math.floor(i / 4) * .71 + (r() - .5) * .3;
    straw(s, x, z, ground(x), .25 + r() * .11, .81 + r() * .26, 112, 241 + i);
    const p: P[] = Array.from({ length: 12 }, (_, j) => {
      const a = j / 11 * 6.283;
      return [x + Math.cos(a) * .294, ground(x) + .52, z + Math.sin(a) * .294];
    });
    s.tube(p, .023, .023, 4, paint("#4d4332"));
  }
  const cx = -35.2, cz = 4.2, cy = ground(cx), wood = paint("#62503b"), iron = paint("#2e3027");
  s.box([cx, cy + .5, cz], 2.5, .15, 1.58, 0, wood);
  for (const side of [-1, 1]) {
    s.box([cx, cy + .64, cz + side * .74], 2.5, .34, .12, 0, wood);
    const x = cx - .17, y = cy + .55, z = cz + side * .89;
    const axle: P = [x, y, z];
    const rim = Array.from({ length: 15 }, (_, i): P => [x + Math.cos(i / 14 * 6.283) * .55, y + Math.sin(i / 14 * 6.283) * .55, z]);
    s.tube(rim, .047, .047, 5, iron);
    for (let j = 0; j < 14; j += 2) s.tube([axle, rim[j]], .032, .033, 4, wood);
    s.tube([[cx + .9, cy + .5, cz + side * .44], [cx + 2.75, cy + .25, cz + side * .42]], .052, .036, 5, wood);
  }
  straw(s, cx, cz, cy + .65, .74, .76, 412, 93);
  straw(s, cx - .7, cz, cy + .65, .51, .55, 207, 94);

  for (let i = 0; i < 100; i++) {
    const x = -20.5-r()*29, z = path(x)+(r()-.5)*2.06, y = ground(x);
    const w = .025+r()**2*.14, a = r()*6.28;
    s.box([x,y-.013,z],w*1.6,w*.27,w,a,paint(one(r,["#9d8975","#b39e84","#7b6b57"])));
  }
  for (const [x,z,k,fig] of [[-41.6,-9,1,0],[-46.2,-12.8,.81,0],[-23.4,-13.9,.9,0],[-42,10.4,1.03,1]]) tree(s,x,z,k,!!fig,r);
  cypress(s,-46,-17.7,6.1,r);
  return s;
}

function tree(s: Shape, x: number, z: number, k: number, fig: boolean, r: ReturnType<typeof random>) {
  const y = ground(x), bark = paint("#5e5140"), cut = paint("#8e7b60");
  const at = (u: number,v: number,w: number): P => [x+k*u,y+k*v,z+k*w];
  const trunk = [at(0,0,0),at(.21,.54,.15),at(-.09,1.24,.22),at(.23,2.05,-.12)];
  s.tube(trunk,.32*k,.16*k,13,bark);
  for (let i = 0; i < 8; i++) {
    const a = i * 6.283 / 8, p = Math.cos(a), q = Math.sin(a);
    s.tube([at(p*.58,-.015,q*.58),at(.18+p*.34,.55,.15+q*.33),at(-.09+p*.21,1.27,.21+q*.2),
      at(.22+q*.14,2.02,-.12+p*.13)],(.075+r()*.042)*k,.021*k,6,i%3 ? bark : cut);
  }
  const colours = (fig ? ["#454d34","#667348","#788552","#9c9e58"] : ["#48584f","#68796a","#889987","#b1b6a0"]).map(paint);
  for (let i = 0; i < 9; i++) {
    const a = i*2.4, arm = .9+r()*1.2;
    const px = Math.cos(a)*arm, pz = Math.sin(a)*arm, py = 2.5+r()*.93;
    s.tube([trunk[2+i%2],at(px*.45,py-.7,pz*.5),at(px,py,pz)],.126*k,.025*k,7,bark);
    for (let j = 0; j < 220; j++) {
      const a = r()*6.28, d = Math.sqrt(r())*.94, u = px+Math.cos(a)*d, v = pz+Math.sin(a)*d;
      const h = py+(r()-.48)*(.98-d*.42), w = (fig ? .12 : .078)+r()*.13;
      const dx = Math.cos(a)*w, dz = Math.sin(a)*w;
      const shade = h > py + .21 ? 2+j%2 : h > py-.12 ? 1+j%2 : j%2;
      s.quad(at(u-dx,h,v-dz),at(u+dz*.44,h-.026,v-dx*.44),at(u+dx,h+.032,v+dz),at(u-dz*.45,h+.04,v+dx*.45),
        {...colours[shade],sway:[.017,.026,.042,.021]},[0,1,.23]);
    }
  }
}

function cypress(s: Shape,x: number,z: number,h: number,r: ReturnType<typeof random>) {
  const y = ground(x), p = (a: number,t: number,scale=1): P => {
    const radius = .82*Math.min(1,((t+.02)*5.5)**.6)*(1-t)**.86*(1+.11*Math.sin(a*7+t*23))*scale;
    return [x+Math.cos(a)*radius+t*.31,y+.31+h*t,z+Math.sin(a)*radius];
  };
  const hues = ["#303f31","#45513a","#536045","#687052"].map(paint);
  s.tube([[x,y,z],[x+.31,y+h,z]],.13,.017,6,paint("#584739"));
  for (let j = 0; j < 20; j++) for (let i = 0; i < 14; i++) {
    const a = i*6.283/14, b = (i+1)*6.283/14, t = j/20;
    s.quad(p(a,t),p(b,t),p(b,t+.05),p(a,t+.05),hues[0],[Math.cos(a),.21,Math.sin(a)]);
  }
  for (let i = 0; i < 2000; i++) {
    const a = r()*6.28, t = r()**.79*.973;
    s.tri(p(a-.055,t,1.035),p(a+.075,t,1.055),p(a+.09,t+.025,1.19),{...one(r,hues),sway:.028*t},[Math.cos(a),.29,Math.sin(a)]);
  }
}

function verge() {
  const s = new Shape(), r = random(67);
  for (let i = 0; i < 4; i++) straw(s, -3.55 - i * .28, .57 + (i % 2) * .54, 4, .18, .57 + .12 * (i % 3), 72, 961 + i);
  for (let i = 0; i < 100; i++) {
    const x = -3.71 - r() * 2.31, z = .17 + r() * .59, h = .12 + r() * .29;
    s.quad([x, 4.02, z], [x + .021, 4.02, z + .02], [x + .055, 4 + h * .65, z - .018],
      [x + .13, 4 + h, z - .07], { ...paint(one(r, ["#767649", "#aa9e61", "#c1ae75"])), sway: [0, 0, .021, .044] });
  }
  return s;
}

function wildflowers() {
  const patches = new Map<number, Shape>();
  const patch = (x: number) => {
    const key = Math.floor(x / 8);
    if (!patches.has(key)) patches.set(key, new Shape());
    return patches.get(key)!;
  };
  const r = random(1024), stem = paint("#4d5832"), inkCentre = paint("#201b18");
  const reds = ["#a33a32", "#c74d3b", "#d36651", "#8a302b"].map(paint);
  // Poppies follow open soil on the path edge. Thyme fills the sheltered cracks along the wall.
  for (let i = 0; i < 125; i++) {
    const drift = i % 7, x = -22.4-drift*3.22 + (r()-.5)*1.86;
    const z = path(x)+(drift%3 ? -1 : 1)*(.77+r()*.83), y = ground(x);
    const s = patch(x);
    const h = .27 + r() * .41, a = r() * 6.28, stage = i % 7, w = stage === 0 ? .023 : stage === 1 ? .043 : .06 + r() * .025;
    const top: P = [x + .065, y + h, z + .027];
    s.quad([x, y, z], [x + .013, y, z], [top[0] + .009, top[1], top[2]], top, { ...stem, sway: [0, 0, .054, .054] });
    s.tri([x + .022, y + h * .38, z + .006], [x - .065, y + h * .52, z - .018], [x - .021, y + h * .57, z + .028],
      { ...stem, sway: [.02, .032, .034] });
    for (let j = 0; j < (stage === 1 ? 2 : 4); j++) {
      const t = a + j * Math.PI / 2, tilt = stage === 1 ? -.45 : .31 + r() * .3;
      const edge = (turn: number, size: number, lift: number): P => [top[0] + Math.cos(t + turn) * w * size, top[1] + w * lift, top[2] + Math.sin(t + turn) * w * size];
      const left = edge(-.66, .8, tilt), right = edge(.63, .84, tilt), middle = edge(.07, 1.18, tilt + .18);
      const crease = edge(0, .54, tilt * -.28);
      const dye = stage === 0 ? stem : reds[stage === 1 ? 3 : (i + j) % 3];
      s.tri(top, left, crease, { ...dye, sway: [.054, .07, .064] }, [0, 1, 0]);
      s.tri(left, middle, crease, { ...dye, sway: [.07, .076, .064] }, [0, 1, 0]);
      s.tri(crease, middle, right, { ...dye, sway: [.064, .076, .07] }, [0, 1, 0]);
      s.tri(crease, right, top, { ...dye, sway: [.064, .07, .054] }, [0, 1, 0]);
      s.tri(edge(-.6, .22, .02), edge(0, .28, .06), edge(.61, .21, .02), { ...inkCentre, sway: .054 }, [0, 1, 0]);
    }
  }
  const thyme = ["#6c7252", "#ab8294", "#c5a2af", "#8e738f"].map(paint);
  for (let i = 0; i < 35; i++) {
    const cx = -31 - r() * 17, cz = -13.43 + r() * .68, s = patch(cx);
    for (let j = 0; j < 8; j++) {
      const a = j * 2.4, d = .04 + r() * .27, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, y = ground(x);
      const h = .11 + r() * .18, top: P = [x, y + h, z], base: P = [cx, ground(cx), cz];
      s.tri(base, [x + .018, y + .06, z], top, { ...thyme[0], sway: [0, .015, .025] });
      for (let k = 0; k < 3; k++) {
        const t = a + k * 2.4, dx = Math.cos(t) * .029, dz = Math.sin(t) * .029;
        s.tri(top, [x + dx - dz * .45, top[1] + .019, z + dz + dx * .45],
          [x + dx + dz * .45, top[1] + .026, z + dz - dx * .45], { ...thyme[1 + (i + k) % 3], sway: .025 });
      }
    }
  }
  for (let j = 0; j < 34; j++) {
    const x = -25.2 - (j%5)*3.7 + (r()-.5)*1.34, z = path(x)+(j%3 ? 1 : -1)*(.95+r()*.72), y = ground(x);
    const s = patch(x);
    const thistle = j % 3 === 0, h = .69 + r()*.47;
    const root: P = [x,y,z], tip: P = [x-.09,y+h,z+.058];
    s.tube([root,[x+.04,y+h*.52,z],tip],.012,.004,4,stem);
    for (let k = 0; k < 7; k++) {
      const a = k*2.4, dx = Math.cos(a), dz = Math.sin(a), v = y+.15+k*h*.084;
      s.quad([x,v,z],[x+dx*.09+dz*.03,v+.026,z+dz*.09-dx*.03],
        [x+dx*.21,v+.06,z+dz*.21],[x+dx*.1-dz*.025,v+.04,z+dz*.1+dx*.025],stem);
      const top = tip[1] - (thistle ? 0 : k*.037);
      const cx = tip[0], cz = tip[2];
      for (let p = 0; p < (thistle ? 2 : 5); p++) {
        const b = a+p*1.256;
        const w = thistle ? .045 : .041;
        s.tri([cx,top,cz],[cx+Math.cos(b)*w,top+.029,cz+Math.sin(b)*w],
          [cx+Math.cos(b+.51)*w,top+(thistle ? .053 : .014),cz+Math.sin(b+.51)*w],
          paint(thistle ? "#9c7199" : "#d4cbb2"),[0,1,0]);
      }
    }
  }
  // Raised ears along the track have parallax when an actor brushes them.
  for (let i = 0; i < 318; i++) {
    const x = -20.6-r()*28, z = path(x)+(i%2 ? 1 : -1)*(.98+r()*.56), y = ground(x);
    const s = patch(x);
    const h = .74+r()*.31, dx = (r()-.25)*.21, dz = (r()-.5)*.19;
    const at = (t: number,v=0): P => [x+t*t*dx+v,y+h*t,z+t*t*dz];
    const stem = paint("#a8956e"), straw = paint("#d2c0a0");
    s.quad(at(0,-.004),at(0,.004),at(.66,.004),at(.66,-.004),{...stem,sway:[0,0,.037,.037]});
    s.quad(at(.66,-.004),at(.66,.004),at(1,.004),at(1,-.004),{...stem,sway:[.037,.037,.067,.067]});
    for (let j = 0; j < 4; j++) {
      const t = .94+.041*j, side = j%2 ? -1 : 1;
      s.tri(at(t,-.006*side),at(t+.028,.018*side),at(t+.137,.023*side),{...straw,sway:.067},[0,1,.45]);
    }
  }
  return [...patches.values()];
}

async function printTexture(bytes: ArrayBuffer, repeat = false) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/webp" }));
  const scan = new THREE.Texture(bitmap);
  scan.flipY = false;
  scan.colorSpace = THREE.SRGBColorSpace;
  if (repeat) scan.wrapS = scan.wrapT = THREE.RepeatWrapping;
  scan.needsUpdate = true;
  return scan;
}

// The sea-facing lip keeps the walkable terrace profile, then steps down in broken beds.
function headland(bank: Shape, east: number, west: number, crest: number) {
  const r = random(948), stripes = ["#999384","#79776d","#aea18b","#8f8574","#665f58"].map(paint);
  const cells = 19;
  const widths = Array.from({length:cells+1},(_,i) => east+(west-east)*i/cells+(i>0&&i<cells ? (r()-.5)*.96 : 0));
  const nose = widths.map((x,i) => 1.4 + Math.sin(i*.94)*.67 + Math.sin(x*.24)*.64);
  const point = (i: number,j: number): P => {
    const x = widths[i], depth = [1.93,1.55,1.05,.66,.42,-.08][j];
    const slip = (j < 5 ? Math.sin(i*2.97+j*.83)*.31 : 0);
    const height = [-2.3,-.8,1.35,2.26,3.1,4][j];
    return [x+slip,j===5 ? ground(x) : height+(ground(x)-4)*j*.18 + Math.sin(i*2.2+j)*.22,crest-depth*nose[i]];
  };
  for (let i = 0; i < cells; i++) for (let j = 0; j < 5; j++) {
    const a = point(i,j), b = point(i+1,j), c = point(i+1,j+1), d = point(i,j+1);
    const c0 = stripes[(j+i%3)%stripes.length], c1 = stripes[(j+1+i%3)%stripes.length];
    bank.tri(a,b,c,c0,[0,0,-1]);
    bank.tri(a,c,d,c1,[0,0,-1]);
    if (j===1 || j===3) {
      const length = c[0]-d[0], y = d[1]-.046;
      bank.tri([d[0],y,d[2]-.035],[c[0],c[1]-.028,c[2]-.044],[d[0]+length*.81,y-.14,d[2]+(c[2]-d[2])*.8],stripes[4],[0,0,-1]);
    }
  }
  for (const i of [0,cells]) for (let j = 0; j < 5; j++) {
    const a = point(i,j), b = point(i,j+1);
    bank.quad(a,b,[b[0],b[1],crest+.04],[a[0],a[1],crest+.04],stripes[(j+2)%5],[i ? -1 : 1,0,0]);
  }
  for (let i = 0; i < 130; i++) {
    const x = east+(west-east)*r(), z = crest+r()*.49, y = ground(x);
    const root: P = [x,y-.065,z], h = .13+r()*.22, w = .04+r()*.048;
    bank.tri(root,[x+w,y-.045,z],[x+w*.84,y+h,z-.14],paint(i%3 ? "#9c9568" : "#716e4d"),[0,1,-1]);
  }
}

export async function createMeadow(world: World, wheat: ArrayBuffer, stubble: ArrayBuffer) {
  const root = new THREE.Group(), land = world.area.pieces.find(p => p.material === "meadow");
  if (!land) return { root, update() {} };
  const [atlas, surface] = await Promise.all([printTexture(wheat),printTexture(stubble,true)]);
  const bank = new Shape(), [x, , z] = land.at, [w, , d] = land.size, front = z - w / 2, back = z + w / 2;
  bank.quad([x, ground(x), front], [x - d, ground(x - d), front], [x - d, ground(x - d), back], [x, ground(x), back], paint("#897e4b"), [0, 1, 0]);
  headland(bank,x,x-d,front);
  for (const edge of [back]) bank.quad([x, -1, edge], [x - d, -1, edge], [x - d, ground(x - d), edge], [x, ground(x), edge], paint("#78684e"), [0, 0, Math.sign(edge - z)]);
  bank.quad([x - d, -1, front], [x - d, -1, back], [x - d, ground(x - d), back], [x - d, ground(x - d), front], paint("#675d46"), [-1, 0, 0]);
  const p = positionWorld, track = p.z.sub(p.x.add(20).mul(.28).sin().mul(2.7).add(5).sub(p.x.add(25).negate().max(0).mul(.44))).abs();
  const stain = noise(p.xz.mul(.35));
  const earthy = fieldGround(surface,vec2(p.x,p.z),stain,track);
  const groundMesh = new THREE.Mesh(shapeGeometry(bank), ink(mix(attribute("color", "vec3"), earthy, smoothstep(.75,.92,normalWorld.y).mul(smoothstep(3.95,4.01,p.y)))));
  groundMesh.receiveShadow = true; root.add(groundMesh);
  const objects = ink(attribute("color", "vec3"));
  objects.side = THREE.DoubleSide;
  objects.emissiveNode = vec3(smoothstep(.012,.032,attribute("sway","float")).mul(.17));
  objects.positionNode = positionLocal.add(vec3(sin(time.mul(1.4).add(positionLocal.z.mul(.45))).mul(attribute("sway", "float")), 0, 0));
  const dressingMesh = new THREE.Mesh(shapeGeometry(dressing(world)), objects);
  dressingMesh.receiveShadow = true;
  dressingMesh.geometry.computeBoundingBox();
  const viewFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
  const marker = new THREE.Mesh(shapeGeometry(verge()), objects);
  marker.receiveShadow = true;
  root.add(dressingMesh, marker);
  const flowerInk = detailMask(objects.clone(), true);
  const flowers = wildflowers().map(shape => {
    const mesh = new THREE.Mesh(shapeGeometry(shape), flowerInk);
    mesh.geometry.computeBoundingBox();
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  });

  const insects = meadowInsects();
  root.add(insects.mesh);
  const field = wheatField(world,atlas,ground,path,x,front,w,d);
  root.add(field.root);
  return { root, update(camera: THREE.PerspectiveCamera, compiling: boolean, range: number, simulationTime: number) {
    camera.updateMatrixWorld();
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    viewFrustum.setFromProjectionMatrix(viewProjection, camera.coordinateSystem);
    dressingMesh.visible = compiling || viewFrustum.intersectsBox(dressingMesh.geometry.boundingBox!);
    for (const mesh of flowers) {
      const distance = mesh.geometry.boundingBox!.distanceToPoint(camera.position);
      showDetail(mesh, detailCoverage(distance, 35 * range), true, compiling);
    }
    field.update(camera, compiling, range, simulationTime);
    insects.update(camera,compiling);
  } };
}


function meadowInsects() {
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),unlit(color("#bba474"),{side:THREE.DoubleSide}),24);
  const mark = new THREE.Object3D(), centre = new THREE.Vector3(-30,5,0);
  mesh.frustumCulled = false;
  return { mesh, update(camera: THREE.PerspectiveCamera, compiling: boolean) {
    mesh.visible = compiling || camera.position.distanceToSquared(centre) < 17**2;
    if (!mesh.visible) return;
    const t = time.value;
    for (let i = 0; i < 12; i++) {
      const a = t*(i < 5 ? 2.3 : 1.4)+i*6.24, x = -22.7-i*1.17 + Math.cos(a)*.58;
      const z = path(x)+(i%2 ? -1 : 1)*(1.12+Math.sin(a)*.41);
      const y = ground(x)+.75+Math.sin(a*1.73)*.17, size = i < 5 ? .017 : .037;
      for (const side of [-1,1]) {
        const flutter = Math.sin(t*(i<5 ? 48 : 23) + i);
        mark.position.set(x+side*size*.31,y,z);
        mark.rotation.set(-Math.PI*.5, a, side*flutter*.96);
        mark.scale.set(size,size*.77,1);
        mark.updateMatrix();
        mesh.setMatrixAt(i*2+(side+1)/2,mark.matrix);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  } };
}
