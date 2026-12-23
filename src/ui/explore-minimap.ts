import type { DistrictSurface, Ring } from "./district-surface.ts";
import type { MapFrame, MapPoint } from "./map.ts";

export function createExploreMinimap(canvas: HTMLCanvasElement, surface: DistrictSurface) {
  canvas.setAttribute("aria-label", "Nearby Water Street paths");
  const width = canvas.width = 480, height = canvas.height = 304;
  const ctx = canvas.getContext("2d");
  function outline(path: Path2D, ring: Ring) {
    path.moveTo(...ring[0]);
    for (let i = 1; i < ring.length; i++) path.lineTo(...ring[i]);
    path.closePath();
  }
  const land = new Path2D(), roads = new Path2D(), blocks = new Path2D();
  outline(land, surface.land);
  for (const street of surface.streets) for (const ring of street.rings) outline(roads, ring);
  for (const building of surface.buildings) for (const ring of building.rings) outline(blocks, ring);
  const arrow = new Path2D("M0 -15 L9 9 L0 5 L-9 9 Z");
  return (state: MapFrame, route: readonly MapPoint[], colour: string) => {
    if (!ctx) return;
    ctx.fillStyle = "#20394a";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height * .56);
    ctx.rotate(-state.heading);
    ctx.scale(3.4, 3.4);
    ctx.translate(-state.x, -state.z);
    ctx.fillStyle = "#293739"; ctx.fill(land);
    ctx.fillStyle = "#48515a"; ctx.fill(roads);
    ctx.fillStyle = "#151c23"; ctx.fill(blocks, "evenodd");
    if (route.length > 1) {
      ctx.beginPath();
      ctx.moveTo(route[0].x, route[0].z);
      for (let i = 1; i < route.length; i++) ctx.lineTo(route[i].x, route[i].z);
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = colour;
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(width / 2, height * .56);
    ctx.fillStyle = "#8ce7ff";
    ctx.fill(arrow);
    ctx.restore();
  };
}
