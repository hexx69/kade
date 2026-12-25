import * as T from "three/webgpu";
import { color, attribute } from "three/tsl";
import { skinned, unlit } from "./materials.ts";
import cfg from "../data/fight.json" with { type: "json" };
import type { Fight } from "../fight/state.ts";
import type { V } from "../physics.ts";

export function fightScenery(f: Fight) {
  const root = new T.Group();
  const [x, y, z] = cfg.bell;
  const bronze = skinned(color(0x997451), color(0xdadada).r, .45);
  const dark = skinned(color(0x584538), color(0xcfcfcf).r, .3);
  const bell = new T.Mesh(new T.LatheGeometry([
    new T.Vector2(.04, .30), new T.Vector2(.13, .27), new T.Vector2(.16, .08),
    new T.Vector2(.23, .015), new T.Vector2(.235, -.02), new T.Vector2(.183, -.02),
    new T.Vector2(.14, .075), new T.Vector2(.11, .23),
  ], 24), bronze);
  const post = new T.Mesh(new T.BoxGeometry(.13, 1.41, .13), dark);
  const arm = new T.Mesh(new T.BoxGeometry(.56, .12, .12), dark);
  const clapper = new T.Mesh(new T.SphereGeometry(.043, 8, 6), dark);
  post.position.set(x + .4, y + .705, z); arm.position.set(x + .17, y + 1.34, z);
  bell.position.set(x, y + .94, z); clapper.position.set(x, y + .907, z);
  for (const mesh of [post, arm, bell, clapper]) mesh.receiveShadow = true;
  root.add(post, arm, bell, clapper);

  const stain = new T.CircleGeometry(1, 8).rotateX(-Math.PI / 2);
  const attr = stain.getAttribute("position");
  for (let i = 1; i < attr.count; i++) {
    const d = .82 + Math.sin(i * 12.38) * .18;
    attr.setXYZ(i, attr.getX(i) * d, 0, attr.getZ(i) * d * .62);
  }
  const marks = new T.InstancedMesh(stain, unlit(color(0x4d2021)), f.marks.length);
  marks.frustumCulled = false; marks.count = 0; marks.visible = false; root.add(marks);
  const stamp = new T.Object3D();
  const ribbons = new T.BufferGeometry(), vertices = new Float32Array(f.strokes.length * 18), pigments = new Float32Array(vertices.length);
  const points = new T.BufferAttribute(vertices, 3).setUsage(T.DynamicDrawUsage);
  const colors = new T.BufferAttribute(pigments, 3).setUsage(T.DynamicDrawUsage);
  ribbons.setAttribute("position", points); ribbons.setAttribute("color", colors);
  const ribbon = new T.Mesh(ribbons, unlit(attribute("color", "vec3"), { side: T.DoubleSide, depthWrite: false }));
  ribbon.frustumCulled = false; ribbons.setDrawRange(0, 0); root.add(ribbon);
  const grit = new T.InstancedMesh(new T.BoxGeometry(.012, .012, .046),
    unlit(color(0xffbf70)), f.sparks.length * 6);
  grit.frustumCulled = false; grit.count = 0; root.add(grit);
  const targets = new T.Mesh(new T.RingGeometry(.38, .41, 24).rotateX(-Math.PI / 2),
    unlit(color(0x8d5748), { depthWrite: false }));
  targets.visible = false; root.add(targets);
  let updateMarks = -1, cursor = 0, strength = 0;
  const write = (at: V) => {
    vertices[cursor] = at.x; pigments[cursor++] = strength * .43;
    vertices[cursor] = at.y; pigments[cursor++] = strength * .022;
    vertices[cursor] = at.z; pigments[cursor++] = strength * .038;
  };
  return {
    root,
    bellSight(eye: V, player: V, target?: V) {
      const crosses = (to: V) => {
        const dx = to.x - eye.x, dz = to.z - eye.z;
        const t = ((x + .18 - eye.x) * dx + (z - eye.z) * dz) / (dx * dx + dz * dz || 1);
        return t > 0 && t < 1 && eye.y + (to.y + 1.15 - eye.y) * t < y + 1.6 &&
          Math.hypot(eye.x + dx * t - x - .18, eye.z + dz * t - z) < .58;
      };
      const visible = f.mode !== "active" || (!crosses(player) && (!target || !crosses(target)));
      post.visible = arm.visible = bell.visible = clapper.visible = visible;
    },
    update(target: V | undefined) {
      if (updateMarks !== f.markIndex) {
        updateMarks = f.markIndex; marks.count = 0;
        for (const m of f.marks) if (m.age < Infinity) {
          stamp.position.set(m.at.x, m.at.y, m.at.z);
          stamp.scale.setScalar(m.size); stamp.rotation.set(0, m.angle, 0); stamp.updateMatrix();
          marks.setMatrixAt(marks.count++, stamp.matrix);
        }
        marks.instanceMatrix.needsUpdate = true; marks.visible = marks.count > 0;
      }
      cursor = 0;
      for (const s of f.strokes) if (s.age < .30) {
        strength = 1 - s.age / .38;
        write(s.a.base); write(s.a.tip); write(s.b.tip);
        write(s.a.base); write(s.b.tip); write(s.b.base);
      }
      points.needsUpdate = colors.needsUpdate = true;
      ribbons.setDrawRange(0, cursor / 3); ribbon.visible = cursor > 0;
      grit.count = 0; stamp.scale.setScalar(1);
      for (const s of f.sparks) if (s.age < .24) for (let i = 0; i < 6; i++) {
        const a = i * 2.4, travel = s.age * (1.3 + i * .36);
        stamp.position.set(s.at.x + Math.sin(a) * travel, s.at.y + travel * .5 - 3 * s.age ** 2, s.at.z + Math.cos(a) * travel);
        stamp.rotation.set(a, a, s.age * 4); stamp.updateMatrix();
        grit.setMatrixAt(grit.count++, stamp.matrix);
      }
      grit.instanceMatrix.needsUpdate = true; grit.visible = grit.count > 0;
      targets.visible = !!target;
      if (target) targets.position.set(target.x, target.y + .018, target.z);
    },
  };
}
