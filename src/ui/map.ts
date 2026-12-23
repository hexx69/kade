export interface CityPlan {
  readonly road: number;
  readonly walk: number;
}
export interface CityBlock {
  readonly kind: string;
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
}
export interface CityLayout {
  readonly X: readonly number[];
  readonly Z: readonly number[];
  readonly W: number;
  readonly D: number;
  readonly blocks: readonly CityBlock[];
}
export interface MapPoint { readonly x: number; readonly z: number }
export interface MapFrame extends MapPoint {
  /** Heading in radians clockwise from north. North is −Z. */
  readonly heading: number;
  readonly traffic?: readonly MapPoint[];
}

const empty: readonly MapPoint[] = [];

/** Keep the full district in the pause map. On foot, follow the nearest intersections. */
export function createMap(canvas: HTMLCanvasElement, plan: CityPlan, lay: CityLayout) {
  const width = canvas.width = 480, height = canvas.height = 304;
  const ctx = canvas.getContext("2d");
  const streets = new Path2D(), details = new Path2D();
  for (const x of lay.X) {
    streets.moveTo(x, -lay.D / 2);
    streets.lineTo(x, lay.D / 2);
  }
  for (const z of lay.Z) {
    streets.moveTo(-lay.W / 2, z);
    streets.lineTo(lay.W / 2, z);
  }
  const quay = lay.D / 2 + 13.2;
  details.moveTo(-lay.W / 2, quay);
  details.lineTo(lay.W / 2, quay);
  for (const block of lay.blocks) {
    const mid = (block.z0 + block.z1) / 2;
    if (block.kind === "P") {
      details.moveTo(block.x0, mid);
      details.bezierCurveTo(block.x0 + 15, mid - 30, block.x1 - 15, mid - 30, block.x1, mid);
    } else {
      details.moveTo(block.x0 - plan.road / 2, mid);
      details.lineTo(block.x1 + plan.road / 2, mid);
    }
  }
  const arrow = new Path2D("M0 -18 L10 11 L0 7 L-10 11 Z");
  return (state: MapFrame, route: readonly MapPoint[] = empty, routeColour = "#fff"): void => {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = "#070b11bb";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height * .56);
    ctx.rotate(-state.heading);
    const scale = 3.05;
    ctx.scale(scale, scale);
    ctx.translate(-state.x, -state.z);
    ctx.strokeStyle = "#66717d";
    ctx.lineWidth = 2.3;
    ctx.stroke(streets);
    ctx.strokeStyle = "#475361";
    ctx.lineWidth = .72;
    ctx.stroke(details);
    if (route.length > 1) {
      ctx.strokeStyle = routeColour;
      ctx.lineWidth = 1.55;
      ctx.beginPath();
      for (let i=0;i<route.length;i++) ctx.lineTo(route[i].x,route[i].z);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(width / 2, height * .56);
    ctx.strokeStyle = "#0009";
    ctx.lineWidth = 3;
    ctx.stroke(arrow);
    ctx.fillStyle = "white";
    ctx.fill(arrow);
    ctx.restore();
  };
}
