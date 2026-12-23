import { BoxGeometry, CanvasTexture, Color, InstancedMesh, Mesh, MeshStandardNodeMaterial, Object3D, PlaneGeometry, SRGBColorSpace } from "three/webgpu";
import type { Scene } from "three/webgpu";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Layout = NonNullable<ReturnType<typeof import("./shop-layout.ts").shopLayout>>;
type Placement = { x: number; y: number; z: number; ry: number; scale: number; shop: string; store: Layout };

export function shopFittings(scene: Scene, places: readonly Placement[]) {
  if (!places.length) return;
  const shape = new BoxGeometry();
  const parts: { matrix: Object3D["matrix"]; color: number }[] = [];
  const labels: PlaneGeometry[] = [];
  const pose = new Object3D();
  for (const place of places) {
    const { store, scale, ry } = place;
    if (!store.display) continue;
    const [x, z, w, d, h] = store.display;
    const arms = place.shop === "hardware";
    const turn = Math.sin(ry), front = Math.cos(ry);
    const position = (u: number, y: number, v: number) =>
      pose.position.set(place.x + scale * (u * front + v * turn), place.y + scale * y, place.z + scale * (v * front - u * turn));
    const part = (u: number, y: number, v: number, width: number, height: number, depth: number, color: number) => {
      position(u, y, v);
      pose.rotation.y = ry;
      pose.scale.set(width * scale, height * scale, depth * scale);
      pose.updateMatrix();
      parts.push({ matrix: pose.matrix.clone(), color });
    };

    if (arms) {
      const steel = 0x3f4749;
      part(x, h / 2, z - d / 2 + .034, w, h, .068, steel);
      for (const side of [-1, 1]) part(x + side * (w / 2 - .035), h / 2, z, .070, h, d, steel);
      for (let row = 0; row < 4; row++) {
        const y = .26 + .36 * row;
        part(x, y, z, w, .045, d, 0x7b817b);
        for (let i = 0; i < 6; i++) {
          const u = x + (i - 2.5) * .249;
          const caseHeight = (i + row) % 3 === 0 ? .22 : .15;
          part(u, y + .023 + caseHeight / 2, z + .015, .212, caseHeight, .32, [0x747f65, 0xb59765, 0x515d60][(row * 2 + i) % 3]);
          part(u, y + .071, z + .179, .098, .036, .006, 0xc8b994);
        }
      }
    } else {
      part(x, .39, z, w - .10, .66, d - .07, 0x525949);
      part(x, .78, z, w, .12, d, 0x735536);
      for (let i = 0; i < 10; i++) {
        const u = x + (i % 5 - 2) * .176;
        part(u, .858, z + (i < 5 ? -.089 : .089), .128, .10, .126, [0x9d382e, 0xcf8c2a, 0x728847][(i + Math.floor(i / 5)) % 3]);
      }
    }
    const [cx, cz, cw, , ch] = store.counter;
    part(cx - cw * .31, ch + .03, cz, .33, .06, .24, 0x303331);
    part(cx - cw * .31, ch + .118, cz + .04, .29, .11, .07, 0x48564e);

    const label = new PlaneGeometry((arms ? 1.37 : .83) * scale, (arms ? .28 : .17) * scale);
    position(x, arms ? h + .16 : .775, z + d / 2 + .006);
    label.rotateY(ry).translate(pose.position.x, pose.position.y, pose.position.z);
    const uv = label.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, .5 * uv.getY(i) + (arms ? .5 : 0));
    labels.push(label);
  }

  const material = new MeshStandardNodeMaterial({ roughness: .79, emissive: 0x171511 });
  const mesh = new InstancedMesh(shape, material, parts.length);
  const color = new Color();
  parts.forEach((part, i) => {
    mesh.setMatrixAt(i, part.matrix);
    mesh.setColorAt(i, color.setHex(part.color));
  });
  mesh.receiveShadow = true;
  scene.add(mesh);

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 208;
  const print = canvas.getContext("2d")!;
  print.fillStyle = "#202926";
  print.fillRect(0, 0, 512, 104);
  print.fillStyle = "#4d3927";
  print.fillRect(0, 104, 512, 104);
  print.fillStyle = "#eadfc6";
  print.font = "bold 38px sans-serif";
  print.textAlign = "center";
  print.textBaseline = "middle";
  print.fillText("CASES & SUPPLIES", 256, 53);
  print.fillText("FRESH PRODUCE", 256, 157);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const boards = new Mesh(mergeGeometries(labels), new MeshStandardNodeMaterial({ map, emissiveMap: map, emissive: 0x8b8b8b, roughness: .85 }));
  scene.add(boards);
}
