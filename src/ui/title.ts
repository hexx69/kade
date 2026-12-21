export const TITLE = "THE LATE KADE";

interface Glyph { advance: number; strokes: string[] }
const LETTERS: Record<string, Glyph> = {
  T: { advance: 65, strokes: [
    "M2 7Q17 4 32 7L65 3 62 18Q57 13 54 13L7 15 1 23Z",
    "M31 11L45 11Q40 29 37 45L33 65Q32 72 37 73L38 77 12 76 14 72Q19 70 20 62Z",
  ] },
  H: { advance: 63, strokes: [
    "M8 7L32 7 28 11Q22 24 18 47L13 68Q13 72 20 74L19 77 0 77 2 73Q6 69 7 61L16 14 8 11Z",
    "M16 37Q36 36 50 32L49 38Q28 43 14 42Z",
    "M46 5L67 4 65 8Q59 11 54 38L49 63Q46 72 54 74L54 77 31 77 31 73Q36 68 38 60L48 13Q49 10 43 9Z",
  ] },
  E: { advance: 61, strokes: [
    "M11 7Q36 7 62 3L56 22 52 20Q53 14 45 15L24 16 12 65 16 70 11 76 1 77 2 72Q7 64 10 51L18 14 11 11Z",
    "M14 36L36 32Q43 31 44 25L47 25 42 47 38 46Q38 40 33 41L14 43Z",
    "M9 66L42 64Q51 63 55 56L59 57 54 75Q35 73 7 77Z",
  ] },
  L: { advance: 66, strokes: [
    "M10 6Q26 5 42 6L41 11Q34 13 30 25L20 62Q18 68 21 70L6 75 0 75 2 70Q8 66 10 56L21 15Q22 11 10 10Z",
    "M8 66Q26 63 45 61Q57 61 63 53L68 53 62 73Q42 70 9 77L1 77Z",
  ] },
  A: { advance: 64, strokes: [
    "M0 74Q8 69 16 56L48 6 53 7Q33 39 17 66Q15 71 22 71L22 75 0 78Z",
    "M42 14L49 0 56 3Q55 20 56 47L57 64Q57 68 64 70L62 75 37 76 38 71Q44 67 43 64Z",
    "M18 51Q39 45 53 46L52 53Q32 52 15 58Z",
  ] },
  K: { advance: 66, strokes: [
    "M10 8L34 5 32 11Q27 14 23 36L17 64Q15 72 22 73L21 77 0 77 1 73Q6 69 9 60L19 16Q19 12 9 12Z",
    "M26 37Q44 24 54 13Q57 9 49 9L50 5 67 3 66 8Q61 10 56 16L29 41Z",
    "M24 39L35 32 49 58Q55 70 63 71L62 76 43 77Q42 70 33 55Z",
  ] },
  D: { advance: 68, strokes: [
    "M8 9L28 8Q26 30 17 63L18 68 14 77 0 77 2 73Q7 68 10 55L17 17Q18 13 8 13Z",
    "M15 10Q42-2 59 8Q72 17 65 40Q58 63 29 73L13 77 13 69Q35 64 49 43Q63 19 48 14Q38 9 24 17Z",
  ] },
};

const NS = "http://www.w3.org/2000/svg";
function svgNode<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  return el;
}

interface Brush { path: SVGPathElement; mask: SVGRectElement; width: number }
export function paintTitles(): Brush[] {
  document.title = TITLE;
  const brushes: Brush[] = [];
  const [small, middle, tail] = TITLE.split(" ");
  for (const svg of document.querySelectorAll<SVGSVGElement>("[data-painted-title]")) {
    const prefix = svg.hasAttribute("data-loading-title") ? "arrival" : "opening";
    svg.setAttribute("aria-label", TITLE);
    svg.setAttribute("viewBox", "0 0 600 320");
    const defs = svgNode("defs", {});
    const wear = svgNode("mask", { id: prefix + "-wear", maskUnits: "userSpaceOnUse", x: "0", y: "0", width: "600", height: "320" });
    wear.append(svgNode("rect", { x: "0", y: "0", width: "600", height: "320", fill: "white" }));
    let random = 370182;
    for (let i = 0; i < 210; i++) {
      random = (Math.imul(random, 1664525) + 1013904223) >>> 0;
      const x = random % 600;
      const y = (random >>> 10) % 320;
      const chip = i % 14 === 0;
      wear.append(svgNode("ellipse", { cx: String(x), cy: String(y), rx: chip ? "2.7" : ".7", ry: chip ? ".7" : ".54",
        fill: "black", opacity: chip ? ".69" : ".42" }));
    }
    const mortar = svgNode("path", { d: "M34 87L564 81 M-6 120L596 119 M19 162L589 159 M-3 201L602 199 M-3 237L605 235 M0 276L600 271",
      fill: "none", stroke: "black", "stroke-width": "2.7", opacity: ".38" });
    wear.append(mortar);
    defs.append(wear);
    svg.replaceChildren(defs);
    const body = svgNode("g", { mask: `url(#${prefix}-wear)` });
    svg.append(body);
    const rows = [
      { text: small, x: 57, y: 6, scale: .51, color: "#dac2a0" },
      { text: middle, x: 33, y: 37, scale: 1.94, color: "#dfb675" },
      { text: tail, x: 162, y: 194, scale: 1.40, color: "#e3c8a1" },
    ];
    for (const row of rows) {
      const word = svgNode("g", { transform: `translate(${row.x} ${row.y}) scale(${row.scale})` });
      body.append(word);
      let x = 0;
      for (const letter of row.text ?? "") {
        const glyph = LETTERS[letter];
        if (!glyph) continue;
        const g = svgNode("g", { transform: `translate(${x} 0)` });
        word.append(g);
        for (const s of glyph.strokes) {
          const id = prefix + "-brush-" + defs.childElementCount;
          const clip = svgNode("clipPath", { id });
          const mask = svgNode("rect", { x: "-5", y: "-4", width: "0", height: "95" });
          clip.append(mask);
          defs.append(clip);
          g.append(svgNode("path", { d: s, fill: "#4b291a", opacity: ".9", transform: "translate(4 4)" }));
          g.append(svgNode("path", { d: s, fill: row.color, opacity: prefix === "arrival" ? ".13" : ".95" }));
          if (prefix === "arrival") {
            const path = svgNode("path", { d: s, fill: row.color, "clip-path": `url(#${id})`, opacity: ".96" });
            g.append(path);
            brushes.push({ path, mask, width: glyph.advance + 14 });
          }
        }
        x += glyph.advance;
      }
    }
  }
  return brushes;
}
