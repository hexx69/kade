import { tintCloth } from "./outfit-shading.ts";
import { illustrated, illustratedSkin } from "./illustrated.ts";
import type { Tint } from "./looks.ts";
import type { Ponytail } from "./ponytail.ts";
import { DoubleSide, Float32BufferAttribute, MeshPhysicalNodeMaterial, Vector3 } from "three/webgpu";
import type { MeshStandardMaterial, Node, Object3D, SkinnedMesh } from "three/webgpu";
import { Fn, If, attribute, float, materialColor, mix, normalLocal, normalView, positionLocal, positionViewDirection,
  texture, uniform, uv, vec3 } from "three/tsl";

class Spring {
  value = 0;
  velocity = 0;

  reset() { this.value = this.velocity = 0; }

  step(target: number, dt: number, frequency: number) {
    // Exact critically damped solution for a constant target over this frame.
    const error = this.value - target;
    const rate = this.velocity + frequency * error;
    const decay = Math.exp(-frequency * dt);
    this.value = target + (error + rate * dt) * decay;
    this.velocity = (this.velocity - frequency * rate * dt) * decay;
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
type Limb = { hip: Object3D; knee: Object3D; ankle: Object3D };

class Capsule {
  readonly a = uniform(new Vector3());
  readonly b = uniform(new Vector3());
  readonly end = new Vector3();

  span(from: Object3D, to: Object3D, root: Vector3, sine: number, cosine: number) {
    this.local(from.getWorldPosition(this.a.value), root, sine, cosine);
    this.local(to.getWorldPosition(this.b.value), root, sine, cosine);
  }

  sample(limb: Limb, root: Vector3, sine: number, cosine: number) {
    this.span(limb.hip, limb.knee, root, sine, cosine);
    this.local(limb.ankle.getWorldPosition(this.end), root, sine, cosine);
  }

  private local(p: Vector3, root: Vector3, sine: number, cosine: number) {
    p.sub(root);
    return p.set(p.x * cosine - p.z * sine, p.y, p.x * sine + p.z * cosine);
  }

  bend() {
    const a = this.a.value, b = this.b.value, c = this.end;
    const x = b.x - a.x, y = b.y - a.y, z = b.z - a.z;
    const i = c.x - b.x, j = c.y - b.y, k = c.z - b.z;
    const cosine = (x * i + y * j + z * k) / Math.max(1e-6, Math.hypot(x, y, z) * Math.hypot(i, j, k));
    return clamp((1 - cosine) * 1.28, 0, 1);
  }

  clearance(p: Node<"vec3">, radius: number) {
    const offset = p.sub(this.a);
    const axis = this.b.sub(this.a);
    return offset.sub(axis.mul(offset.dot(axis).div(axis.dot(axis).max(.0001)).clamp(0, 1)))
      .length().smoothstep(radius, radius + .032);
  }
}

export class HeroSurface {
  private active = uniform(1);
  private outfit = uniform(new Vector3(1, 1, 1));

  setOutfit(tint: Tint) {
    this.outfit.value.set(...tint);
  }
  private hair = uniform(new Vector3());
  private cloth = uniform(new Vector3());
  private leftBend = uniform(new Vector3());
  private rightBend = uniform(new Vector3());
  tail?: Ponytail;
  private swing = new Spring();
  private lift = new Spring();
  private hairX = new Spring();
  private hairY = new Spring();
  private hairZ = new Spring();
  private hem = new Spring();
  private flap = new Spring();
  private cuff = new Spring();
  private lastHead = new Vector3();
  private head = new Vector3();
  private lastVX = 0;
  private lastVZ = 0;
  private valid = false;
  private seated = false;
  private readonly torso = new Capsule();
  private readonly leftArm = new Capsule();
  private readonly rightArm = new Capsule();
  private readonly leftLeg = new Capsule();
  private readonly rightLeg = new Capsule();

  lod(mid: boolean) {
    this.active.value = mid ? 0 : 1;
    if (mid) this.valid = false;
  }

  update(dt: number, time: number, root: Vector3, head: Object3D, vx: number, vz: number, sine: number,
    cosine: number, reset: boolean, seated: boolean, hips: Object3D, spine: Object3D,
    arms: readonly Limb[], legs: readonly Limb[]) {
    if (this.active.value === 0) return;
    head.getWorldPosition(this.head).sub(root);
    if (!this.valid || reset) {
      this.lastHead.copy(this.head);
      this.lastVX = vx;
      this.lastVZ = vz;
      this.swing.reset();
      this.lift.reset();
      this.hairX.reset();
      this.hairY.reset();
      this.hairZ.reset();
      this.hem.reset();
      this.flap.reset();
      this.cuff.reset();
    }
    const carTransition = this.seated !== seated;
    const ax = carTransition || seated ? 0 : clamp((vx - this.lastVX) / dt, -16, 16);
    const az = carTransition || seated ? 0 : clamp((vz - this.lastVZ) / dt, -16, 16);
    const dx = (this.head.x - this.lastHead.x) / dt;
    const dy = (this.head.y - this.lastHead.y) / dt;
    const dz = (this.head.z - this.lastHead.z) / dt;
    const wind = Math.sin(time * 1.8) * .002 + Math.sin(time * 4.7 + .9) * .0011;
    const travel = clamp((vx * sine + vz * cosine) * .0034, -.009, .020);
    const drift = dx*cosine - dz*sine, lateral = ax*cosine - az*sine;
    this.swing.step(clamp(12*wind - drift*.65 - lateral*.019,-.48,.48),dt,12);
    this.lift.step(clamp(travel*21 - dy*.22 - dz*.06,-.04,.65),dt,14);
    this.tail?.move(this.swing.value,this.lift.value);
    this.hairX.step(clamp(wind - (dx * cosine - dz * sine) * .017 - (ax * cosine - az * sine) * .0009, -.012, .012), dt, 26);
    this.hairY.step(clamp(-dy * .009, -.0025, .0085), dt, 25);
    this.hairZ.step(clamp(wind - (dx * sine + dz * cosine) * .014 - (ax * sine + az * cosine) * .00075, -.011, .011), dt, 26);
    this.hem.step(seated ? 0 : clamp(wind + travel * .52 + Math.abs(dy) * .008, -.003, .023), dt, 15);
    this.flap.step(seated ? 0 : clamp(wind - travel * .28 + Math.abs(ax * cosine - az * sine) * .0008, -.002, .017), dt, 17);
    this.cuff.step(seated ? 0 : clamp(wind + Math.abs(dy) * .005 + Math.abs(az) * .0004, -.0015, .009), dt, 24);
    this.hair.value.set(this.hairX.value, this.hairY.value, this.hairZ.value);
    this.cloth.value.set(this.hem.value, this.flap.value, this.cuff.value);
    this.lastHead.copy(this.head);
    this.lastVX = vx;
    this.lastVZ = vz;
    this.valid = true;
    this.seated = seated;

    this.torso.span(hips, spine, root, sine, cosine);
    this.leftArm.sample(arms[0], root, sine, cosine);
    this.rightArm.sample(arms[1], root, sine, cosine);
    this.leftLeg.sample(legs[0], root, sine, cosine);
    this.rightLeg.sample(legs[1], root, sine, cosine);
    this.leftBend.value.set(this.leftArm.bend(), this.leftLeg.bend(), 0);
    this.rightBend.value.set(this.rightArm.bend(), this.rightLeg.bend(), 0);
  }

  prepare(mesh: SkinnedMesh, kind: string) {
    if (kind === "hair") {
      const pos=mesh.geometry.getAttribute("position"), weights=new Float32Array(pos.count);
      for(let i=0;i<pos.count;i++) {
        const edge=Math.max(Math.abs(pos.getX(i)), -pos.getZ(i));
        weights[i]=clamp((1.715-pos.getY(i))*6,0,1)*clamp((edge-.055)*23,0,1);
      }
      mesh.geometry.setAttribute("strand",new Float32BufferAttribute(weights,1));
      return;
    }
    if (kind !== "cloth" || mesh.geometry.hasAttribute("_hero_flex")) return;
    const count = mesh.geometry.getAttribute("position").count;
    const position=mesh.geometry.getAttribute("position"), flex=new Float32Array(count*4);
    for(let i=0;i<count;i++) {
      const y=position.getY(i), x=Math.abs(position.getX(i));
      flex[i*4]=clamp(1-Math.abs(y-.72)/.19,0,1)*1.9;
      flex[i*4+1]=clamp(1-Math.abs(y-1.09)/.14,0,1)*.55;
      flex[i*4+2]=clamp(1-Math.abs(x-.33)/.09,0,1)*clamp((y-1)/.2,0,1);
    }
    mesh.geometry.setAttribute("_hero_flex",new Float32BufferAttribute(flex,4));
  }

  material(source: MeshStandardMaterial, kind: string) {
    const m = new MeshPhysicalNodeMaterial({
      color: source.color, map: source.map, normalMap: source.normalMap,
      normalScale: source.normalScale, metalness: 0,
    });
    const packed = source.normalMap?.name.endsWith("_normal_roughness");
    if (packed) m.roughnessNode = texture(source.normalMap!).a;
    if (kind === "skin") {
      m.colorNode = illustratedSkin(materialColor.rgb, uv());
      m.roughness = .61;
      m.specularIntensity = .44;
      m.clearcoat = .11;
      m.clearcoatRoughness = .36;
      const facing = normalView.dot(positionViewDirection).clamp(0, 1);
      const scatter = float(1).sub(facing).pow(2.8);
      m.emissiveNode = vec3(.024, .0068, .0034).mul(scatter).add(vec3(.0026, .00085, .00057));
      m.specularIntensityNode = mix(float(.44), float(.28), illustrated);
      m.clearcoatNode = mix(float(.11), float(.04), illustrated);
    } else if (kind === "hair") {
      m.colorNode = materialColor.rgb.mul(mix(vec3(1), vec3(.88, .91, .98), illustrated));
      if (source.map) m.opacityNode = texture(source.map).a;
      m.roughness = .81;
      m.specularIntensity = .29;
      m.alphaTest = source.alphaTest || .38;
      m.side = DoubleSide;
      const tip = attribute("strand","float").mul(2.3);
      const outward = normalLocal.normalize();
      const shift = this.hair.sub(outward.mul(this.hair.dot(outward).min(0)));
      m.positionNode = positionLocal.add(shift.mul(tip).mul(this.active));
    } else if (kind === "eye") {
      m.clearcoatNode = mix(float(.43), float(.30), illustrated);
      m.roughness = .46;
      m.specularIntensity = .38;
      m.clearcoat = .43;
      m.clearcoatRoughness = .16;
    } else {
      // Deep indigo cloth with a cooler grazing sheen under the studio lights.
      m.color.setRGB(source.color.r * .72, source.color.g * .69, source.color.b * .86);
      m.colorNode = tintCloth(materialColor.rgb, this.outfit);
      m.roughness = .79;
      m.sheen = .19;
      m.sheenColor.setRGB(.19, .20, .21);
      m.sheenRoughness = .84;
      m.positionNode = Fn(() => {
        const flex = attribute<"vec4">("_hero_flex", "vec4");
        const position = positionLocal.toVar();
        If(this.active.greaterThan(0).and(flex.abs().dot(flex.abs()).greaterThan(0)), () => {
          const outward = normalLocal.normalize();
          const candidate = position.add(outward.mul(.017));
          const thigh = this.leftLeg.clearance(candidate, .088).min(this.rightLeg.clearance(candidate, .088));
          const arm = this.leftArm.clearance(candidate, .066).min(this.rightArm.clearance(candidate, .066));
          const bend = flex.w.lessThan(0).select(this.leftBend, this.rightBend);
          const crease = flex.w.abs();
          const knees = crease.smoothstep(1, 1.9);
          const elbows = crease.min(1).mul(float(1).sub(knees));
          const folds = uv().y.mul(234).add(uv().x.mul(71)).sin().mul(.5).add(.5);
          const wrinkles = bend.x.mul(elbows).mul(.005).add(bend.y.mul(knees).mul(.004)).mul(folds);
          const lift = flex.x.mul(thigh).mul(arm).mul(this.cloth.x.max(0))
            .add(flex.y.mul(arm).mul(this.cloth.y.max(0)))
            .add(flex.z.mul(this.torso.clearance(candidate, .149)).mul(this.cloth.z.max(0)));
          position.addAssign(outward.mul(lift.add(wrinkles)));
        });
        return position;
      })();
    }
    return m;
  }
}
