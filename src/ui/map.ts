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

/** Cache the fixed plan at 2×. The caller throttles the moving layer. */
export function createMap(canvas: HTMLCanvasElement, plan: CityPlan, lay: CityLayout) {
  const base = document.createElement("canvas");
  const width = canvas.width = base.width = 440;
  const height = canvas.height = base.height = 280;
  const ctx = canvas.getContext("2d");
  const chart = base.getContext("2d");
  const scale = Math.min((width - 28) / lay.W, (height - 36) / (lay.D + 30));
  const left = width / 2, top = (height - 30 * scale) / 2;
  const shore = top + (lay.D / 2 + 13) * scale;

  if (chart) {
    chart.fillStyle = "#171c17";
    chart.fillRect(0, 0, width, height);
    chart.fillStyle = "#253a36";
    chart.fillRect(0, shore, width, height - shore);
    chart.fillStyle = "#777058";
    chart.fillRect(left - lay.W * scale / 2, top - lay.D * scale / 2, lay.W * scale, (lay.D + 13) * scale);
    for (const block of lay.blocks) {
      const isPark = block.kind === "P";
      chart.fillStyle = isPark ? "#465344" : block.kind === "G" ? "#6a5034" : "#353a2e";
      chart.fillRect(left + block.x0 * scale, top + block.z0 * scale, (block.x1 - block.x0) * scale, (block.z1 - block.z0) * scale);
      if (!isPark) continue;
      const cx = (block.x0 + block.x1) / 2 + 4, cz = (block.z0 + block.z1) / 2 + 1;
      chart.fillStyle = "#253a36";
      chart.beginPath();
      for (let i = 0; i < 72; i++) {
        const t = i / 72 * Math.PI * 2;
        const r = 1 + .16 * Math.sin(t * 2 + 1) + .09 * Math.sin(t * 3 + 4) + .05 * Math.sin(t * 5);
        chart.lineTo(left + (cx + Math.cos(t) * 25 * r) * scale, top + (cz + Math.sin(t) * 13.5 * r) * scale);
      }
      chart.closePath();
      chart.fill();
    }
    chart.strokeStyle = "#c5ad77";
    chart.lineWidth = Math.min(2, plan.road * scale / 4);
    chart.beginPath();
    chart.moveTo(0, shore);
    chart.lineTo(width, shore);
    chart.stroke();
  }

  return (state: MapFrame, route: readonly MapPoint[] = [], routeColour = "#ffd37b"): void => {
    if (!ctx) return;
    ctx.drawImage(base, 0, 0);
    if (route.length > 1) {
      ctx.strokeStyle = routeColour;
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let i=0;i<route.length;i++) ctx.lineTo(left+route[i].x*scale,top+route[i].z*scale);
      ctx.stroke();
    }
    if (state.traffic) {
      ctx.fillStyle = "#d9d4bd99";
      for (let i = 0; i < state.traffic.length; i++) {
        const car = state.traffic[i];
        ctx.fillRect(left + car.x * scale - 2, top + car.z * scale - 2, 4, 4);
      }
    }
    ctx.save();
    ctx.translate(Math.max(12, Math.min(width - 12, left + state.x * scale)), Math.max(12, Math.min(height - 12, top + state.z * scale)));
    ctx.rotate(state.heading);
    ctx.beginPath();
    ctx.moveTo(0, -12);
    ctx.lineTo(8, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#141611";
    ctx.fillStyle = "#ffd37b";
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
}
