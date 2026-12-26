import views from "./data/menu-views.json" with { type: "json" };
import type { V } from "./physics.ts";

/** Select a composed view once when the menu opens. The saved play camera stays where the player left it. */
export function menuView(position: V) {
  let view = views[0], nearest = Infinity;
  for (const candidate of views) {
    const [x, y, z] = candidate.near;
    const distance = (position.x - x) ** 2 + (position.y - y) ** 2 + (position.z - z) ** 2;
    if (distance < nearest) { view = candidate; nearest = distance; }
  }
  return view;
}
