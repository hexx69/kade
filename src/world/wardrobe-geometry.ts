import * as THREE from "three/webgpu";
import { ACCESSORY, CLERK_MODELS, HEADWEAR, WARDROBE_UV_OFFSET, headwearFits, satchelFits } from "./looks.ts";

// Shared by both crowd LODs. Generate the pieces in bind space so the same
// animation and head-gaze paths move work clothes and hats.
export function wardrobeGeometry(name: string, body: THREE.BufferGeometry, bones: THREE.Bone[], material: THREE.Material) {
  const pieces: THREE.BufferGeometry[] = [];
  const head = bones.findIndex(bone => /_Head$/i.test(bone.name));
  const spine = bones.findIndex(bone => /_Spine2$/i.test(bone.name));
  if (head < 0 || spine < 0) return pieces;
  const position = body.getAttribute("position");
  body.computeBoundingBox();
  const height = body.boundingBox!.max.y;

  function add(geometry: THREE.BufferGeometry, tag: number, part: number, bone: number) {
    const position = geometry.getAttribute("position");
    const count = position.count;
    const info = new Float32Array(count * 2);
    const joints = new Uint16Array(count * 4);
    const weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      info[i * 2] = -WARDROBE_UV_OFFSET - tag;
      info[i * 2 + 1] = part;
      joints[i * 4] = bone;
      weights[i * 4] = 1;
    }
    const normal = geometry.getAttribute("normal");
    const packed = new THREE.BufferAttribute(new Int8Array(count * 3), 3, true);
    for (let i = 0; i < count; i++) packed.setXYZ(i, normal.getX(i), normal.getY(i), normal.getZ(i));
    geometry.setAttribute("normal", packed);
    geometry.setAttribute("uv1", new THREE.BufferAttribute(info, 2));
    geometry.setAttribute("skinIndex", new THREE.BufferAttribute(joints, 4));
    geometry.setAttribute("skinWeight", new THREE.BufferAttribute(weights, 4));
    pieces.push(geometry);
  }

  if (headwearFits.has(name)) {
    const crown = new THREE.Box3();
    const point = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      if (position.getY(i) < height - .075) continue;
      crown.expandByPoint(point.fromBufferAttribute(position, i));
    }
    const center = crown.getCenter(new THREE.Vector3());
    const size = crown.getSize(new THREE.Vector3());
    const width = Math.max(.089, size.x * .60);
    const depth = Math.max(.099, size.z * .63);
    const base = height - .085;
    const dome = (radius: number, rise: number) =>
      new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2)
        .scale(width * radius, rise, depth * radius).translate(center.x, base, center.z);
    if (name === CLERK_MODELS.grocery) {
      const band = new THREE.CylinderGeometry(1, 1.015, .047, 16, 1, true)
        .scale(width * 1.035, 1, depth * 1.035).rotateZ(.07).translate(center.x, base + .003, center.z);
      const knot = new THREE.SphereGeometry(1, 8, 4).scale(.021, .015, .019)
        .translate(center.x + .028, base + .001, center.z - depth * 1.025);
      add(band, HEADWEAR.headwrap, 0, head);
      add(knot, HEADWEAR.headwrap, 1, head);
    } else {
      add(dome(1.05, .112), HEADWEAR.beanie, 0, head);
      add(new THREE.CylinderGeometry(1, 1.015, .027, 16, 1, true)
        .scale(width * 1.06, 1, depth * 1.06).translate(center.x, base - .010, center.z), HEADWEAR.beanie, 1, head);
      add(dome(1, .104), HEADWEAR.cap, 0, head);
      add(new THREE.SphereGeometry(1, 14, 5)
        .scale(width * .93, .008, .079).translate(center.x, base + .001, center.z + depth * .90), HEADWEAR.cap, 1, head);
    }
  }

  // Drape panels over the source torso at load time so the fit follows the
  // licensed model's chest and waist instead of a fixed depth.
  if (name !== CLERK_MODELS.grocery && name !== CLERK_MODELS.arms && !satchelFits.has(name)) return pieces;
  const mannequin = new THREE.Mesh(body, material);
  const ray = new THREE.Raycaster();
  ray.ray.direction.set(0, 0, -1);
  function surfaceAt(x: number, y: number) {
    ray.ray.origin.set(x, y, .5);
    return ray.intersectObject(mannequin, false)[0];
  }

  function panel(rows: number[][], tag: number, part: number, offset = .021) {
    const segments = 8;
    const points: number[] = [], coords: number[] = [], indices: number[] = [];
    const jointRows: number[] = [], weightRows: number[] = [];
    const bodyJoints = body.getAttribute("skinIndex"), bodyWeights = body.getAttribute("skinWeight");
    for (const [row, [left, right, y]] of rows.entries()) {
      for (let col = 0; col <= segments; col++) {
        const x = THREE.MathUtils.lerp(left, right, col / segments);
        const hit = surfaceAt(x, y);
        points.push(x, y, (hit?.point.z ?? .1) + offset);
        coords.push(col / segments, row / (rows.length - 1));

        // Sample the source triangle's skin weights so a garment follows
        // the same spine and hip bends as the clothes immediately beneath it.
        const skin = new Map<number, number>();
        if (hit?.face && hit.barycoord) {
          const { a, b, c } = hit.face;
          const vertices = [a, b, c];
          for (let j = 0; j < 3; j++) {
            const vertex = vertices[j], blend = hit.barycoord.getComponent(j);
            for (let k = 0; k < 4; k++) {
              const joint = bodyJoints.getComponent(vertex, k);
              const weight = bodyWeights.getComponent(vertex, k) * blend;
              if (weight > 0) skin.set(joint, (skin.get(joint) ?? 0) + weight);
            }
          }
        }
        const strongest = [...skin].sort((a, b) => b[1] - a[1]).slice(0, 4);
        const total = strongest.reduce((sum, [, weight]) => sum + weight, 0);
        for (let k = 0; k < 4; k++) {
          jointRows.push(strongest[k]?.[0] ?? spine);
          weightRows.push(total ? (strongest[k]?.[1] ?? 0) / total : Number(k === 0));
        }
      }
    }
    for (let row = 1; row < rows.length; row++) {
      for (let col = 0; col < segments; col++) {
        const a = (row - 1) * (segments + 1) + col, b = a + segments + 1;
        indices.push(a, b + 1, b, a, a + 1, b + 1);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(coords, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    add(geometry, tag, part, spine);
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(jointRows, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weightRows, 4));
  }

  if (name === CLERK_MODELS.grocery) {
    const y = height - 1.74;
    const apron = ACCESSORY.apron;
    panel([[-.13,.13,.73+y],[-.127,.127,.80+y],[-.122,.122,.88+y],[-.121,.121,.96+y],
      [-.123,.123,1.04+y],[-.122,.122,1.10+y],[-.1,.1,1.15+y],[-.087,.087,1.21+y],
      [-.079,.079,1.27+y],[-.071,.071,1.33+y]], apron, 0, .028);
    panel([[-.072,.067,.995+y],[-.074,.069,1.07+y],[-.071,.066,1.125+y]], apron, 1, .038);
    for (const side of [-1, 1]) {
      const strap = (x: number, y: number) => [x * side - .012, x * side + .012, y];
      panel([strap(.060,1.29+y), strap(.075,1.355+y), strap(.095,1.41+y), strap(.108,1.45+y)], apron, 1, .028);
    }
    panel([[-.107,-.038,1.22+y],[-.11,-.038,1.246+y]], apron, 2, .042);
  }
  if (name === CLERK_MODELS.arms) {
    const y = height - .49;
    panel([[-.133,-.057,y],[-.134,-.057,y + .032]], ACCESSORY.patch, 2, .039);
  }
  if (satchelFits.has(name)) {
    const y = height - 1.76;
    panel([[.105,.134,.995+y],[.045,.072,1.105+y],[-.025,.002,1.22+y],[-.095,-.065,1.34+y],
      [-.148,-.118,1.445+y]], ACCESSORY.satchel, 1, .025);
    const bagX = .107, bagY = 1.015 + y, bagZ = surfaceAt(bagX, bagY)?.point.z ?? .1;
    add(new THREE.BoxGeometry(.134, .101, .050).translate(bagX, bagY, bagZ + .033), ACCESSORY.satchel, 0, spine);
    add(new THREE.BoxGeometry(.143, .038, .054).translate(bagX, bagY + .035, bagZ + .034), ACCESSORY.satchel, 1, spine);
  }
  return pieces;
}
