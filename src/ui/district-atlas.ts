import type { DistrictPoint } from "./district.ts";
import type { DistrictSurface, Ring } from "./district-surface.ts";
import type { MapFrame, MapPoint } from "./map.ts";
import "./district-atlas.css";

interface AtlasOptions {
  chart: HTMLElement;
  tools: HTMLElement;
  surface: DistrictSurface;
  motion(): boolean;
  mark(point: MapPoint): void;
  state(): { frame?: MapFrame; marker?: MapPoint; route: readonly MapPoint[]; mission?: DistrictPoint };
}

const oblique = .62;
const limit = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function createAtlas({ chart, tools, surface, motion, mark, state }: AtlasOptions) {
  const canvas = document.createElement("canvas");
  canvas.className = "district-atlas";
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "District atlas. Arrow keys pan. Q and E rotate. Plus and minus zoom. Enter marks the centre.");
  chart.append(canvas);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("District canvas is unavailable");
  const ctx = context;
  const [x0, z0, x1, z1] = surface.bounds;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const places = document.createElement("div");
  places.className = "district-atlas-places";
  tools.append(places);

  let x = (x0 + x1) / 2, z = (z0 + z1) / 2, angle = -.23, zoom = 1;
  let width = 1, height = 1, scale = 1, tilt = oblique, goal = oblique, raf = 0, open = false;
  let sin = 0, cos = 1, lift = 0, depth = 1, north = -1;
  let previousMission: DistrictPoint | undefined;
  let labels: readonly DistrictPoint[] = surface.points;

  function size() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const density = Math.min(2, devicePixelRatio);
    canvas.width = Math.max(1, Math.round(width * density));
    canvas.height = Math.max(1, Math.round(height * density));
    ctx.setTransform(density, 0, 0, density, 0, 0);
    updateScale();
    request();
  }
  function updateScale() {
    scale = Math.max(.01, Math.min(width / (x1 - x0), height / ((z1 - z0) + 60)) * .88 * zoom);
  }
  function sx(a: number, b: number) { return width / 2 + ((a - x) * cos - (b - z) * sin) * scale; }
  function sy(a: number, b: number, y = 0) { return height / 2 + (((a - x) * sin + (b - z) * cos) * depth - y * lift) * scale; }
  function unproject(a: number, b: number) {
    const u = (a - width / 2) / scale, v = (b - height / 2) / (scale * depth);
    return { x: x + u * cos + v * sin, z: z - u * sin + v * cos };
  }
  function ring(points: Ring, y = 0, dx = 0, dz = 0) {
    if (!points.length) return;
    ctx.moveTo(sx(points[0][0] + dx, points[0][1] + dz), sy(points[0][0] + dx, points[0][1] + dz, y));
    for (let i = 1; i < points.length; i++) {
      const a = points[i][0] + dx, b = points[i][1] + dz;
      ctx.lineTo(sx(a, b), sy(a, b, y));
    }
    ctx.closePath();
  }
  function area(rings: readonly Ring[], colour: string, y = 0) {
    ctx.fillStyle = colour;
    ctx.beginPath();
    for (const shape of rings) ring(shape, y);
    ctx.fill("evenodd");
  }
  function line(points: Ring) {
    if (!points.length) return;
    ctx.moveTo(sx(...points[0]), sy(...points[0]));
    for (let i = 1; i < points.length; i++) ctx.lineTo(sx(...points[i]), sy(...points[i]));
  }
  const inks = ["#73828b", "#617986", "#7b7776", "#6f7d80"];
  const masses = surface.buildings.map((building, i) => ({
    ...building,
    tone: inks[i % inks.length],
    x: building.rings[0].reduce((sum, p) => sum + p[0], 0) / building.rings[0].length,
    z: building.rings[0].reduce((sum, p) => sum + p[1], 0) / building.rings[0].length,
  }));
  function building(mass: typeof masses[number]) {
    const base = goal === 0 && tilt < .005 ? 0 : mass.base ?? 0;
    const top = base + mass.height;
    if (tilt > .005) for (const points of mass.rings) for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if (a[0] === b[0] && a[1] === b[1]) continue;
      const ax = sx(...a), bx = sx(...b);
      if (bx < ax) continue;
      ctx.fillStyle = (b[0] - a[0]) > (b[1] - a[1]) ? "#384852" : "#455963";
      ctx.beginPath();
      ctx.moveTo(ax, sy(a[0], a[1], base));
      ctx.lineTo(bx, sy(b[0], b[1], base));
      ctx.lineTo(bx, sy(b[0], b[1], top));
      ctx.lineTo(ax, sy(a[0], a[1], top));
      ctx.closePath();
      ctx.fill();
    }
    area(mass.rings, tilt < .005 ? "#43545f" : mass.tone, top);
    ctx.strokeStyle = "#b1c2cb45";
    ctx.lineWidth = .75;
    ctx.stroke();
  }
  function text(name: string, a: number, b: number, color: string) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = "#101820";
    ctx.strokeText(name, a, b);
    ctx.fillStyle = color;
    ctx.fillText(name, a, b);
  }
  function marker(point: MapPoint, color: string, radius: number) {
    const a = sx(point.x, point.z), b = sy(point.x, point.z);
    ctx.beginPath();
    ctx.arc(a, b, radius, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#0d1620";
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  }
  function draw() {
    raf = 0;
    if (!open || !width || !height) return;
    tilt = motion() && !reduced.matches && Math.abs(goal - tilt) > .002 ? tilt + (goal - tilt) * .19 : goal;
    if (tilt !== goal) request();
    sin = Math.sin(angle);
    cos = Math.cos(angle);
    depth = Math.cos(tilt);
    lift = Math.sin(tilt);
    const frame = state();
    if (frame.mission !== previousMission) { previousMission = frame.mission; showPlaces(); }
    const background = ctx.createLinearGradient(0, 0, width, height);
    background.addColorStop(0, "#192d3b");
    background.addColorStop(1, "#0a1622");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.lineJoin = "round";
    area([surface.land], "#253139");
    ctx.strokeStyle = "#527984";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    for (const street of surface.streets) area(street.rings, street.colour);
    ctx.strokeStyle = "#8399a54a";
    ctx.lineWidth = .8;
    ctx.beginPath();
    for (const road of surface.lines) line(road);
    ctx.stroke();
    if (tilt > .005) {
      ctx.fillStyle = "#0d172292";
      for (const mass of masses) {
        ctx.beginPath();
        for (const contour of mass.rings) ring(contour, 0, mass.height * .47, mass.height * .35);
        ctx.fill("evenodd");
      }
    }
    if (north !== angle) {
      masses.sort((a, b) => (a.x - b.x) * sin + (a.z - b.z) * cos);
      north = angle;
    }
    for (const mass of masses) building(mass);
    for (const deck of surface.decks ?? []) {
      area([deck.ring], "#566978", deck.height);
      ctx.strokeStyle = "#9badbd88";
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    const routeColour = chart.closest("dialog")?.style.getPropertyValue("--route-colour") || "#8ce7ff";
    if (frame.route.length > 1) {
      ctx.beginPath();
      ctx.moveTo(sx(frame.route[0].x, frame.route[0].z), sy(frame.route[0].x, frame.route[0].z));
      for (const p of frame.route.slice(1)) ctx.lineTo(sx(p.x, p.z), sy(p.x, p.z));
      ctx.lineWidth = 7;
      ctx.strokeStyle = "#101820";
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = routeColour;
      ctx.stroke();
    }
    ctx.font = "550 11px Geist, sans-serif";
    for (const label of surface.labels) text(label.name, sx(label.x, label.z), sy(label.x, label.z) + 17, "#c4d3de");
    ctx.font = "600 12px Geist, sans-serif";
    for (const point of labels) {
      marker(point, "#d2dce3", 3);
      const a = sx(point.x, point.z), b = sy(point.x, point.z);
      const nearby = labels.some(other => other !== point && other.id < point.id &&
        Math.abs(a - sx(other.x, other.z)) < 115 && Math.abs(b - sy(other.x, other.z)) < 17);
      if (!nearby) text(point.label, a + 8, b - 7, "#ecf2f7");
    }
    if (frame.marker) marker(frame.marker, routeColour, 6);
    if (frame.frame) {
      const f = frame.frame, a = sx(f.x, f.z), b = sy(f.x, f.z);
      const heading = f.heading + angle;
      ctx.save();
      ctx.translate(a, b);
      ctx.rotate(Math.atan2(Math.sin(heading), Math.cos(heading) * depth));
      ctx.beginPath();
      ctx.moveTo(0, -10); ctx.lineTo(6, 7); ctx.lineTo(0, 4); ctx.lineTo(-6, 7); ctx.closePath();
      ctx.strokeStyle = "#080e14";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = "#8ce7ff";
      ctx.fill();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(27, 48);
    ctx.rotate(Math.atan2(Math.sin(angle), Math.cos(angle) * depth));
    ctx.strokeStyle = "#a6d3e0";
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(-4, -5); ctx.moveTo(0, -13); ctx.lineTo(4, -5); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#c4d3de";
    ctx.fillText("N", 23, 66);
    ctx.strokeStyle = "#d7e3ec99";
    ctx.beginPath(); ctx.moveTo(22, height - 24); ctx.lineTo(22 + scale * 25, height - 24); ctx.stroke();
    ctx.fillText("25 m", 22, height - 30);
  }
  function request() { if (open && !raf) raf = requestAnimationFrame(draw); }
  function shift(dx: number, dy: number) {
    const next = unproject(width / 2 + dx, height / 2 + dy);
    x = limit(next.x, x0, x1);
    z = limit(next.z, z0, z1);
    request();
  }
  function magnify(factor: number) { zoom = limit(zoom * factor, .65, 8); updateScale(); request(); }
  function rotate(amount: number) { angle += amount; request(); }
  function center() {
    const frame = state().frame;
    if (frame) { x = frame.x; z = frame.z; }
    else { x = (x0 + x1) / 2; z = (z0 + z1) / 2; }
    request();
  }
  function fitRoute(point: MapPoint) {
    const current = state();
    if (current.route.length < 2) { x = point.x; z = point.z; return; }
    const trail = current.frame ? [current.frame, ...current.route] : current.route;
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (const p of trail) {
      const u = p.x * cos - p.z * sin, v = p.x * sin + p.z * cos;
      minU = Math.min(minU, u); maxU = Math.max(maxU, u);
      minV = Math.min(minV, v); maxV = Math.max(maxV, v);
    }
    const u = (minU + maxU) / 2, v = (minV + maxV) / 2;
    x = u * cos + v * sin; z = -u * sin + v * cos;
    const fit = Math.min((width - 100) / Math.max(1, maxU - minU),
      (height - 100) / Math.max(1, (maxV - minV) * depth));
    zoom = limit(fit / (scale / zoom), .65, 3);
    updateScale();
  }
  function showPlaces() {
    labels = previousMission ? [previousMission, ...surface.points] : surface.points;
    places.replaceChildren();
    for (const point of labels) {
      const button = document.createElement("button");
      button.textContent = point.label;
      button.onclick = () => { mark(point); fitRoute(point); request(); };
      places.append(button);
    }
  }
  showPlaces();

  const pointers = new Map<number, PointerEvent>();
  let moved = false, originX = 0, originY = 0;
  canvas.onpointerdown = event => {
    if (event.button !== 0 && event.button !== 2) return;
    if (!pointers.size) { moved = false; originX = event.clientX; originY = event.clientY; }
    else moved = true;
    canvas.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, event);
  };
  canvas.onpointermove = event => {
    const from = pointers.get(event.pointerId);
    if (!from || !moved && Math.hypot(event.clientX - originX, event.clientY - originY) < 5) return;
    moved = true;
    const second = [...pointers.values()].find(p => p.pointerId !== event.pointerId);
    const dx = event.clientX - from.clientX, dy = event.clientY - from.clientY;
    if (second) {
      const before = Math.hypot(from.clientX - second.clientX, from.clientY - second.clientY);
      const after = Math.hypot(event.clientX - second.clientX, event.clientY - second.clientY);
      if (before > 8 && after > 8) magnify(after / before);
      shift(-dx / 2, -dy / 2);
    } else if (event.shiftKey || event.buttons === 2) rotate(dx / 130);
    else shift(-dx, -dy);
    pointers.set(event.pointerId, event);
  };
  canvas.onpointerup = event => {
    if (pointers.delete(event.pointerId) && !moved && event.button === 0) {
      const bounds = canvas.getBoundingClientRect();
      mark(unproject(event.clientX - bounds.left, event.clientY - bounds.top));
      request();
    }
  };
  canvas.onlostpointercapture = event => { pointers.delete(event.pointerId); };
  canvas.oncontextmenu = event => event.preventDefault();
  canvas.onwheel = event => { event.preventDefault(); magnify(event.deltaY < 0 ? 1.12 : 1 / 1.12); };
  canvas.onkeydown = event => {
    switch (event.key.toLowerCase()) {
      case "arrowup": shift(0, -28); break;
      case "arrowdown": shift(0, 28); break;
      case "arrowleft": shift(-28, 0); break;
      case "arrowright": shift(28, 0); break;
      case "+": case "=": magnify(1.25); break;
      case "-": magnify(.8); break;
      case "q": rotate(-Math.PI / 12); break;
      case "e": rotate(Math.PI / 12); break;
      case "enter": mark({ x, z }); request(); break;
      default: return;
    }
    event.preventDefault();
  };
  const resize = new ResizeObserver(size);
  return {
    focus: () => canvas.focus({ preventScroll: true }),
    request, center, rotate, magnify,
    open(flat = false) {
      open = true;
      goal = flat ? 0 : oblique;
      tilt = goal || 0;
      resize.observe(canvas);
      size();
    },
    close() { open = false; cancelAnimationFrame(raf); raf = 0; resize.disconnect(); pointers.clear(); },
    tilt(top: boolean) { goal = top ? 0 : oblique; request(); },
    dispose() { this.close(); canvas.remove(); places.remove(); },
  };
}
