import * as T from "three/webgpu";
import { attribute, color, float, instanceColor, texture } from "three/tsl";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import cfg from "../data/crab.json" with { type: "json" };
import { FOOT_X, FOOT_Z, type Crab } from "../crab/state.ts";
import { skinned, unlit } from "./materials.ts";


const smokeInk = new T.Color(0x827971), dustInk = new T.Color(0xb2a392);
const bubbleInk = new T.Color(0xbcd2ce), crackInk = new T.Color(0x302721);
const UP = new T.Vector3(0, 1, 0);
const ease = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export async function createCrabModel(c: Crab, buffer: ArrayBuffer, roof: T.Group) {
  const model = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "")).scene;
  const root = new T.Group(), body = new T.Group();
  root.add(body); body.add(model, roof);
  const pigment = attribute("color", "vec3");
  const stone = skinned(pigment, float(1), .48);
  stone.emissiveNode = color(0x626262);
  const silhouetteInk = unlit(color(0x090907));
  const levels: T.Mesh[] = [];
  model.traverse(o => {
    if (!(o as T.Mesh).isMesh) return;
    const m = o as T.Mesh;
    m.material = stone; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; levels.push(m);
  });
  const near = levels.find(m => m.name.startsWith("Close"))!, middle = levels.find(m => m.name.startsWith("Middle"))!, far = levels.find(m => m.name.startsWith("Far"))!;
  const bone = (name: string) => model.getObjectByName(name)!;
  const legs = Array.from({ length: 8 }, (_, i) => ({
    hip: bone("Upper" + i), shin: bone("Shin" + i), joint: bone("Joint" + i), toe: bone("Toe" + i), knuckle: bone("ToeJoint" + i),
    rest: bone("Upper" + i).position.clone(),
  }));
  const claws = [-1, 1].map(side => ({
    side, arm: bone("Arm" + side), palm: bone("Palm" + side), finger: bone("Finger" + side), eye: bone("Eye" + side), mouth: bone("Mouth" + side),
    rest: bone("Arm" + side).position.clone(), mouthRest: bone("Mouth" + side).position.clone(), eyeRest: bone("Eye" + side).position.clone(),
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
  const smoke = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), unlit(instanceColor), 72);
  smoke.setColorAt(0, smokeInk);
  tile.frustumCulled = smoke.frustumCulled = false;
  tile.castShadow = tile.receiveShadow = true;
  root.add(tile, smoke);
  const stamp = new T.Object3D(), point = new T.Vector3(), hip = new T.Vector3(), knee = new T.Vector3();
  const foot = new T.Vector3(), palm = new T.Vector3(), finger = new T.Vector3(), delta = new T.Vector3();
  const mound = new T.Vector3(), ankle = new T.Vector3(), target = new T.Vector3();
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
    update(k: number, clock: number, camera: T.PerspectiveCamera, player: { x: number; y: number; z: number }, warming = false, silhouette = false) {
      const t = lerp(c.previous, c.time, k), mode = c.move;
      const yaw = lerp(c.prevYaw, c.yaw, k);
      root.position.set(lerp(c.prev.x,c.pos.x,k), lerp(c.prev.y,c.pos.y,k), lerp(c.prev.z,c.pos.z,k));
      root.rotation.y = yaw;
      const shellOnly = mode === "heap" || mode === "roof" && t > .43 || mode === "dead" && t > .95;
      model.visible = !shellOnly || warming;
      roof.visible = !silhouette;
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
      body.position.y -= (mode === "sweep" ? .23 : mode === "snap" ? .09 : 0) * coil;
      body.position.y -= mode === "jump" ? Math.sin(Math.PI * ease((t - .54) / .20)) * .13 : 0;
      body.rotation.set((aft - fore) * .095 * motion + coil * .18 - strike * .11,
        (mode === "sweep" ? coil * -.26 + strike * .39 : 0), flipped * Math.PI + (right - left) * .07 * motion, "YXZ");
      roof.position.y = .01 - (1 - rise) * .22 + (mode === "tiles" ? .09 * coil : 0) + strike * Math.sin(t * 67) * .028;
      roof.rotation.z = strike * Math.sin(t * 57) * .028;
      root.updateMatrixWorld(true);
      title.visible = warming || mode === "entrance" && t > .44;
      if (title.visible) {
        point.copy(root.position).sub(camera.position).setY(0).normalize().multiplyScalar(2.7).add(root.position);
        point.y += 4.45 + ease(t / 2) * .20;
        camera.updateMatrixWorld();
        target.copy(point).project(camera);
        const depth = point.applyMatrix4(camera.matrixWorldInverse).z;
        const halfHeight = Math.max(.01, -depth * Math.tan(T.MathUtils.degToRad(camera.fov * .5)));
        const width = Math.min(8.2, halfHeight * camera.aspect * 1.64);
        const halfNdc = width / (2 * halfHeight * camera.aspect);
        target.x = T.MathUtils.clamp(target.x, -.96 + halfNdc, .96 - halfNdc);
        target.y = T.MathUtils.clamp(target.y, .35, .94 - width / (halfHeight * 8));
        root.worldToLocal(target.unproject(camera));
        title.position.copy(target);
        camera.getWorldDirection(point);
        title.getWorldPosition(target).sub(point);
        title.lookAt(target);
        title.scale.setScalar(width / 6.3);
      }

      const range = camera.position.distanceTo(root.position);
      near.visible = range < 11; middle.visible = range >= 11 && range < 22; far.visible = range >= 22;
      (near.visible ? near : middle.visible ? middle : far).material = silhouette ? silhouetteInk : stone;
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
          knee.x += side * (.18 + rise * .12);
          knee.y += .40 * rise;
          ankle.lerpVectors(knee, foot, .68);
          ankle.x -= side * .06;
          aim(leg.hip, hip, knee, .42); aim(leg.shin, knee, ankle, .52);
          aim(leg.joint, knee, ankle, .40); leg.knuckle.position.copy(ankle);
          aim(leg.toe, ankle, foot, .28);
        }
        point.set(player.x, player.y + 1.4, player.z); body.worldToLocal(point);
        for (const limb of claws) {
          const { side } = limb, big = side < 0, snapping = mode === "snap" && !big, sweeping = mode === "sweep" && big;
          const attack = snapping || sweeping;
          hip.copy(limb.rest);
          palm.set(side * (.61 + rise * (big ? .46 : .31)), -.29 + Math.sin(clock * 4 + side) * motion * .035, .86);
          const load = attack ? coil : 0, close = attack ? strike : 0;
          if (attack) {
            palm.x += side * load * (sweeping ? .60 : .72) - side * close * (sweeping ? .95 : .32);
            palm.y += load * (sweeping ? .95 : 1.24) - close * .23;
            palm.z += close * (sweeping ? .56 : .65) - load * .28;
          }
          palm.multiplyScalar(.45 + .55 * rise);
          finger.set(palm.x - side * .08, palm.y + load * .56 - close * .20 - .11, palm.z + .43);
          aim(limb.arm, hip, palm, .46);
          aim(limb.palm, palm, finger, .43);
          target.set(side * (big ? .135 : .082), .294 * limb.palm.scale.y, 0)
            .applyQuaternion(limb.palm.quaternion).add(palm);
          limb.finger.position.copy(target);
          delta.set(side * (.37 + (snapping ? .84 : .5) * load - .54 * close), 1, 0).normalize();
          limb.finger.quaternion.setFromUnitVectors(UP, delta).premultiply(limb.palm.quaternion);
          limb.mouth.position.copy(limb.mouthRest);
          limb.mouth.rotation.set(Math.sin(clock * 15 + side) * .20, 0, side * (.10 + Math.sin(clock * 9) * .21));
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
          stamp.position.y += strike * .032 * Math.sin(t * 74 + i);
          stamp.rotation.set(side * -.49 + strike * .12 * Math.sin(t * 56 + i), .12 * (j - 2), 0);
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
      tile.visible = smoke.visible = !silhouette;
      tile.count = count; tile.instanceMatrix.needsUpdate = true;
      count = 0;
      if (mode !== "dead") for (let i = 0; i < 9; i++) {
        const u = (clock * .58 + i / 9) % 1;
        stamp.position.set(.48 + u * .57, .90 + u * .61, -.13 + Math.sin(clock * 2 + i) * u * .08);
        body.localToWorld(stamp.position); root.worldToLocal(stamp.position);
        stamp.rotation.set(0, i, u);
        const w = Math.sin(Math.PI * u) * .092;
        stamp.scale.set(w * 1.35, w * .68, w); inst(smoke, count);
        smoke.setColorAt(count++, smokeInk);
      }
      if (model.visible && (mode !== "entrance" || t > .68)) for (let i = 0; i < 5; i++) {
        const u = (clock * 1.6 + i * .2) % 1;
        stamp.position.set(Math.sin(i * 2.4) * u * .14, -.27 + u * .26, .88 + u * .27);
        body.localToWorld(stamp.position); root.worldToLocal(stamp.position);
        stamp.scale.setScalar(.037 * Math.sin(Math.PI * u));
        inst(smoke, count); smoke.setColorAt(count++, bubbleInk);
      }
      for (const mark of c.marks) {
        if (mark.age >= (mark.crack ? 12 : .42)) continue;
        for (let i = 0; i < 4; i++) {
          const angle = mark.yaw + (i - 1.5) * 1.51;
          const spread = mark.crack ? .115 : mark.age * (.4 + i * .11);
          stamp.position.set(mark.at.x + Math.sin(angle) * spread,
            mark.at.y + (mark.crack ? .013 : mark.age * .41 + .045), mark.at.z + Math.cos(angle) * spread);
          root.worldToLocal(stamp.position);
          stamp.rotation.set(0, angle - yaw + i * .25, 0);
          if (mark.crack) stamp.scale.set(.017, .009, .16 + i * .028);
          else {
            const w = Math.sin(Math.PI * mark.age / .42) * (.055 + i * .015);
            stamp.scale.set(w * 1.8, w * .78, w);
          }
          inst(smoke, count); smoke.setColorAt(count++, mark.crack ? crackInk : dustInk);
        }
      }
      smoke.count = count;
      smoke.instanceMatrix.needsUpdate = true;
      smoke.instanceColor!.needsUpdate = true;
    },
  };
}
