// Face marks are projected in the donor's bind pose, like the hero's painted albedo.
import * as THREE from "three/webgpu";
import { attribute, abs, float, mix, select, texture, uniform, vec2 } from "three/tsl";
import { skinned } from "./materials.ts";

const portraits = {
  old:       { jaw: .90, cheek: .94, nose: 1.22, eye: .83, brow: "#635247", iris: "#616559", mouth: .96 },
  seller:    { jaw: 1.13, cheek: 1.08, nose: .94, eye: .96, brow: "#493328", iris: "#604c34", mouth: 1.11 },
  child:     { jaw: .94, cheek: 1.05, nose: .70, eye: 1.13, brow: "#53392b", iris: "#745238", mouth: .89 },
  carrier:   { jaw: .94, cheek: .97, nose: 1.13, eye: .86, brow: "#4f3427", iris: "#44372c", mouth: .91 },
  fisher:    { jaw: .94, cheek: .96, nose: 1.12, eye: .80, brow: "#43362c", iris: "#53675d", mouth: .96 },
  carpenter: { jaw: 1.14, cheek: 1.04, nose: 1.06, eye: .90, brow: "#483329", iris: "#5a4330", mouth: 1.20 },
};

const ids = Object.keys(portraits) as (keyof typeof portraits)[];
const tile = 256;
const width = .23, height = .25;
const clamp = THREE.MathUtils.clamp;
const smooth = THREE.MathUtils.smoothstep;

export function residentFace(body: string, id: string, top: number, x: number, y: number, z: number) {
  const female = body === "female", depth = top - y;
  const portrait = portraits[id as keyof typeof portraits];
  const column = ids.indexOf(id as keyof typeof portraits);
  const mask = smooth(z, female ? -.035 : .025, female ? .01 : .067)
    * (1 - smooth(Math.abs(x), .078, .101)) * (1 - smooth(depth, .234, .249)) * smooth(depth, .013, .044);
  const uv = [(column + clamp(.5 + x / width, .005, .995)) / ids.length,
    clamp(depth / height, .005, .995), mask] as const;
  const jaw = 1 + (portrait.jaw - 1) * smooth(depth, .122, .215);
  const cheek = 1 + (portrait.cheek - 1) * (1 - smooth(Math.abs(depth - .145), .008, .061));
  const nose = Math.max(0, 1 - Math.abs(x - .004) / .025) * Math.max(0, 1 - Math.abs(depth - .154) / .031);
  const crown = smooth(y, top - .24, top);
  return {
    uv,
    x: x * jaw * cheek * (id === "child" ? 1 + .20 * smooth(y, top - .25, top - .205) : 1),
    y: y + (id === "child" ? .035 * crown : 0),
    z: z + (portrait.nose - 1) * .052 * nose * mask + (id === "child" ? (z - .015) * .16 * crown : 0),
  };
}

function drawPortrait(c: CanvasRenderingContext2D, id: keyof typeof portraits, closed: boolean, gaze: number) {
  const p = portraits[id];
  const stroke = (colour: string, width: number, x: number, y: number, cx: number, cy: number, ex: number, ey: number) => {
    c.strokeStyle = colour;
    c.lineWidth = width;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(cx, cy, ex, ey); c.stroke();
  };
  const oval = (colour: string, x: number, y: number, rx: number, ry: number) => {
    c.fillStyle = colour;
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill();
  };
  const shade = (colour: string, x: number, y: number, rx: number, ry: number) => {
    c.save(); c.translate(x, y); c.scale(rx, ry);
    const paint = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    paint.addColorStop(0, colour); paint.addColorStop(1, colour.slice(0, 7) + "00");
    c.fillStyle = paint; c.fillRect(-1, -1, 2, 2); c.restore();
  };

  c.lineCap = "round";
  for (const side of [-1, 1]) {
    const x = 128 + side * 36 + 4;
    const y = 111 + (side === 1 ? 2 : 0);
    const spread = (id === "child" ? 18 : 16) * p.eye;
    shade("#6346388f", x, y + 2, 26, 16);
    shade("#8d504d66", x + side * 12, y + 35, 25, 14);
    shade("#4f352959", x + side * 22, y + 67, 16, 26);

    const browY = y - (id === "old" ? 16 : 21);
    stroke(p.brow, id === "carpenter" || id === "old" ? 5 : 3.5,
      x - side * 17, browY + 7, x + side * 1, browY - 6, x + side * 19, browY + 4);
    for (let i = 0; i < 10; i++) {
      const u = i / 9, from = x + side * (u * 34 - 17), at = browY + 4 - 8 * Math.sin(u * Math.PI);
      stroke(p.brow, .85, from, at + 3, from + side * 2, at - 1, from + side * 4, at - 2);
    }

    if (closed) {
      stroke("#593c30", 2.4, x - spread, y + 1, x, y + 7, x + spread, y);
      continue;
    }
    c.beginPath(); c.moveTo(x - spread, y + 2);
    c.quadraticCurveTo(x - 1, y - 12 * p.eye, x + spread, y);
    c.quadraticCurveTo(x + 3, y + 10 * p.eye, x - spread, y + 2);
    c.fillStyle = "#ded2bd"; c.fill();
    c.save(); c.clip();
    oval(p.iris, x + side + gaze, y, 6.7, 7.6);
    oval("#251f1c", x + side + gaze, y, 3.9, 5.2);
    oval("#fcf0d7", x + side + gaze - 2, y - 2.6, 1.6, 1.5);
    c.restore();
    stroke("#3e2822", 2.5, x - spread, y + 2, x - 1, y - 12 * p.eye, x + spread, y);
    stroke("#885a4b", 1.4, x - spread, y + 2, x + 3, y + 10 * p.eye, x + spread, y);
    if (id !== "child") {
      stroke("#76534992", 1.5, x - side * 12, y + 12, x + side * 4, y + 15, x + side * 17, y + 9);
      const count = id === "old" ? 5 : id === "fisher" ? 3 : 2;
      for (let i = 0; i < count; i++)
        stroke("#76524699", 1.2, x + side * (18 + i * 2), y + 5 + i * 2,
          x + side * (22 + i * 3), y + 6 + i * 3, x + side * (25 + i * 3), y + 8 + i * 4);
    }

    stroke("#583933aa", 2.25, 132 + side * 5, 153, 132 + side * 15, 159, 132 + side * 13, 150);
    if (id === "old" || id === "fisher")
      stroke("#7f584a9c", 1.65, 132 + side * 16, 157, 132 + side * 28, 169, 132 + side * 29, 184);
  }

  shade("#ffe0ad70", 131, 136, 9, 23);
  shade("#9a535392", 132, 189, 22 * p.mouth, 8);
  const span = 21 * p.mouth;
  stroke("#55312b", 2.5, 132 - span, 189, 125, 184, 132, 188);
  stroke("#55312b", 2.3, 132, 188, 142, 184, 132 + span, id === "seller" ? 186 : 190);
  stroke("#87574caa", 1.45, 119, 202, 132, 207, 145, 201);
  if (id === "child" || id === "seller") {
    for (let i = 0; i < 29; i++) {
      const x = 69 + (i * 43 % 122), y = 131 + (i * 17 % 19);
      oval("#804e3e95", x, y, .7 + (i % 4) * .24, .8);
    }
  }
  if (id === "old") {
    for (let i = 0; i < 4; i++)
      stroke("#77534697", 1.6, 87 + i * 3, 67 + i * 5, 122, 58 + i * 6, 160 - i * 2, 63 + i * 6);
  }
  if (id === "carpenter")
    stroke("#e2b09abb", 2.3, 177, 80, 175, 92, 167, 101);
}

export function residentFaceAtlas() {
  const page = document.createElement("canvas");
  page.width = tile * ids.length; page.height = tile * 4;
  const brush = page.getContext("2d")!;
  ids.forEach((id, i) => {
    for (let row = 0; row < 4; row++) {
      brush.save();
      brush.translate(i * tile, row * tile);
      drawPortrait(brush, id, row === 1, row === 2 ? -4.4 : row === 3 ? 4.4 : 0);
      brush.restore();
    }
  });
  const atlas = new THREE.CanvasTexture(page);
  atlas.flipY = false;
  atlas.colorSpace = THREE.SRGBColorSpace;
  return atlas;
}

export function residentFaceInk(atlas: THREE.Texture) {
  const blink = uniform(0), gaze = uniform(0);
  const projection = attribute("faceInk", "vec3");
  const v = projection.y.mul(.25);
  const open = texture(atlas, vec2(projection.x, v));
  const side = texture(atlas, vec2(projection.x, v.add(select(gaze.lessThan(0), .5, .75))));
  const closed = texture(atlas, vec2(projection.x, v.add(.25)));
  const mark = mix(mix(open, side, abs(gaze)), closed, blink);
  const ink = skinned(mix(attribute("color", "vec3"), mark.rgb, mark.a.mul(projection.z)), float(1), .72);
  return { ink, blink, gaze };
}
