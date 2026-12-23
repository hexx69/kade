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
  readonly destination?:MapPoint;
  readonly aircraft?:MapPoint;
  readonly searchArea?: { readonly lastX: number; readonly lastZ: number; readonly radius: number };
  /** Heading in radians clockwise from north. North is −Z. */
  readonly heading: number;
  readonly speedKmh?: number;
  readonly officers?: readonly (MapPoint & { active: boolean })[];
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
  const park = new Path2D(), water = new Path2D(), buildings = new Path2D();
  water.rect(-lay.W / 2, quay, lay.W, 160);
  for (const block of lay.blocks) {
    const w = block.x1 - block.x0, h = block.z1 - block.z0;
    const x = block.x0 + plan.walk, z = block.z0 + plan.walk;
    if (block.kind === "P") {
      park.rect(x, z, w - 2*plan.walk, h - 2*plan.walk);
      const cx = block.x0 + w/2, cz = block.z0 + h/2;
      water.moveTo(cx+29,cz+1);
      water.ellipse(cx+4,cz+1,25,13.5,0,0,Math.PI*2);
      details.moveTo(cx, z); details.lineTo(cx, cz-15);
      details.moveTo(cx, cz+17); details.lineTo(cx, block.z1-plan.walk);
      details.moveTo(cx+34,cz+1);
      details.ellipse(cx+4,cz+1,30,16.2,0,0,Math.PI*2);
    } else {
      // Show frontage bands, leaving the entrance to the garage open.
      const span = w - 2*plan.walk, yard = block.kind === "G" ? 34 : 0;
      buildings.rect(x, z, span, 19);
      buildings.rect(x+yard, block.z1-plan.walk-19, span-yard, 19);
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
    const scale = state.speedKmh === undefined ? 3.45 : 2.65 - Math.min(.95, state.speedKmh * .012);
    ctx.scale(scale, scale);
    ctx.translate(-state.x, -state.z);
    ctx.fillStyle = "#202933b5"; ctx.fill(buildings);
    ctx.fillStyle = "#223b35"; ctx.fill(park);
    ctx.fillStyle = "#234259"; ctx.fill(water);
    ctx.strokeStyle = "#83919d";
    ctx.lineWidth = 2.6;
    ctx.stroke(streets);
    ctx.strokeStyle = "#475361";
    ctx.lineWidth = .72;
    ctx.stroke(details);
    if (state.searchArea) {
      const {lastX, lastZ, radius} = state.searchArea;
      ctx.beginPath(); ctx.arc(lastX, lastZ, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#ffb25c22"; ctx.fill();
      ctx.strokeStyle = "#ffc477"; ctx.lineWidth = 1 / scale; ctx.stroke();
    }
    if (state.officers) {
      ctx.fillStyle = "#ff4159";
      for (const unit of state.officers) if (unit.active) {
        ctx.beginPath(); ctx.arc(unit.x, unit.z, 5/scale, 0, Math.PI*2); ctx.fill();
      }
    }
    if (state.aircraft) {
      const {x,z}=state.aircraft, r=8/scale;
      ctx.strokeStyle="#ff526b";ctx.lineWidth=2/scale;
      ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);
      ctx.moveTo(x-r,z-r);ctx.lineTo(x+r,z+r);
      ctx.moveTo(x-r,z+r);ctx.lineTo(x+r,z-r);ctx.stroke();
    }
    if (state.destination) {
      const {x,z}=state.destination, r=5/scale;
      ctx.fillStyle="#8ce7ff";
      ctx.beginPath();ctx.moveTo(x,z-r);ctx.lineTo(x+r,z);ctx.lineTo(x,z+r);ctx.lineTo(x-r,z);ctx.closePath();ctx.fill();
    }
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
