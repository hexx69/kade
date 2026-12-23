// @ts-nocheck
// People. Every motion of every person is worked out once while loading and kept in a picture (one row per moment, three
// texels per bone); the graphics chip then poses hundreds of them at almost no cost. Crowd decides what each one does.
import { HERO_MODELS, WARDROBE_UV_OFFSET, personLook, personScale } from "./looks.ts";
import { available, civilianDrive, strikeContact, strikeEnd, swingFrame } from "./incidents.ts";
import { wardrobeGeometry } from "./wardrobe-geometry.ts";
import { nightStreet } from "./residents.ts";
import { gaitRate, travelSpeed } from "./gait.ts";
import * as THREE from "three/webgpu";
import { Fn, attribute, positionGeometry, normalGeometry, normalLocal, positionPrevious, textureLoad, ivec2, int, vec3, vec4, float, mix, dot, sin, cos, texture } from "three/tsl";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RAPIER } from "./physics.ts";
import { lay, plan, CYCLE } from "./city.ts";

import { loadPoses } from "./load-poses.ts";
import {keep} from "./pose-library.ts";
const speaking = ["talk_1", "talk_2", "talk_excited", "talk_laugh"];
const listening = ["talk_listen", "idle_shift_weight", "idle_hands_on_hips"];
const resting = ["idle_1", "idle_2", "idle_watch", "idle_look_around", "idle_shift_weight"];
const guardHands = [[-.21, 1.45, .25], [.15, 1.48, .32]];
export const CAST = ["woman_1", "man_2", "woman_8", "man_7", "woman_3", "man_3", "woman_9", "man_8", "man_4", "woman_10", "man_9", "woman_5", "man_5", "woman_11", "man_10", "woman_6", "man_6", "woman_7"];

export class People {
  constructor(gl, base, scene, max = 12) { this.gl = gl; this.base = base + "people/"; this.scene = scene; this.max = max; this.kinds = new Map(); this.all = []; }
  /** Loads everybody, works out all poses into one stack of layers, one layer per person type. */
  async start(names) {
    const motion = (async () => {
      if (typeof __KADE_POSES__ !== "undefined") {
        try {
          const library = await loadPoses(__KADE_POSES__);
          this.samples = library.samples;
          this.info = library.info;
          this.motion = { animations: library.animations };
          return;
        } catch (error) {
          if (error.name === "AbortError") throw error;
          console.warn("Using source motion", error);
        }
      }
      [this.motion, this.info] = await Promise.all([
        this.gl.loadAsync(this.base + "motions.glb"), fetch(this.base + "motions.json").then(r => r.json()),
      ]);
    })();
    const [files, textures] = await Promise.all([
      Promise.all(names.map(n => this.gl.loadAsync(this.base.replace("people/", "melt/people/") + n + ".glb"))),
      this.melt.peopleTextures(), motion,
    ]);
    const ready = []; for (let i = 0; i < names.length; i++) { ready.push(this.bake(names[i], files[i], i)); if (i % 3 === 2) await new Promise((r) => setTimeout(r, 0)); }
    const B = ready[0].B, rows = Math.max(...ready.map((r) => r.rows)), W = B * 3, all = new Uint16Array(W * rows * 4 * ready.length); ready.forEach((r, i) => all.set(r.data, i * W * rows * 4)); const T = new THREE.DataArrayTexture(all, W, rows, ready.length); T.format = THREE.RGBAFormat; T.type = THREE.HalfFloatType; T.minFilter = T.magFilter = THREE.NearestFilter; T.needsUpdate = true; this.mat = this.melt.person(this.pose(T), textures); for (const r of ready) this.kinds.set(r.name, this.shape(r)); this.samples = null; this.motion = null; }
  bake(name, g, index) {
    const root = g.scene, clips = {}, skinned = []; let rows = 0; root.updateMatrixWorld(true); root.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); }); const skeleton = skinned[0].skeleton, B = skeleton.bones.length;
    const woman = /^woman/.test(name); for (const [c, info] of Object.entries(this.info)) { const kept = keep(c, info), tags = info.tags ?? []; if (!kept || (name !== "player" && (woman ? tags.includes("man") : tags.includes("woman")))) continue; const [secs, rate] = kept, a = this.motion.animations.find((x) => x.name === c), long = Math.min(secs, a.duration), n = Math.max(2, Math.round(long * rate)); clips[c] = { a, row: rows, n, rate: n / long, long, speed: this.info[c].speed ?? 0, whole: long >= a.duration - .01 }; rows += n; }
    // Two identical rows allow the normal interpolator to hold a two-handed aim.
    const aimRow = rows;
    rows += 8;
    const data = new Uint16Array(B * 3 * rows * 4), m = new THREE.Matrix4(), H = THREE.DataUtils.toHalfFloat, nodes = [], seen = new Map(), visit = (o) => { if (seen.has(o)) return seen.get(o); const up = o.parent && o.parent !== root.parent ? visit(o.parent) : -1, i = nodes.length; seen.set(o, i); nodes.push({ name: o.name, up, p: o.position.toArray(), q: o.quaternion.toArray(), s: o.scale.x, bone: -1 }); return i; }; skeleton.bones.forEach((x, i) => { nodes[visit(x)].bone = i; });
    const W = new Float64Array(nodes.length * 12), inv = skeleton.boneInverses.map((x) => x.elements);
    for (const [c, k] of Object.entries(clips)) { const s = this.sample(c, k); for (let i = 0; i < k.n; i++) for (let n = 0; n < nodes.length; n++) { const N = nodes[n], q = s.q.get(N.name), Q = q ?? N.q, o = q ? i * 4 : 0, x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3], pp = s.p.get(N.name), P = pp ?? N.p, po = pp ? i * 3 : 0, S = N.s, a = (1 - 2 * (y * y + z * z)) * S, b = 2 * (x * y - z * w) * S, d = 2 * (x * z + y * w) * S, e = 2 * (x * y + z * w) * S, f = (1 - 2 * (x * x + z * z)) * S, g = 2 * (y * z - x * w) * S, h = 2 * (x * z - y * w) * S, j = 2 * (y * z + x * w) * S, l = (1 - 2 * (x * x + y * y)) * S, tx = P[po], ty = P[po + 1], tz = P[po + 2], t = n * 12;
        if (N.up < 0) { W[t] = a; W[t + 1] = b; W[t + 2] = d; W[t + 3] = tx; W[t + 4] = e; W[t + 5] = f; W[t + 6] = g; W[t + 7] = ty; W[t + 8] = h; W[t + 9] = j; W[t + 10] = l; W[t + 11] = tz; } else { const u = N.up * 12; for (let r = 0; r < 12; r += 4) { const A = W[u + r], B_ = W[u + r + 1], C = W[u + r + 2]; W[t + r] = A * a + B_ * e + C * h; W[t + r + 1] = A * b + B_ * f + C * j; W[t + r + 2] = A * d + B_ * g + C * l; W[t + r + 3] = A * tx + B_ * ty + C * tz + W[u + r + 3]; } }
        if (N.bone >= 0) { const I = inv[N.bone]; let out = ((k.row + i) * B + N.bone) * 12; for (let r = 0; r < 12; r += 4) { const A = W[t + r], B_ = W[t + r + 1], C = W[t + r + 2]; for (let col = 0; col < 4; col++) data[out++] = H(A * I[col * 4] + B_ * I[col * 4 + 1] + C * I[col * 4 + 2] + (col === 3 ? W[t + r + 3] : 0)); } } } }
    const grip = this.aimPose(root,skeleton,this.sample("idle_1",clips.idle_1),data,aimRow);
    clips.aim = { row:aimRow,n:2,long:1,rate:2,speed:0,whole:true,grip };
    const closeGrip = this.aimPose(root,skeleton,this.sample("idle_1",clips.idle_1),data,aimRow+2,true);
    clips.sidearm = {...clips.aim, row:aimRow+2, grip:closeGrip};
    const idle = this.sample("idle_1", clips.idle_1);
    const fightRow = aimRow + 4;
    this.aimPose(root, skeleton, idle, data, fightRow, false, guardHands);
    this.aimPose(root, skeleton, idle, data, fightRow + 1, false, [[-.26, 1.37, .10], guardHands[1]]);
    const fist = this.aimPose(root, skeleton, idle, data, fightRow + 2, false, [[-.08, 1.37, .71], guardHands[1]]);
    this.aimPose(root, skeleton, idle, data, fightRow + 3, false, [[-.33, 1.39, .08], [.28, 1.24, .18]]);
    clips.brawl = {row: fightRow, n: 3, long: 3, rate: 1, speed: 0, posed: true, fist};
    clips.brawl_flinch = {row: fightRow + 3, n: 1, long: 1, rate: 1, speed: 0, posed: true};
    const neck = skeleton.bones.findIndex((b) => /neck/i.test(b.name)), under = new Set(); skeleton.bones[neck]?.traverse((b) => under.add(skeleton.bones.indexOf(b))); const pin = new THREE.Vector3().setFromMatrixPosition(m.copy(skeleton.boneInverses[Math.max(0, neck)]).invert());
    return { name, index, B, rows, data, clips, neck, pin, under, root, bones: skeleton.bones }; }
  aimPose(root, skeleton, idle, data, row, pistol=false, hands=null) {
    const rest = [];
    root.traverse(b => {
      const q = idle.q.get(b.name), p = idle.p.get(b.name);
      if (!q && !p) return;
      rest.push([b,b.position.clone(),b.quaternion.clone()]);
      if (q) b.quaternion.fromArray(q);
      if (p) b.position.fromArray(p);
    });
    root.updateMatrixWorld(true);
    const dir = new THREE.Vector3(), pivot = new THREE.Vector3(), parent = new THREE.Quaternion();
    const aim = (bone,end,x,y,z) => {
      bone.getWorldPosition(pivot);
      end.getWorldPosition(dir).sub(pivot).normalize();
      const turn = new THREE.Quaternion().setFromUnitVectors(dir,new THREE.Vector3(x,y,z).normalize());
      bone.parent.getWorldQuaternion(parent);
      bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
      bone.updateWorldMatrix(true,true);
    };
    let grip = new THREE.Vector3(.12,1.37,.41);
    for (const side of ["R","L"]) {
      const arm = root.getObjectByName("Bip01_"+side+"_UpperArm"), fore = root.getObjectByName("Bip01_"+side+"_Forearm"), hand = root.getObjectByName("Bip01_"+side+"_Hand");
      if (!arm || !fore || !hand) continue;
      const right = side==="R";
      // Solve the elbow against the grip of this weapon with the measured
      // limb lengths. The support hand sits farther forward on a long gun.
      const shoulder=arm.getWorldPosition(new THREE.Vector3());
      const elbow=fore.getWorldPosition(new THREE.Vector3());
      const wrist=hand.getWorldPosition(new THREE.Vector3());
      const upper=shoulder.distanceTo(elbow), lower=elbow.distanceTo(wrist);
      const target=hands ? new THREE.Vector3(...hands[right ? 0 : 1])
        : right ? new THREE.Vector3(-.08,1.39,pistol ? .46 : .26)
        : new THREE.Vector3(-.02,1.37,pistol ? .47 : .53);
      const axis=target.sub(shoulder);
      const reach=Math.max(Math.abs(upper-lower)+.002,Math.min(axis.length(),upper+lower-.002));
      axis.normalize();
      const along=(upper*upper-lower*lower+reach*reach)/(2*reach);
      const pole=new THREE.Vector3(right ? -.55 : .55,-1,0);
      pole.addScaledVector(axis,-pole.dot(axis)).normalize();
      pole.multiplyScalar(Math.sqrt(Math.max(0,upper*upper-along*along))).addScaledVector(axis,along);
      aim(arm,fore,pole.x,pole.y,pole.z);
      axis.multiplyScalar(reach).sub(pole);
      aim(fore,hand,axis.x,axis.y,axis.z);
      hand.traverse(b=>{
        const finger=/_Finger([0-4])([12]?)$/.exec(b.name);
        if (!finger) return;
        rest.push([b,b.position.clone(),b.quaternion.clone()]);
        b.rotateZ(finger[1]==="0" ? (hands ? .38 : .18) : finger[2] ? .78 : .52);
      });
      hand.updateWorldMatrix(true,true);
      if (right) {
        hand.getWorldPosition(grip);
        if (hands) {
          const knuckle = root.getObjectByName("Bip01_R_Finger2");
          if (knuckle) knuckle.getWorldPosition(grip);
        }
      }
    }
    const m = new THREE.Matrix4(), width=skeleton.bones.length*12;
    let cursor=row*width;
    skeleton.bones.forEach((bone,i)=>{
      m.multiplyMatrices(bone.matrixWorld,skeleton.boneInverses[i]);
      for (let r=0;r<3;r++) for(let c=0;c<4;c++) data[cursor++]=THREE.DataUtils.toHalfFloat(m.elements[c*4+r]);
    });
    if (!hands) data.copyWithin(cursor,cursor-width,cursor);
    for (let i = rest.length - 1; i >= 0; i--) {
      const [bone, p, q] = rest[i];
      bone.position.copy(p);
      bone.quaternion.copy(q);
    }
    root.updateMatrixWorld(true);
    return grip;
  }
  pose(T) { return Fn(() => { const J = attribute("skinIndex", "uvec4"), W = attribute("skinWeight", "vec4"), who = attribute("who", "vec4"), at = attribute("pose", "vec4"), look = attribute("look", "vec4"), who_ = int(look.z), neck = int(look.w), top = attribute("top", "float"), rowsOf = (row) => { const y = int(row), sum = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()]; for (const k of ["x", "y", "z", "w"]) { const x = int(J[k]).mul(3); for (let r = 0; r < 3; r++) sum[r].addAssign(textureLoad(T, ivec2(x.add(r), y)).depth(who_).mul(W[k])); } return sum; }, a = rowsOf(at.x), b = rowsOf(at.y), M = a.map((v, i) => mix(v, b[i], at.z)), p4 = vec4(positionGeometry, 1), n = normalGeometry, hub = vec4(0, 1.5, 0, 1), p = vec3(dot(M[0], p4), dot(M[1], p4), dot(M[2], p4)).toVar(), q = vec3(dot(M[0].xyz, n), dot(M[1].xyz, n), dot(M[2].xyz, n)).toVar();
      // the head and neck turn to what the person looks at; the row for the hub is the neck's own
      { const N3 = [0, 1, 2].map((r) => mix(textureLoad(T, ivec2(neck.mul(3).add(r), int(at.x))).depth(who_), textureLoad(T, ivec2(neck.mul(3).add(r), int(at.y))).depth(who_), at.z)), c = vec3(dot(N3[0], hub), dot(N3[1], hub), dot(N3[2], hub)), a = look.x.mul(top), b = look.y.mul(top), ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), spin = (v) => { const w = vec3(v.x, v.y.mul(cb).sub(v.z.mul(sb)), v.z.mul(cb).add(v.y.mul(sb))); return vec3(w.x.mul(ca).add(w.z.mul(sa)), w.y, w.z.mul(ca).sub(w.x.mul(sa))); }; p.assign(spin(p.sub(c)).add(c)); q.assign(spin(q)); }
      // An absent piece collapses before world placement, including in shadow passes.
      const tag = attribute("uv1", "vec2").x.negate().sub(WARDROBE_UV_OFFSET);
      const gear = attribute("wardrobe", "vec4").w;
      const selected = tag.lessThan(4).select(gear.mod(4), gear.div(4).floor().mul(4)).equal(tag);
      const visible = tag.lessThan(1).or(selected);
      // Both LODs and every accessory share a uniform scale around the
      // original foot-space origin. A positive uniform scale leaves normals alone.
      const stature = attribute("stature", "float");
      const ct = cos(at.w), st = sin(at.w), tip = (v) => vec3(v.x, v.y.mul(ct).add(v.z.mul(st)), v.z.mul(ct).sub(v.y.mul(st))), cy = cos(who.w), sy = sin(who.w), turn = (v) => vec3(v.x.mul(cy).add(v.z.mul(sy)), v.y, v.z.mul(cy).sub(v.x.mul(sy))), out = turn(visible.select(tip(p.mul(stature)), vec3(0))).add(who.xyz).toVar(); normalLocal.assign(turn(tip(q)).normalize()); positionPrevious.assign(out); return out; })(); }
  shape({ name, index, clips, neck, under, root, bones, data, B }) {
    const out = { name, index, neck, clips, list: [], near: [], far: [] };
    let wardrobe;
    for (const which of ["near", "far"]) {
      const node = root.getObjectByName(which), parts = [];
      node.traverse(o => {
        if (!o.isSkinnedMesh) return;
        const geometry = o.geometry.clone();
        for (const key of Object.keys(geometry.attributes)) {
          if (!["position", "normal", "uv", "uv1", "skinIndex", "skinWeight"].includes(key)) geometry.deleteAttribute(key);
        }
        parts.push(geometry);
      });
      let body = mergeGeometries(parts);
      if (which === "near") {
        body.computeBoundingBox();
        out.height = body.boundingBox.max.y - body.boundingBox.min.y;
      }
      wardrobe ??= wardrobeGeometry(name, body, bones, this.mat);
      if (wardrobe.length) body = mergeGeometries([body, ...wardrobe]);
      const stream = new THREE.InstancedInterleavedBuffer(new Float32Array(this.max * 17), 17)
        .setUsage(THREE.DynamicDrawUsage);
      const who = new THREE.InterleavedBufferAttribute(stream, 4, 0);
      const pose = new THREE.InterleavedBufferAttribute(stream, 4, 4);
      const look = new THREE.InterleavedBufferAttribute(stream, 4, 8);
      const outfit = new THREE.InterleavedBufferAttribute(stream, 4, 12);
      const stature = new THREE.InterleavedBufferAttribute(stream, 1, 16);
      out[which + "At"] = [who, pose, look, stream, outfit, stature];

      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setIndex(body.index);
      for (const key in body.attributes) geometry.setAttribute(key, body.attributes[key]);
      geometry.setAttribute("who", who);
      geometry.setAttribute("pose", pose);
      geometry.setAttribute("look", look);
      geometry.setAttribute("wardrobe", outfit);
      geometry.setAttribute("stature", stature);
      const joints = body.attributes.skinIndex, weights = body.attributes.skinWeight, top = new Float32Array(joints.count);
      for (let i = 0; i < joints.count; i++) {
        for (let k = 0; k < 4; k++) {
          if (under.has(joints.getComponent(i, k))) top[i] += weights.getComponent(i, k);
        }
      }
      if (which === "near") {
        // Bound the crown from the same baked head transform used on screen.
        const head = bones.findIndex(bone => /(?:^|_)head$/i.test(bone.name));
        if (head >= 0) {
          const crown = new THREE.Box3(), point = new THREE.Vector3(), positions = body.attributes.position;
          for (let i = 0; i < joints.count; i++) {
            if (top[i] < .95) continue;
            crown.expandByPoint(point.fromBufferAttribute(positions, i));
          }
          const half = THREE.DataUtils.fromHalfFloat;
          if (!crown.isEmpty()) for (const clipName of ["sit", "sit_relaxed", "sit_look_around"]) {
            const clip = clips[clipName];
            if (!clip) continue;
            clip.crown = -Infinity;
            for (let i = 0; i < clip.n; i++) {
              const offset = ((clip.row + i) * B + head) * 12 + 4;
              const x = half(data[offset]), y = half(data[offset + 1]), z = half(data[offset + 2]);
              const highest = x * (x < 0 ? crown.min.x : crown.max.x) + y * (y < 0 ? crown.min.y : crown.max.y)
                + z * (z < 0 ? crown.min.z : crown.max.z) + half(data[offset + 3]);
              clip.crown = Math.max(clip.crown, highest);
            }
          }
        }
      }
      geometry.setAttribute("top", new THREE.BufferAttribute(top, 1));
      geometry.instanceCount = 0;
      const mesh = new THREE.Mesh(geometry, this.mat);
      mesh.name = "people";
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.scene.add(mesh);
      out[which].push(mesh);
    }
    return out;
  }
  /** Turns of every joint at every kept moment of a clip; the same for everybody, so worked out once. */
  sample(name, k) { this.samples ??= new Map(); if (this.samples.has(name)) return this.samples.get(name); const q = new Map(), p = new Map(); for (const t of k.a.tracks) { const cut = t.name.lastIndexOf("."), node = t.name.slice(0, cut), kind = t.name.slice(cut + 1); if (kind !== "quaternion" && kind !== "position") continue; const w = kind === "position" ? 3 : 4, out = new Float32Array(k.n * w), f = t.createInterpolant(); for (let i = 0; i < k.n; i++) out.set(f.evaluate(i / k.n * k.long).slice(0, w), i * w); (w === 4 ? q : p).set(node, out); } const r = { q, p }; this.samples.set(name, r); return r; }
  async add(name, role, id, outfit) {
    const kind = this.kinds.get(name);
    if (!kind || kind.list.length >= this.max) return null;
    const p = new Person(kind, personLook(name, role, id, outfit), personScale(name, role, id, kind.height));
    kind.list.push(p);
    this.all.push(p);
    return p;
  }
  // Reuse the crowd batch and seated clips. Only occupied vehicles get a
  // driver, and passengers disappear with a disabled or destroyed bus.
  async cabins(traffic, patrols, player) {
    this.riders = [];
    const seat = async (car, name, id, side = 0, row = 0) => {
      const p = await this.add(name, car ? "rider" : "hero", id, player.hero?.outfit);
      if (!p) return;
      p.play(row ? (side > 0 ? "sit_relaxed" : "sit_look_around") : "sit", .76);
      p.fade = 1;
      this.riders.push({ p, car, side, row, detached: false });
    };
    this.motorist = player;
    await seat(null, player.hero?.vera ? HERO_MODELS.vera : HERO_MODELS.kade, "driver");
    let i = 0;
    for (const {car} of traffic.drivers) {
      await seat(car, CAST[i % CAST.length], "seat/" + i++);
      if (car.name === "bus" || car.name === "schoolbus") {
        for (let j = car.ai?.transit ? 3 : 1; j <= 5; j++) await seat(car, CAST[i % CAST.length], "seat/" + i++, j % 2 ? 1 : -1, j);
      }
    }
    for (const {car} of patrols) await seat(car, "man_3", "patrol/" + i++);
  }
  releaseDriver(car, passenger = false) {
    const rider = this.riders.find(r => r.car === car && (r.row > 0) === passenger && !r.detached);
    if (!rider) return null;
    rider.detached = true;
    return rider.p;
  }
  clearCabin(car) {
    for (const rider of this.riders) if (rider.car === car && !rider.detached) {
      rider.detached = true;
      rider.p.off = true;
    }
  }
  seatRiders(eye) {
    for (const {p, car, side, row, detached} of this.riders) {
      if (detached) continue;
      const c = car ?? this.motorist.car;
      // Passengers stay aboard if the driver flees. The wreck owns their fate
      // so restoring an exploded bus cannot bring the passengers back to life.
      const aboard = c && (c.driven || (row && c.damage?.driver === "flee"));
      p.tilt = c?.damage?.exploded ? -.68 : 0;
      p.rate = c?.damage?.exploded ? 0 : .76;
      p.off = !aboard || c.off || (!car && c.roadster && !c.damage?.exploded && this.motorist.hero)
        || (car && c === this.motorist.car && !row)
        || Math.abs(c.pos.x - eye.x) > 50 || Math.abs(c.pos.z - eye.z) > 50 || c.matrix.elements[5] < .8;
      if (p.off) continue;
      const bus = c.name === "bus", school = c.name === "schoolbus";
      const x = row ? side * .86 : bus || school ? .72 : c.width * .21;
      const z = row ? c.length * .32 - row * 1.26 : bus ? 4.52 : school ? 2.28 : c.name === "pickup" ? -.22 : .06;
      const seat = bus ? .96 : school ? 1.18 : c.name === "cop" ? .08 : Math.max(-.08, c.height - 1.36);
      const roof = bus || school ? c.height - .12 : c.kind?.roof ?? c.height - .12;
      const y = Math.min(seat, roof - (p.clip?.crown ?? 1.55) * (p.scale ?? 1) - .07);
      const m = c.matrix.elements;
      p.x = m[12] + m[0]*x + m[4]*y + m[8]*z;
      p.y = m[13] + m[1]*x + m[5]*y + m[9]*z;
      p.z = m[14] + m[2]*x + m[6]*y + m[10]*z;
      p.yaw = c.yaw;
    }
  }
  draw(dt, camera) { if (this.riders) this.seatRiders(camera.position); const e = camera.position; this.f ??= new THREE.Frustum(); this.m ??= new THREE.Matrix4(); this.b ??= new THREE.Sphere(new THREE.Vector3(), 1.6); this.f.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const k of this.kinds.values()) {
      if (!k.list) continue;
      let n = 0, f = 0;
      for (const p of k.list) {
        const d = Math.hypot(p.x - e.x, p.z - e.z);
        if (p.hidden || p.off || d > 150) continue;
        this.b.center.set(p.x, p.y + .9 * p.scale, p.z);
        this.b.radius = 1.6 * p.scale;
        if (d > 12 && !this.f.intersectsSphere(this.b)) continue;
        p.advance(dt);
        const near = d < 17, i = near ? n++ : f++;
        const [w, a, l, , style, stature] = near ? k.nearAt : k.farAt;
        const { tint, gear } = p.appearance;
        style.setXYZW(i, tint[0], tint[1], tint[2], gear);
        stature.setX(i, p.scale);
        l.setXYZW(i, p.lookX, p.lookY, k.index, k.neck);
        w.setXYZW(i, p.x, p.y, p.z, p.yaw);
        a.setXYZW(i, p.r0, p.r1, p.mix, p.tilt);
      }
      for (const [l, c, at] of [[k.near, n, k.nearAt], [k.far, f, k.farAt]]) { for (const m of l) { m.geometry.instanceCount = c; m.visible = c > 0; } if (c) at[3].needsUpdate = true; } } }
}
class Person {
  constructor(kind, appearance, scale) {
    Object.assign(this, { kind, appearance, scale });
    this.x = this.y = this.z = this.yaw = this.tilt = 0;
    this.rate = 1;
    this.lookX = this.lookY = 0;
    this.gaze = null;
    this.hidden = false;
    this.woman = /^woman/.test(kind.name);
    this.walk = this.woman ? "walk_f" : "walk_m";
    this.clip = this.old = kind.clips.idle_1;
    this.t = Math.random() * 9;
    this.t0 = 0;
    this.fade = 1;
    this.r0 = this.r1 = this.mix = 0;
  }
  play(name, rate = 1, keepStep = false) {
    const c = this.kind.clips[name];
    if (c !== this.clip) {
      this.old = this.clip;
      this.oldRate = this.old.speed && !c.speed ? 0 : this.rate;
      this.t0 = this.t;
      this.t = keepStep && this.old.speed && c.speed ? (this.t / this.old.long % 1) * c.long : c.whole && !c.speed ? Math.random() * c.long : 0;
      this.clip = c;
      this.fade = 0;
    }
    this.rate = rate;
  }
  /** gaze: a point [x, y, z] to look at, or null */
  advance(dt) {
    let gx = 0, gy = 0;
    const z = this.gaze;
    if (z) {
      const angle = Math.atan2(z.x - this.x, z.z - this.z) - this.yaw;
      const d = Math.atan2(Math.sin(angle), Math.cos(angle));
      if (Math.abs(d) < 1.9) {
        gx = Math.max(-1.15, Math.min(1.15, d));
        gy = Math.max(-.35, Math.min(.35, -Math.atan2(z.y - this.y - 1.6 * this.scale, Math.hypot(z.x - this.x, z.z - this.z))));
      }
    }
    const k = Math.min(1, dt * 5), c = this.clip;
    this.lookX += (gx - this.lookX) * k;
    this.lookY += (gy - this.lookY) * k;
    this.t += dt * this.rate;
    const f = this.frame(c, this.t), i = Math.floor(f);
    this.fade = Math.min(1, this.fade + dt * 5.5);
    if (this.fade < 1) {
      this.t0 += dt * this.oldRate;
      this.r0 = this.old.row + Math.floor(this.frame(this.old, this.t0));
      this.r1 = c.row + i;
      this.mix = this.fade * this.fade * (3 - 2 * this.fade);
    } else {
      this.r0 = c.row + i;
      this.r1 = c.row + (c.whole ? (i + 1) % c.n : Math.min(c.n - 1, i + 1));
      this.mix = f - i;
    }
  }
  frame(c, t) {
    if (c.posed) return Math.min(c.n - 1, t);
    if (c.whole) return (t / c.long % 1) * c.n;
    const u = t % (2 * c.long);
    return (u < c.long ? u : 2 * c.long - u) / c.long * (c.n - 1);
  }
}

/** Who is in the street and what they are up to. Everybody walks to somewhere: a shop, a window, a bench, the corner, across the road.
 *  They look at what is near, make room, speak, and run from danger. */
export class Crowd {
  constructor(people, physics, traffic, garage, voices, seed = 21) { Object.assign(this, { people, physics, traffic, garage, voices }); let s = seed; this.rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; this.list = []; this.hazards = []; this.tick = 0; this.limit = 1e9; this.alarm = null; physics.before.push((dt) => this.step(dt)); }
  ran(a, b) { return a + (b - a) * this.rnd(); }
  has(p, tag, wish) { const c = p.kind.clips; return wish.find((n) => c[n]) ?? null; }
  block(i, j) { return lay.blocks.find((b) => b.i === i && b.j === j); }
  /** the four sides of a block: north going east, east going south, south going west, west going north */
  side(b, e, inset) { const o = this.o ??= [0, 0, 0, 0, 0], w = b.x1 - b.x0 - 2 * inset, h = b.z1 - b.z0 - 2 * inset; if (e === 0) { o[0] = b.x0 + inset; o[1] = b.z0 + inset; o[2] = 1; o[3] = 0; o[4] = w; } else if (e === 1) { o[0] = b.x1 - inset; o[1] = b.z0 + inset; o[2] = 0; o[3] = 1; o[4] = h; } else if (e === 2) { o[0] = b.x1 - inset; o[1] = b.z1 - inset; o[2] = -1; o[3] = 0; o[4] = w; } else { o[0] = b.x0 + inset; o[1] = b.z1 - inset; o[2] = 0; o[3] = -1; o[4] = h; } return o; }
  body(w) {
    const p = w.p, scale = p.scale ?? 1;
    const y = p.y + .85 * scale;
    w.body = this.physics.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(p.x, y, p.z));
    w.sensor = this.physics.world.createCollider(RAPIER.ColliderDesc.capsule(.55 * scale, .28 * scale).setSensor(true), w.body);
    w.bodyScale = scale;
    w.next = { x: p.x, y, z: p.z };
  }
  base(p, id) { const drive = id ? civilianDrive(id) : null; if (drive) p.nature = drive.nature; return { p, id, drive, flinch: 0, pain: 0, restAt: 3 + p.t, ox: 0, oz: 0, vx: 0, vz: 0, scared: 0, down: 0, wait: 0, seen: 0 }; }
  gait(p) { const mine = Object.entries(p.kind.clips).filter(([n, c]) => c.speed > .5 && c.speed < 2 && n.startsWith("walk")).map(([n]) => n); return mine[Math.floor(this.rnd() * mine.length)] ?? p.walk; }
  async walkers(n) { for (let k = 0; k < n; k++) { const p = await this.people.add(CAST[k % CAST.length], "civilian", "walker/" + k); if (!p) continue; const b = lay.blocks[Math.floor(this.rnd() * lay.blocks.length)], dir = this.rnd() < .5 ? 1 : -1; p.walk = this.gait(p); const home = p.kind.clips[p.walk].speed, w = Object.assign(this.base(p, "walker/" + k), { b, e: Math.floor(this.rnd() * 4), dir, lane: 2.5 + dir * .6 + this.ran(-.25, .25), u: 0, v: Math.max(.85, Math.min(1.75, home * this.ran(.95, 1.18))), cross: null, act: null, next_: this.ran(2, 22) }); w.inset = w.lane; w.u = this.rnd() * this.side(b, w.e, w.inset)[4]; this.set(w); this.body(w); this.list.push(w);
    } }
  async still(x, y, z, yaw, clip, kind, group = null, id = x + "/" + z, role = "civilian") {
    const fit = role === "civilian" && clip.startsWith("sit") ? "bench" : role;
    const p = await this.people.add(kind, fit, id);
    if (!p) return null;
    p.x = x; p.y = y; p.z = z; p.yaw = yaw;
    p.play(clip, this.ran(.9, 1.1));
    const w = Object.assign(this.base(p, id), { fixed: [x, y, z, yaw, clip], group });
    w.streetHours = (group?.all[0]?.streetHours ?? w.drive.urgency);
    this.body(w); this.list.push(w); return w;
  }
  async groups(n) { for (let k = 0; k < n; k++) { const b = lay.blocks[Math.floor(this.rnd() * lay.blocks.length)], e = Math.floor(this.rnd() * 4), [x, z, dx, dz, L] = this.side(b, e, 3.35), u = 6 + this.rnd() * (L - 12), a = this.rnd() * 6.283, m = this.rnd() < .35 ? 3 : 2, group = { turn: 0, t: 0, all: [] }, cx = x + dx * u, cz = z + dz * u; for (let i = 0; i < m; i++) { const q = a + i / m * 6.283, r = .5 + (m - 2) * .12;
      let kind = Math.floor(this.rnd() * CAST.length);
      while (group.all.some(member => member.p.kind.name === CAST[kind])) kind = (kind + 1) % CAST.length;
      const w = await this.still(cx + Math.sin(q) * r, plan.kerb, cz + Math.cos(q) * r, q + Math.PI, "idle_1", CAST[kind], group, "group/" + k + "/" + i); if (w) group.all.push(w); } } }
  set(w) { const [x, z, dx, dz] = this.side(w.b, w.e, w.inset), p = w.p; p.x = x + dx * w.u + w.ox; p.z = z + dz * w.u + w.oz; p.y = plan.kerb; w.hx = dx * w.dir; w.hz = dz * w.dir; w.want = Math.atan2(w.hx, w.hz); }
  toward(a, b, k) { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * Math.min(1, k); }
  push(w) {
    const p = w.p, scale = p.scale ?? 1, n = w.next;
    // Ejected riders take over a pooled body. Fit it when its occupant changes.
    if (w.sensor && scale !== w.bodyScale) {
      w.sensor.setHalfHeight(.55 * scale);
      w.sensor.setRadius(.28 * scale);
      w.bodyScale = scale;
    }
    n.x = p.x; n.y = p.y + .85 * scale; n.z = p.z;
    w.body.setNextKinematicTranslation(n);
  }
  /** Something frightening happened here: everybody close runs. */
  scare(x, z, r = 22) { this.alarm = { x, z }; for (const w of this.list) { const d = Math.hypot(w.p.x - x, w.p.z - z); if (d > r || w.down > 0 || w.p.hidden || w.p.off || w.p.aboard) continue; this.flee(w, w.p.x - x || .1, w.p.z - z, this.ran(3, 7) * (1 - d / r * .5)); } }
  flee(w, dx, dz, time) { const l = Math.hypot(dx, dz) || 1, p = w.p; if (w.scared <= 0) this.voices?.say("SCARED", p, p.x, p.z); w.scared = Math.max(w.scared, time); w.act = null; w.fight = 0; w.strikeTime = 0; w.vx = dx / l * 4.4; w.vz = dz / l * 4.4; p.gaze = null; p.play("sprint", this.ran(.95, 1.2) / (p.scale ?? 1)); }

  vary(p, choices) {
    const i = Math.floor(this.rnd() * choices.length);
    for (let n = 0; n < choices.length; n++) {
      const name = choices[(i + n) % choices.length];
      if (p.kind.clips[name] && p.kind.clips[name] !== p.clip) {
        p.play(name, this.ran(.89, 1.09));
        return;
      }
    }
    p.play("idle_1");
  }

  converse(g, dt) {
    const incident = this.incidents?.active;
    if (incident && incident.a.group === g &&
        (!incident.outcome || this.incidents.time < incident.settledAt)) return;
    g.t -= dt;
    if (g.t > 0) return;
    const count = g.all.length;
    let speaker, listener;
    for (let i = 1; i <= count; i++) {
      const index = (g.turn + i) % count, q = g.all[index];
      if (q.scared > 0 || q.down > 0 || q.fight > 0 || q.reaction > 0 || q.p.off || q.p.hidden || q === incident?.caller) continue;
      if (!speaker) speaker = q;
      else listener = q;
    }
    g.t = this.ran(2.4, 6.5);
    if (!speaker) return;
    if (!listener) {
      speaker.p.gaze = null;
      this.vary(speaker.p, resting);
      return;
    }
    g.turn = g.all.indexOf(speaker);
    for (let i = 0; i < count; i++) {
      const q = g.all[i];
      if (q.scared > 0 || q.down > 0 || q.fight > 0 || q.reaction > 0 || q.p.off || q.p.hidden || q === incident?.caller) continue;
      this.vary(q.p, q === speaker ? speaking : listening);
      q.p.gaze = q === speaker ? listener.p : speaker.p;
    }
    this.voices?.say("CHAT", speaker.p, speaker.p.x, speaker.p.z, .7);
  }

  step(dt) { const T = this.traffic.t, me = this.player, foot = me && !me.car, my = me?.car ? me.car.pos : me?.at; this.tick++;
    this.residents?.passengers();
    const street = this.residents ? nightStreet(this.residents.hour()) : 1;
    for (let n = 0; n < this.list.length; n++) {
      const w = this.list[n], p = w.p, r = w.resident;
      if (r) {
        const on = this.residents.active(r);
        p.off = !on && !p.aboard;
        if (on !== w.residentBody) {
          w.residentBody = on;
          w.body.setEnabled(on);
        }
      } else {
        const off = n >= this.limit || (w.streetHours ?? w.drive?.urgency ?? 0) > street;
        if (off !== !!p.off) {
          p.off = off;
          w.body.setEnabled(!off);
          if (w.mate) w.mate.off = off;
        }
      }
    }
    if (my && !me.room && !me.frozen && me.health > 0) this.incidents?.step(dt, my);
    // Position, traffic hazards and reactive states advance every physics tick.
    // Stagger only ambient scans and choices whose answers can be reused.
    const hazards = this.hazards;
    hazards.length = 0;
    for (const c of this.garage.cars) if (!c.off && c.driven && Math.abs(c.v) >= 3.2) hazards.push(c);
    for (let n = 0; n < this.list.length; n++) { const w = this.list[n], p = w.p;
      const rangeX = (my?.x ?? p.x) - p.x, rangeZ = (my?.z ?? p.z) - p.z;
      const range = rangeX * rangeX + rangeZ * rangeZ;
      const detailed = range < 28 ** 2 || w.cross || w.act || w.scared > 0 || w.reaction > 0 ||
        w.down > 0 || w.fight > 0 || w.wait > 0 || w.group || w.mate;
      const stride = detailed ? 1 : range < 65 ** 2 ? 6 : 18;
      const ambient = (this.tick + n) % stride === 0;
      w.senseElapsed = (w.senseElapsed ?? 0) + dt;
      const senseElapsed = w.senseElapsed;
      if (ambient) w.senseElapsed = 0; if (p.off || p.aboard) continue; if (w.group && w.group.all[0] === w) this.converse(w.group, dt);
      if (w.down > 0) { this.lie(w, dt); this.push(w); continue; } if (p.hidden) { w.act.t -= dt; if (w.act.t <= 0) { p.hidden = false; w.act = null; w.next_ = this.ran(12, 30); p.yaw = w.want; } continue; }
      if (w.pain > 0) {
        w.pain = Math.max(0, w.pain - dt * .055);
        const stride = Math.max(0, Math.sin(p.t * 6.283 / p.clip.long));
        p.tilt = -w.pain * (.055 + .055 * stride);
      }
      // Traffic can interrupt a windup or a phone call.
      for (const c of hazards) { const rx = p.x - c.pos.x, rz = p.z - c.pos.z; if (rx * rx + rz * rz > 900) continue; const s = Math.sign(c.v), f = (rx * c.fwd.x + rz * c.fwd.z) * s, side = rx * c.fwd.z - rz * c.fwd.x, v = Math.abs(c.v); if (f < -1 || f > c.length / 2 + 1.5 + v * .95) continue; const half = c.width / 2; if (Math.abs(side) < half + .15 && Math.abs(f) < c.length / 2 + .25) { this.hit(w, c, v); break; } if (w.scared <= 0 && Math.abs(side) < half + .75 && (!c.ai || p.y < .1)) { const k = side >= 0 ? 1 : -1; this.flee(w, c.fwd.z * k, -c.fwd.x * k, this.ran(.9, 1.5)); break; } }
      if (w.down > 0) continue;
      if (w.reaction > 0) {
        w.reaction -= dt;
        if (w.reply === "phone" && !(w.flinch > 0)) p.play("phone");
        if (w.flinch > 0) {
          w.flinch = Math.max(0, w.flinch - dt);
          p.tilt = -.17 * Math.sin(Math.PI * w.flinch / .32);
        }
        const source = w.reactionFrom ?? my;
        p.yaw = this.toward(p.yaw, Math.atan2(source.x - p.x, source.z - p.z), dt * 10);
        p.gaze = source;
        if (w.reaction <= 0) {
          if (w.reply === "fight" && !(this.fighter?.fight > 0)) {
            this.fighter = w; w.fight = 8; w.strikeTime = 0; w.guardTime = .33;
          }
          else this.flee(w, p.x - source.x || .1, p.z - source.z, w.reactionFrom ? 3 : w.reply === "phone" ? 6 : 15);
          w.reactionFrom = null;
        }
        this.push(w); continue;
      }
      if (w.fight > 0) { this.brawl(w, dt); continue; }
      if (w.scared > 0) {
        w.scared -= dt;
        const pace = 1 - w.pain * .48;
        if (w.pain > 0) p.rate = pace / (p.scale ?? 1);
        const vx = w.vx * pace, vz = w.vz * pace, speed = Math.hypot(vx, vz) || 1;
        if (this.physics.ray(p.x, p.y + .8, p.z, vx / speed, 0, vz / speed, .8, w.body) > .75) {
          p.x += vx * dt; p.z += vz * dt; w.ox += vx * dt; w.oz += vz * dt;
        } else {
          const side = n % 2 ? 1 : -1; w.vx = -vz * side / pace; w.vz = vx * side / pace;
        }
        p.yaw = this.toward(p.yaw, Math.atan2(w.vx, w.vz), dt * 12);
        if (w.mate) this.beside(w, dt);
        if (w.scared <= 0) { if (!w.fixed) { w.cross = null; this.home(w); } w.wait = .4; }
        this.push(w); continue;
      }

      if (this.incidentPose(w, dt)) { this.push(w); continue; }

      // what the eyes do: the player when close, else whoever is near, else ahead
      if (ambient && my) { const d = Math.sqrt(range); w.near = d; if (d < (me.car ? 9 : 4.5) && (!w.group || d < 1.8)) { p.gaze = my; w.seen += dt; } else { if (p.gaze === my) p.gaze = null; w.seen = Math.max(0, w.seen - senseElapsed); }
        if (foot && d < .62 && Math.hypot(me.vel.x, me.vel.z) > 1.2 && !w.bumped) { w.bumped = 3; const l = d || 1, k = Math.hypot(me.vel.x, me.vel.z); p.x += (p.x - my.x) / l * .35; p.z += (p.z - my.z) / l * .35; w.ox += (p.x - my.x) / l * .35; w.oz += (p.z - my.z) / l * .35; this.voices?.say(k > 5 ? "ANGRY" : "BUMPED", p, p.x, p.z); w.wait = this.ran(1, 2.4); p.play(this.has(p, "", this.rnd() < .5 ? ["react_angry", "idle_2"] : ["react_shrug", "idle_2"])); w.act = null; }
        else if (foot && w.seen > .35 && d < 2.4 && !w.bumped) { this.voices?.say("GREET", p, p.x, p.z); w.bumped = 9; } if (w.bumped) w.bumped = Math.max(0, w.bumped - senseElapsed); }

      const off = Math.hypot(w.ox, w.oz), back = off > .02 ? Math.min(1, 1.2 * dt / off) : 0; if (w.wait > 0) { w.wait -= dt; if (w.wait > 0) { this.push(w); continue; } }
      if (w.resident) {
        this.residents.onFoot(w.resident, dt, range < 48 ** 2);
        this.push(w);
        continue;
      }
      if (w.fixed) { // people who stay: they talk in turns and look at each other
        if (back) { this.walkPose(p, off * back / dt); w.ox -= w.ox * back; w.oz -= w.oz * back; p.x = w.fixed[0] + w.ox; p.z = w.fixed[2] + w.oz; p.yaw = this.toward(p.yaw, Math.atan2(-w.ox, -w.oz), dt * 8); this.push(w); if (off < .05) { w.ox = w.oz = 0; p.play(w.fixed[4]); } continue; }
        p.yaw = this.toward(p.yaw, w.fixed[3], dt * 4); if (!w.group && w.fixed[4].startsWith("idle") && (w.restAt -= dt) <= 0) {
          this.vary(p, resting);
          w.restAt = this.ran(5, 13);
        }
        continue;
      }

      if (w.cross) { this.crossing(w, dt, T); if (w.mate) this.beside(w, dt); continue; }
      const [x, z, dx, dz, L] = this.side(w.b, w.e, w.inset), hx = dx * w.dir, hz = dz * w.dir; let v = w.v * (1 - .32 * w.pain), lane = w.lane;
      // a reason to stop
      if (!w.act) { w.next_ -= dt; if (w.next_ <= 0 && ambient && w.u > 7 && w.u < L - 7 && !w.turned) { const r = this.rnd(), front = w.b.kind !== "P" && !(w.b.yard && w.e === 2); w.act = r < .26 && front ? { do: "window", t: this.ran(4, 9), lane: 3.75 } : r < .46 && front && !w.mate ? { do: "enter", t: this.ran(10, 30), lane: 4.35 } : r < .66 ? { do: "phone", t: this.ran(5, 12), lane: 3.5 } : r < .84 ? { do: "look", t: this.ran(3, 7), lane: w.lane, clip: ["idle_look_around", "idle_watch", "idle_stretch", "idle_shift_weight"][Math.floor(this.rnd() * 4)] } : { do: "back", t: .1, lane: w.lane }; } }
      const a = w.act; if (a) { lane = a.lane; if (Math.abs(w.inset - lane) < .12) { if (a.do === "enter") { p.hidden = true; w.next_ = 99; this.push(w); continue; } if (a.do === "back") { w.dir *= -1; w.lane = 2.5 + w.dir * .6 + this.ran(-.25, .25); w.act = null; w.next_ = this.ran(10, 30); continue; } a.t -= dt; const wall = Math.atan2(-dz, dx) + Math.PI; p.play(this.has(p, "", a.do === "phone" ? ["phone"] : a.do === "window" ? ["idle_hands_on_hips", "idle_2"] : [a.clip, "idle_2"])); if (a.do === "window") p.yaw = this.toward(p.yaw, Math.atan2(-dz, dx), dt * 4); else if (a.do === "phone") p.yaw = this.toward(p.yaw, Math.atan2(dz, -dx), dt * 3); if (w.mate) this.beside(w, dt, true); if (a.t <= 0) { w.act = null; w.next_ = this.ran(9, 32); } this.push(w); continue; } }
      // make room for whoever comes the other way
      if (ambient) { let give = 0; w.brake = 1; for (const o of this.list) { if (o === w || o.p.hidden || o.p.off) continue; const rx = o.p.x - p.x, rz = o.p.z - p.z; if (rx * rx + rz * rz > 9) continue; const f = rx * hx + rz * hz, s = rx * dz - rz * dx; if (f > .2 && f < 2.8 && Math.abs(s) < .6) give += s > 0 ? -.55 : .55; } if (foot) { const rx = my.x - p.x, rz = my.z - p.z, f = rx * hx + rz * hz, s = rx * dz - rz * dx; if (f > 0 && f < 2.6 && Math.abs(s) < .75) { give += s > 0 ? -.8 : .8; w.brake = f < .8 ? .1 : .8; } else w.brake = 1; } w.give = give; }
      const ox = p.x, oz = p.z;
      const goal = Math.max(1.5, Math.min(a ? 4.4 : 3.9, lane + (w.give ?? 0)));
      const side = Math.max(-.75, Math.min(.75, (goal - w.inset) * 1.2));
      w.laneSpeed = (w.laneSpeed ?? 0) + (side - (w.laneSpeed ?? 0)) * Math.min(1, dt * 5);
      w.inset += w.laneSpeed * dt;
      v *= w.brake ?? 1;
      if (back) { w.ox -= w.ox * back; w.oz -= w.oz * back; }
      w.u += w.dir * v * dt; const end = w.dir > 0 ? w.u >= L : w.u <= 0; if (end && !w.turned) { const di = w.e === 0 ? w.dir : w.e === 2 ? -w.dir : 0, dj = w.e === 1 ? w.dir : w.e === 3 ? -w.dir : 0, to = this.block(w.b.i + di, w.b.j + dj); const graph = this.traffic.roads;
        const i = w.b.i + (w.e === 1 || di<0 ? 1 : 0), j = w.b.j + (w.e === 2 || dj<0 ? 1 : 0);
        if (to && graph.links(graph.index(i,j),graph.index(i+di,j+dj)) && this.rnd() < .5) w.turned = to; else { w.e = (w.e + w.dir + 4) % 4; w.u = w.dir > 0 ? 0 : this.side(w.b, w.e, w.inset)[4]; } }
      if (w.turned && (w.dir > 0 ? w.u >= L + w.inset - .5 : w.u <= -w.inset + .5)) { this.set(w); w.cross = { to: w.turned, x: p.x + hx * .5, z: p.z + hz * .5, d: -.5, go: false }; w.turned = null; w.act = null; w.ox = w.oz = 0; continue; }
      this.set(w);
      const mx = p.x - ox, mz = p.z - oz, pace = travelSpeed(mx, mz, dt, v);
      if (pace > .08) {
        const heading = mx * mx + mz * mz > (6 * dt) ** 2 ? w.want : Math.atan2(mx, mz);
        p.yaw = this.toward(p.yaw, heading, dt * 5);
      }
      this.walkPose(p, pace);
      if (w.mate) this.beside(w, dt);
      this.push(w);
    }
  }
  walkPose(p, speed, max = 2.5) {
    if (speed < .15) p.play("idle_1");
    else p.play(p.walk, gaitRate(speed / (p.scale ?? 1), p.kind.clips[p.walk].speed, 0, max), true);
  }
  /** The friend who walks along. */
  beside(w, dt, standing = false) { const m = w.mate, p = w.p, c = Math.cos(p.yaw), s = Math.sin(p.yaw), x = p.x + c * .72 - s * .12, z = p.z - s * .72 - c * .12, k = Math.min(1, dt * 6), ox = m.x, oz = m.z; if (Math.hypot(x - ox, z - oz) > 6) { m.x = x; m.z = z; } else { m.x += (x - ox) * k; m.z += (z - oz) * k; } m.y = p.y; const v = travelSpeed(m.x - ox, m.z - oz, dt, 0); m.yaw = this.toward(m.yaw, standing ? Math.atan2(p.x - m.x, p.z - m.z) : p.yaw, dt * 5); w.talk = (w.talk ?? this.rnd() * 6) - dt; if (w.talk <= 0) { w.talk = this.ran(3, 9); w.who = !w.who; if (this.rnd() < .5) this.voices?.say("CHAT", w.who ? p : m, p.x, p.z, .7); } if (w.who) m.gaze = p; else { m.gaze = null; if (!p.gaze) p.gaze = m; } if (p.gaze === m && w.who) p.gaze = null; if (standing) m.play("talk_2"); else this.walkPose(m, v, 1.7); }
  /** Over the road, straight on to the next block, when it is green for walkers. */
  crossing(w, dt, T) { const c = w.cross, p = w.p, hx = w.hx, hz = w.hz; if (!c.go) { const t = T % CYCLE, from = hz !== 0 ? CYCLE / 2 : 0; if (t > from && t < from + 2.6) c.go = true; else { p.play(w.idle ??= this.rnd() < .3 ? "phone" : "idle_1"); p.yaw = this.toward(p.yaw, Math.atan2(hx, hz), dt * 5); this.push(w); return; } } const v = Math.max(1.35, w.v * 1.15); c.d += v * dt; p.x = c.x + hx * c.d; p.z = c.z + hz * c.d; p.y = c.d > .1 && c.d < plan.road - .1 ? 0 : plan.kerb; p.yaw = this.toward(p.yaw, Math.atan2(hx, hz), dt * 8); this.walkPose(p, v); if (c.d >= plan.road + .15) { w.b = c.to; w.u = w.dir > 0 ? -w.inset + .15 : this.side(w.b, w.e, w.inset)[4] + w.inset - .15; w.cross = null; w.idle = null; w.next_ = this.ran(6, 25); } this.push(w); }
  /** After running off a crossing: take up the nearest pavement again. */
  home(w) { let best = 1e9; const p = w.p; for (const b of lay.blocks) for (let e = 0; e < 4; e++) { const [x, z, dx, dz, L] = this.side(b, e, w.lane), u = Math.max(0, Math.min(L, (p.x - x) * dx + (p.z - z) * dz)), d = Math.hypot(x + dx * u - p.x, z + dz * u - p.z); if (d < best) { best = d; w.b = b; w.e = e; w.u = u; } } w.inset = w.lane; const [x, z, dx, dz] = this.side(w.b, w.e, w.inset); w.ox = p.x - x - dx * w.u; w.oz = p.z - z - dz * w.u; this.set(w); }
  // Check the same cone and obstacles at windup and again at contact.
  targetInReach(me, reach, locked = null, contact = false) {
    const { x, y, z } = me.at, dx = Math.sin(me.face), dz = Math.cos(me.face);
    let victim = null;
    const count = this.list.length;
    const total = locked ? 1 : count + (this.officers?.length ?? 0);
    for (let i = 0; i < total; i++) {
      const w = locked ?? (i < count ? this.list[i] : this.officers[i - count]);
      if (w.officer && (!w.active || w.inCar)) continue;
      const p = w.p;
      if (p.off || p.hidden || p.aboard || w.down > 0 || Math.abs(p.y - y) > .85) continue;
      const rx = p.x - x, rz = p.z - z, distance = Math.hypot(rx, rz);
      // At arm's length include people alongside the shoulder. Keep
      // the narrower forward arc at the outer edge of kick range.
      const cone = contact ? .74 : distance < 1.2 ? -.12 : .34;
      if (distance > reach || rx * dx + rz * dz < distance * cone) continue;
      if (this.physics.ray(x, y + 1, z, rx / (distance || 1), 0, rz / (distance || 1), distance, me.body) < distance - .05) continue;
      victim = w; reach = distance;
    }
    return victim;
  }
  strike(me, power, reach = 1.4, locked = null) {
    const victim = this.targetInReach(me, reach, locked, true);
    if (!victim) return;
    const dx = Math.sin(me.face), dz = Math.cos(me.face);
    me.snd?.bump(.8);
    if (victim.officer) this.onOfficerHit(victim, power);
    else {
      const chance = this.rnd();
      this.injure(victim, power, dx, dz, victim.fight > 0 || chance < .12 ? "fight" : chance < .32 ? "surrender" : "flee");
      this.onAssault?.(victim);
    }
    return victim;
  }
  injure(w, power, dx, dz, reply = "flee", lethal = false, knockdown = false) {
    if (w.down > 0) {
      if (lethal && w.down !== Infinity) {
        w.hp = Math.max(0, (w.hp ?? 100) - power);
        if (!w.hp) w.down = Infinity;
      }
      return;
    }
    const p = w.p;
    w.hp = (w.hp ?? 100) - power;
    w.act = null; w.fight = w.scared = w.strikeTime = 0; w.cross = null;
    if (w.hp <= 0 || knockdown) {
      if (w.hp <= 0) w.hp = lethal ? 0 : 65;
      w.down = w.hp === 0 ? Infinity : knockdown ? this.ran(5, 8) : this.ran(12, 20);
      w.reaction = w.flinch = 0;
      p.gaze = null;
      p.yaw = Math.atan2(dx, dz);
      p.play("idle_1", .2); w.t = w.h = 0; w.vy = 1; w.vx = dx * 2.4; w.vz = dz * 2.4;
    } else {
      const shift = Math.max(0, this.physics.ray(p.x, p.y + .85, p.z, dx, 0, dz, .35, w.body) - .07);
      p.x += dx * shift; p.z += dz * shift; w.ox += dx * shift; w.oz += dz * shift;
      w.pain = Math.min(1, .3 + (100 - w.hp) / 75);
      w.flinch = .32;
      w.reaction = reply === "surrender" ? 2.5 : .48;
      w.reply = reply;
      w.reactionFrom = null;
      p.play(reply === "surrender" ? "react_shrug" : p.kind.clips.brawl_flinch ? "brawl_flinch" : "react_angry");
    }
    if (!w.fixed) this.home(w);
    this.voices?.say("HURT", p, p.x, p.z);
  }
  react(x, z, victim, caller) {
    for (const w of this.list) {
      const p = w.p, dx = p.x - x, dz = p.z - z, distance = Math.hypot(dx, dz);
      if (p.off || p.hidden || p.aboard || w.down > 0 || w.fight > 0 || (w !== caller && (w === victim || distance > 15))) continue;
      if (w === caller) {
        w.scared = 0; w.act = null; w.reaction = 2.3; w.reply = "phone"; w.reactionFrom = null; if (!(w.flinch > 0)) p.play("phone");
      } else this.flee(w, dx || .1, dz, this.ran(5, 11));
    }
  }
  incidentPose(w, dt) {
    const i = this.incidents?.active, p = w.p, time = this.incidents?.time;
    const partner = i && (w === i.a ? i.b : w === i.b ? i.a : null);
    const recovering = i?.outcome === "struck" && w === i.aggressor && time < i.recoverAt;
    const caller = w === i?.caller;
    const watching = i && !i.outcome && w.group && i.attention.includes(w);
    if (!caller && !watching && !recovering && !(partner && !i.outcome)) {
      if (w.incidentGaze) {
        if (p.gaze === w.incidentGaze) p.gaze = null;
        w.incidentGaze = null;
      }
      return false;
    }
    const other = partner?.p ?? i.a.p;
    p.gaze = w.incidentGaze = other;
    p.yaw = this.toward(p.yaw, Math.atan2(other.x - p.x, other.z - p.z), dt * 10);
    if (caller) p.play("phone");
    else if (i.phase === "approach" && w === i.aggressor) this.walkPose(p, .95);
    else if (recovering || (i.phase === "swing" && w === i.aggressor)) {
      p.play("brawl", 0);
      p.t = swingFrame(strikeEnd - ((recovering ? i.recoverAt : i.next) - time));
    } else if ((i.phase === "approach" || i.phase === "swing") && w === i.victim) p.play("talk_listen");
    else p.play(w === i.speaker ? "talk_arguing" : "talk_listen");
    return true;
  }

  approachIncident(a, b, dt) {
    const p = a.p, q = b.p, fist = p.kind.clips.brawl?.fist;
    if (!fist) return "blocked";
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    // A conversation can start beyond the shorter rigs' reach. Walk the gap
    // before starting the pose, then check the actual hand again at contact.
    const step = Math.min(.95 * dt, d - Math.max(.55, Math.min(.82, fist.z * (p.scale ?? 1) + .13)));
    if (step <= .001) return "ready";
    const x = dx / d, z = dz / d, nx = p.x + x * step, nz = p.z + z * step;
    const probe = step + .3, foot = this.physics.ray(nx, p.y + .3, nz, 0, -1, 0, .48, a.body);
    if (Math.abs(.3 - foot) > .13 || this.physics.ray(p.x, p.y + .85, p.z, x, 0, z, probe, a.body) < probe - .01) return "blocked";
    p.x = nx; p.z = nz; p.y += .3 - foot;
    a.ox += x * step; a.oz += z * step;
    return "walking";
  }

  incidentStrike(a, b) {
    if (!available(a) || !available(b)) return false;
    const p = a.p, q = b.p, fist = p.kind.clips.brawl?.fist;
    if (!fist) return false;
    const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw), scale = p.scale ?? 1;
    if (d < .01 || Math.hypot(p.x + (cos * fist.x + sin * fist.z) * scale - q.x, p.z + (cos * fist.z - sin * fist.x) * scale - q.z) > .34 ||
        this.physics.ray(p.x, p.y + fist.y * scale, p.z, dx / d, 0, dz, d, a.body) < d - .04) return false;
    this.injure(b, 16, dx / d, dz / d);
    b.reactionFrom = p;
    return true;
  }

  finishIncident(i) {
    for (const w of [i.a, i.b]) {
      if (w.p.gaze === w.incidentGaze) w.p.gaze = null;
      w.incidentGaze = null;
      if (!available(w) || (i.outcome === "struck" && w === i.aggressor)) continue;
      w.wait = w === i.a ? 1.8 : 1.25;
      w.p.play(i.outcome === "interrupted" ? "idle_watch" : "react_shrug");
    }
    i.a.group.t = 6;
    if (i.outcome === "struck") {
      for (const w of i.eyewitnesses) {
        if (w === i.caller || w.drive.caution >= .22 || !available(w)) continue;
        this.flee(w, w.p.x - i.x || .1, w.p.z - i.z, 2.8);
      }
    }
  }

  brawl(w, dt) {
    const p = w.p, me = this.player, at = me.at;
    const dx = at.x - p.x, dz = at.z - p.z, distance = Math.hypot(dx, dz) || .001;
    const fist = p.kind.clips.brawl?.fist;
    w.fight -= dt;
    if (!fist || w.fight <= 0 || me.car || me.swims || me.health <= 0 || distance > 22) {
      w.fight = w.strikeTime = 0;
      p.gaze = null;
      p.play("idle_1");
      if (!w.fixed) this.home(w);
      this.push(w);
      return;
    }
    const look = w.fightLook ??= {x: 0, y: 0, z: 0};
    look.x = at.x; look.y = at.y + 1.55; look.z = at.z;
    p.gaze = look;
    const x = dx / distance, z = dz / distance;
    if (me.script || me.pinned) {
      w.strikeTime = 0;
      w.guardTime = .33;
      p.play("brawl", 0);
      p.t = 0;
      return;
    }
    if (w.strikeTime > 0) {
      const before = w.strikeTime, time = w.strikeTime += dt;
      // Once the shoulders commit, the player can step out of the punch.
      p.t = swingFrame(time);
      if (before < strikeContact && time >= strikeContact) this.brawlContact(w, fist, x, z, distance);
      if (time >= strikeEnd) { w.strikeTime = 0; w.guardTime = this.ran(.3, .65); }
      return;
    }
    p.yaw = this.toward(p.yaw, Math.atan2(dx, dz), dt * 12);
    const scale = p.scale ?? 1, reach = fist.z * scale + .19;
    if (distance > reach) {
      const step = Math.min(distance - reach, (distance > 4 ? 3.6 : 1.6) * dt);
      const probe = step + .34, nx = p.x + x * step, nz = p.z + z * step;
      if (this.physics.ray(p.x, p.y + .85, p.z, x, 0, z, probe, me.body) >= probe) {
        const ground = this.physics.ray(nx, p.y + .35, nz, 0, -1, 0, .65, me.body);
        if (ground < .65) {
          p.x = nx; p.z = nz; p.y += .35 - ground;
          w.ox += x * step; w.oz += z * step;
          if (distance > 4) p.play("run", gaitRate(step / dt / scale, p.kind.clips.run.speed), true);
          else this.walkPose(p, step / dt);
          this.push(w);
          return;
        }
      }
    }
    p.play("brawl", 0);
    p.t = 0;
    w.guardTime -= dt;
    const facing = x * Math.sin(p.yaw) + z * Math.cos(p.yaw);
    if (w.guardTime <= 0 && distance <= reach && facing > .96 &&
        Math.abs(at.y - p.y) < .45 && this.physics.ray(p.x, p.y + fist.y * scale, p.z, x, 0, z, distance, me.body) >= distance) {
      w.strikeTime = dt;
    }
  }

  brawlContact(w, fist, x, z, distance) {
    const p = w.p, me = this.player, at = me.at;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), scale = p.scale ?? 1;
    const fx = p.x + (c * fist.x + s * fist.z) * scale, fy = p.y + fist.y * scale, fz = p.z + (c * fist.z - s * fist.x) * scale;
    if (me.script || me.pinned || fy < at.y + .64 || fy > at.y + 1.62 ||
        Math.hypot(fx - at.x, fz - at.z) > .30 ||
        this.physics.ray(p.x, fy, p.z, x, 0, z, distance, me.body) < distance) return;
    if (me.guarding && -(x * Math.sin(me.face) + z * Math.cos(me.face)) > .65) {
      me.snd?.bump(.26);
      return;
    }
    me.hurt(this.ran(7, 13), x, z, "Civilian punch", w);
  }
  hit(w, c, v) { const p = w.p; w.down = this.ran(7, 11); w.t = w.fight = w.strikeTime = w.reaction = w.flinch = 0; w.act = null; const k = Math.min(9, v * .7); w.vx = c.fwd.x * Math.sign(c.v) * k; w.vz = c.fwd.z * Math.sign(c.v) * k; w.vy = Math.min(4, v * .22); w.h = 0; p.gaze = null; p.yaw = Math.atan2(w.vx, w.vz); p.play("idle_1", .2); this.voices?.say("HURT", p, p.x, p.z); if (c === this.player.car) this.onInjury?.(w); else this.scare(p.x, p.z, 18); }
  lie(w, dt) { const p = w.p; w.down -= dt; w.t += dt; w.vy -= 9.81 * dt; w.h = Math.max(0, w.h + w.vy * dt); if (!w.h) { w.vx *= Math.exp(-dt * 5); w.vz *= Math.exp(-dt * 5); w.vy = 0; } const s = Math.hypot(w.vx, w.vz); if (s > .05 && this.physics.ray(p.x, .6, p.z, w.vx / s, 0, w.vz / s, .5, w.body) > .45) { w.ox += w.vx * dt; w.oz += w.vz * dt; p.x += w.vx * dt; p.z += w.vz * dt; } const fall = Math.min(1, w.t * 2.6), up = fall * fall * (3 - 2 * fall), rise = Math.max(0, 1 - Math.max(0, w.down - .1) / 1.3); p.rate = w.h > 0 ? .3 : w.down < 1.4 ? .8 : 0;
    p.tilt = -1.56 * up * (1 - rise * rise); p.y = plan.kerb + w.h + .13 * Math.sin(Math.min(1, up) * 1.57) * (1 - rise); if (w.down <= 0) { w.pain = .9; p.rate = 1; p.tilt = 0; p.y = plan.kerb; w.wait = 1.5; w.turned = null; if (!w.fixed) { w.cross = null; this.home(w); }  } }
}
