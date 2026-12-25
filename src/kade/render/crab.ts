import * as T from "three/webgpu";
import { attribute, color, mix, positionGeometry, smoothstep, texture } from "three/tsl";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import cfg from "../data/crab.json" with { type: "json" };
import { FOOT_X, FOOT_Z, type Crab } from "../crab/state.ts";
import { skinned, unlit } from "./materials.ts";
import { noise } from "./noise.ts";


const UP = new T.Vector3(0, 1, 0);
const ease = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export async function createCrabModel(c: Crab, buffer: ArrayBuffer, roof: T.Group) {
  const model = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "")).scene;
  const root = new T.Group(), body = new T.Group();
  root.add(body); body.add(model, roof);
  const pigment = attribute("color", "vec3");
  const stone = skinned(pigment, mix(.72, 1.0, smoothstep(-.48, .58, noise(positionGeometry.xy.mul(13)))), .94);
  stone.emissiveNode = color(0x282623);
  const levels: T.Mesh[] = [];
  model.traverse(o => {
    if (!(o as T.Mesh).isMesh) return;
    const m = o as T.Mesh;
    m.material = stone; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; levels.push(m);
  });
  const near = levels.find(m => m.name.startsWith("Close"))!, middle = levels.find(m => m.name.startsWith("Middle"))!, far = levels.find(m => m.name.startsWith("Far"))!;
  const bone = (name: string) => model.getObjectByName(name)!;
  const legs = Array.from({ length: 8 }, (_, i) => ({
    hip: bone("Upper" + i), shin: bone("Shin" + i), joint: bone("Joint" + i), toe: bone("Toe" + i),
    rest: bone("Upper" + i).position.clone(),
  }));
  const claws = [-1, 1].map(side => ({
    side, arm: bone("Arm" + side), palm: bone("Palm" + side), finger: bone("Finger" + side), eye: bone("Eye" + side),
    rest: bone("Arm" + side).position.clone(), eyeRest: bone("Eye" + side).position.clone(),
  }));

  const card = document.createElement("canvas");
  card.width = 1024; card.height = 256;
  const pen = card.getContext("2d")!;
  pen.fillStyle = "#222720"; pen.font = "900 184px Georgia";
  pen.textAlign = "center"; pen.textBaseline = "middle";
  pen.setTransform(1, -.06, -.12, 1, 0, 29);
  pen.fillText("ROOFCRAB", 526, 128, 980);
  const titleAlpha = texture(new T.CanvasTexture(card)).a;
  const titleInk = unlit(color(0x232920), { alphaTest: .48, side: T.DoubleSide, depthWrite: false });
  titleInk.opacityNode = titleAlpha;
  const title = new T.Mesh(new T.PlaneGeometry(6.3, 1.58), titleInk);
  title.renderOrder = 1; root.add(title);

  const tile = new T.InstancedMesh(new T.CylinderGeometry(.15, .18, .055, 5, 1).scale(1, 1, 1.34), skinned(color(0x994e39), color(0xcac0ae).r, .55), 36);
  const smoke = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), unlit(color(0x827971)), 9);
  tile.frustumCulled = smoke.frustumCulled = false;
  tile.castShadow = tile.receiveShadow = true;
  root.add(tile, smoke);
  const stamp = new T.Object3D(), point = new T.Vector3(), hip = new T.Vector3(), knee = new T.Vector3();
  const foot = new T.Vector3(), palm = new T.Vector3(), finger = new T.Vector3(), delta = new T.Vector3();
  const mound = new T.Vector3();
  const aim = (joint: T.Object3D, a: T.Vector3, b: T.Vector3, length: number) => {
    joint.position.copy(a); delta.subVectors(b, a);
    const reach = delta.length();
    joint.quaternion.setFromUnitVectors(UP, delta.normalize()); joint.scale.set(1, Math.max(.12, reach / length), 1);
  };
  function inst(mesh: T.InstancedMesh, i: number) {
    stamp.updateMatrix(); mesh.setMatrixAt(i, stamp.matrix);
  }

  return {
    root,
    update(k: number, clock: number, camera: T.Vector3, player: { x: number; y: number; z: number }, warming = false) {
      const t = lerp(c.previous, c.time, k), mode = c.move;
      const yaw = lerp(c.prevYaw, c.yaw, k);
      root.position.set(lerp(c.prev.x,c.pos.x,k), lerp(c.prev.y,c.pos.y,k), lerp(c.prev.z,c.pos.z,k));
      root.rotation.y = yaw;
      const shellOnly = mode === "heap" || mode === "roof" && t > .43 || mode === "dead" && t > .95;
      model.visible = !shellOnly || warming;
      const rise = mode === "entrance" ? ease((t - .42) / 1.38) : mode === "heap" ? 0 :
        mode === "roof" ? 1 - ease(t / .43) : mode === "jump" ? c.rolled ? 1 : ease(t / .22) :
          mode === "dead" ? 1 - ease(t / .95) : 1;
      const flipped = mode === "tipped" ? ease(t / .38) : mode === "finish" ? 1 :
        (mode === "jump" || mode === "dead") && c.rolled ? 1 - ease(t / .44) : 0;
      const hop = mode === "jump" ? Math.sin(Math.PI * ease(t / .58)) * .68 : 0;
      let left = 0, right = 0, fore = 0, aft = 0;
      for (let i = 0; i < 8; i++) {
        const y = c.feet[i].at.y - c.pos.y;
        if (i < 4) left += y; else right += y;
        if (i % 4 < 2) fore += y; else aft += y;
      }
      const motion = rise * (1 - flipped);
      body.position.y = .12 + rise * .83 + hop - flipped * .29 + Math.sin(clock * 8) * .025 * motion;
      const wind = mode === "snap" ? cfg.snap : mode === "sweep" ? cfg.sweep : cfg.tiles;
      const loading = mode === "snap" || mode === "sweep" || mode === "tiles";
      const coil = loading ? ease(Math.min(t, wind) / wind) * (1 - ease((t - wind) / .16)) : 0;
      const strike = loading ? ease((t - wind + .046) / .115) * (1 - ease((t - wind - .13) / .27)) : 0;
      body.rotation.set((aft - fore) * .095 * motion + coil * .18 - strike * .11,
        (mode === "sweep" ? coil * -.26 + strike * .39 : 0), flipped * Math.PI + (right - left) * .07 * motion, "YXZ");
      roof.position.y = .01 - (1 - rise) * .22;
      root.updateMatrixWorld(true);
      title.visible = warming || mode === "entrance" && t > .44;
      if (title.visible) {
        point.copy(root.position).sub(camera).setY(0).normalize().multiplyScalar(1.55).add(root.position);
        point.y += 3.35 + ease(t / 2) * .28;
        root.worldToLocal(point);
        title.position.copy(point);
        title.lookAt(camera);
        title.scale.setScalar(.90 + .1 * ease((t - .44) / .6));
      }

      const range = camera.distanceTo(root.position);
      near.visible = range < 11; middle.visible = range >= 11 && range < 22; far.visible = range >= 22;
      if (model.visible) {
        for (let i = 0; i < legs.length; i++) {
          const leg = legs[i], side = i < 4 ? -1 : 1, f = c.feet[i].at, z = FOOT_Z[i % 4];
          point.set(f.x, f.y, f.z); body.worldToLocal(point);
          foot.set(side * lerp(.62, FOOT_X[i % 4], rise), -.42, z * rise).lerp(point, motion);
          if (flipped > .03) {
            mound.set(side * (.82 + Math.sin(clock * 10 + i * 1.7) * .17), -.72 + Math.sin(clock * 11 + i) * .28, z * .8);
            foot.lerp(mound, flipped);
          }
          hip.copy(leg.rest);
          knee.lerpVectors(hip, foot, .49);
          knee.x += side * (.18 + rise * .06);
          knee.y += .31 * rise;
          aim(leg.hip, hip, knee, .42); aim(leg.shin, knee, foot, .55);
          leg.joint.position.copy(knee); aim(leg.toe, foot, knee, .50);
        }
        point.set(player.x, player.y + 1.4, player.z); body.worldToLocal(point);
        for (const limb of claws) {
          const { side } = limb, big = side < 0, snapping = mode === "snap" && !big, sweeping = mode === "sweep" && big;
          const attack = snapping || sweeping;
          hip.copy(limb.rest);
          palm.set(side * (.61 + rise * (big ? .46 : .31)), -.29 + Math.sin(clock * 4 + side) * motion * .035, .86);
          if (attack) {
            palm.x += side * coil * .53 - side * strike * (sweeping ? .95 : .19);
            palm.y += coil * .46 + strike * .14;
            palm.z += strike * (sweeping ? .56 : .65) - coil * .28;
          }
          palm.multiplyScalar(.45 + .55 * rise);
          finger.set(palm.x - side * .045, palm.y - .08, palm.z + (big ? .45 : .34) * rise);
          aim(limb.arm, hip, palm, .46);
          aim(limb.palm, palm, finger, .34);
          palm.lerp(finger, big ? .57 : .54);
          finger.x += side * (coil * .35 + (attack ? .03 : .14));
          aim(limb.finger, palm, finger, .19);
          limb.eye.position.copy(limb.eyeRest);
          delta.copy(point).sub(limb.eyeRest).normalize().multiplyScalar(.29).add(UP);
          limb.eye.quaternion.setFromUnitVectors(UP, delta.normalize());
        }
      }

      let count = 0;
      for (let i = 0; i < c.debris.length; i++) {
        const d = c.debris[i];
        if (i < 8 && i >= c.damageTiles) {
          const j = i % 4, side = i < 4 ? -1 : 1;
          stamp.position.set(-.93 + j * .62, .33, side * .795);
          body.localToWorld(stamp.position); root.worldToLocal(stamp.position);
          stamp.rotation.set(side * -.49, .12 * (j - 2), 0);
          stamp.scale.setScalar(1); inst(tile, count++);
        } else if (d.state) {
          const pieces = d.state === 3 ? 4 : 1;
          for (let j = 0; j < pieces; j++) {
            const phase = j * 2.39996, spread = d.state === 3 ? .08 + Math.min(.34, d.age) : 0;
            stamp.position.set(d.at.x + Math.sin(phase) * spread, d.at.y + (d.state === 3 ? .035 : 0), d.at.z + Math.cos(phase) * spread);
            root.worldToLocal(stamp.position);
            stamp.rotation.set(d.state === 1 ? d.age * 8 : .03, d.fan + j, d.state === 1 ? d.age * 4 : 0);
            stamp.scale.setScalar(d.state === 3 ? .37 : 1); inst(tile, count++);
          }
        }
      }
      tile.count = count; tile.instanceMatrix.needsUpdate = true;
      smoke.visible = mode !== "dead";
      if (smoke.visible) for (let i = 0; i < smoke.count; i++) {
        const u = (clock * .58 + i / smoke.count) % 1;
        stamp.position.set(.48 + u * .57, .90 + u * .61, -.13 + Math.sin(clock * 2 + i) * u * .08);
        body.localToWorld(stamp.position); root.worldToLocal(stamp.position);
        stamp.rotation.set(0, i, u);
        const w = Math.sin(Math.PI * u) * .092;
        stamp.scale.set(w * 1.35, w * .68, w); inst(smoke, i);
      }
      smoke.instanceMatrix.needsUpdate = true;
    },
  };
}
