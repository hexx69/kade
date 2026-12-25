import * as THREE from "three/webgpu";

type Part = [THREE.BufferGeometry, string];
const tau = Math.PI * 2;
const oval = (x: number, y: number, z: number, a: number, b: number, c: number) =>
  new THREE.SphereGeometry(1, 12, 7).scale(a, b, c).translate(x, y, z);

function panel(rows: number, columns: number, point: (u: number, v: number) => number[]) {
  const positions = [], indices = [];
  for (let row = 0; row <= rows; row++) for (let col = 0; col <= columns; col++) {
    positions.push(...point(col / columns, row / rows));
    if (row && col) {
      const b = row * (columns + 1) + col, a = b - columns - 1;
      indices.push(a - 1, b - 1, a, a, b - 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices); g.computeVertexNormals();
  return g;
}

const seam = (points: THREE.Vector3[], thickness: number) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), points.length * 2, thickness, 4, false);

export function headwear(id: string, x: number, y: number, z: number, female: boolean): Part[] {
  // The back of the donor skull sits behind the neck joint on both rigs.
  const cz = z + (female ? .012 : .004);
  const child = id === "child";
  const scarf = id === "seller" || id === "carrier";
  const hair = id === "old" ? "#8b8272" : child ? "#784c2d" : id === "carpenter" ? "#492b21" : "#332822";
  const cloth = id === "seller" ? "#7b5746" : "#b0a27c";
  const clothTrim = id === "seller" ? "#b18c67" : "#71694e";
  const scalp = (u: number, v: number) => {
    const yaw = u * tau, front = Math.cos(yaw);
    const forehead = id === "old" ? .91 : id === "seller" ? 1.13 : id === "carrier" ? 1.29 : 1.20;
    const hairline = front > 0 ? forehead + (1.44 - forehead) * (1 - front) : 1.44 - .66 * front;
    const arc = .014 + v * (scarf ? hairline - .10 : hairline);
    const fold = Math.sin(yaw * (scarf ? 9 : 15) + arc * (scarf ? 2 : 5));
    const wave = 1 + v * (.018 + (scarf ? .024 : .043) * fold);
    return new THREE.Vector3(
      x + Math.sin(yaw + (1 - v) * .21) * Math.sin(arc) * (child ? .112 : .096) * wave,
      y + .019 - (1 - Math.cos(arc)) * (female ? .13 : .142) + fold * v * .003,
      cz + front * Math.sin(arc) * (female ? .127 : child ? .144 : .127) * wave,
    );
  };

  if (id === "fisher") {
    const loom = (u: number, v: number) => {
      const a = u * tau, radius = .097 + v * .071;
      return [x + Math.sin(a) * radius * 1.12,
        y - .058 - .033 * v + Math.sin(a * 2 + 1) * v * .016,
        cz + Math.cos(a) * radius];
    };
    const parts: Part[] = [
      [panel(8, 32, loom), "#938158"],
      [panel(8, 32, (u, v) => loom(1 - u, v).map((value, i) => i === 1 ? value - .002 : value)), "#6f6043"],
      [oval(x, y - .036, cz, .108, .062, .105), "#a38e5d"],
    ];
    for (const [fraction, dye] of [[.05, "#584634"], [.15, "#695638"], [.44, "#b5a278"], [.76, "#b5a278"], [.98, "#685539"]] as const) {
      const points = Array.from({ length: 13 }, (_, i) => new THREE.Vector3(...loom(i / 12, fraction)));
      parts.push([seam(points, fraction < .2 ? .004 : .0015), dye]);
    }
    return parts;
  }

  const parts: Part[] = [[panel(10, 40, (u, v) => scalp(u, v).toArray()), scarf ? cloth : hair]];
  for (let i = 0; i < (scarf ? 10 : 21); i++) {
    const u = (i + .34 * Math.sin(i * 3.6)) / (scarf ? 10 : 21);
    const points = Array.from({ length: 5 }, (_, n) => {
      const v = .24 + n * .185;
      const a = scalp(u + .043 * (1 - v) ** 2, v);
      a.x += .0018 * Math.sin(u * tau); a.z += .0018 * Math.cos(u * tau); a.y += .002;
      return a;
    });
    parts.push([seam(points, scarf ? .0019 : .0014), scarf ? clothTrim : i % 3 === 0 ? "#a08567" : hair]);
  }
  if (scarf) {
    parts.push([seam(Array.from({ length: 17 }, (_, i) => scalp(i / 16, 1.003)), .0033), clothTrim]);
    parts.push([oval(x + .055, y - .158, cz - .08, .032, .024, .031), clothTrim]);
    for (let i = 0; i < 2; i++) {
      const tail = (u: number, v: number) => [
        x + .055 + (i === 0 ? -.042 : .051) * v + (u - .5) * (.023 + .034 * v),
        y - .156 - v * (i === 0 ? .131 : .087) + u * .012 * v,
        cz - .105 - .028 * v + Math.sin(u * 7) * .008 * v,
      ];
      parts.push([panel(5, 7, tail), cloth], [panel(5, 7, (u, v) => tail(1 - u, v)), cloth]);
    }
    for (const side of [-1, 1])
      parts.push([seam(Array.from({ length: 6 }, (_, i) => {
        const t = i / 5;
        return new THREE.Vector3(x + side * (.079 - .014 * t), y - .088 - t * .083, cz + .044 + t * .022);
      }), .009), hair]);
  }
  if (id === "old" || id === "carpenter") {
    const silver = id === "old", base = y - .194;
    parts.push([oval(x + .003, base - .014, cz + .087, silver ? .061 : .064, silver ? .047 : .032, .042), hair]);
    for (let i = 0; i < 9; i++) {
      const u = (i - 4) / 4;
      parts.push([seam(Array.from({ length: 6 }, (_, k) => {
        const v = k / 5;
        return new THREE.Vector3(x + u * (.052 - v * .031), base + Math.abs(u) * .018 - v * (silver ? .064 : .045),
          cz + .095 + (1 - u * u) * .031 + .007 * Math.sin(v * Math.PI));
      }), .0023), silver ? "#b4a88e" : "#805a41"]);
    }
  }
  return parts;
}
