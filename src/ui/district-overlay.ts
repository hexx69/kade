import { createDistrict } from "./district.ts";
import type { DistrictData, DistrictPoint } from "./district.ts";
import type { DistrictSurface, WalkNetwork } from "./district-surface.ts";
import type { CityLayout, MapFrame, MapPoint } from "./map.ts";

export interface DistrictExplore {
  surface: DistrictSurface;
  network: WalkNetwork;
}
export function createDistrictOverlay(
  host: HTMLElement, lay: CityLayout, close: () => void, motion: () => boolean, explore?: DistrictExplore,
) {
  const legacy = explore ? undefined : createDistrict(host, lay, close);
  const sheet = legacy?.element ?? document.createElement("section");
  if (!legacy) {
    sheet.className = "kade-district kade-extra";
    sheet.hidden = true;
    sheet.innerHTML = '<header><h2>District map</h2><button data-close>Close</button></header>';
    sheet.querySelector<HTMLButtonElement>("[data-close]")!.onclick = close;
    host.append(sheet);
  }
  sheet.classList.add("kade-district-atlas");
  const heading = sheet.querySelector("h2")!;
  const closeButton = sheet.querySelector<HTMLButtonElement>("[data-close]")!;
  const flat = document.createElement("button");
  flat.type = "button";
  flat.textContent = "Flat map";
  flat.setAttribute("aria-pressed", "false");
  const actions = document.createElement("div");
  actions.className = "district-header-actions";
  closeButton.before(actions);
  actions.append(flat, closeButton);
  const legacyBody = sheet.querySelector<HTMLElement>(".kade-map-body");
  const body = document.createElement("div");
  body.className = "kade-map-body";
  body.hidden = true;
  body.innerHTML = `<div class="kade-map-chart"></div><aside><h3 data-place>District map</h3>
    <p class="district-caption">Tap or click to set a waypoint. Drag to pan. Shift-drag to rotate.</p>
    <div class="kade-actions">
      <button data-zoom="1.25" aria-label="Zoom in">+</button><button data-zoom=".8" aria-label="Zoom out">−</button>
      <button data-rotate="-.26" aria-label="Rotate left">↶</button><button data-rotate=".26" aria-label="Rotate right">↷</button>
    </div>
    <div class="kade-actions"><button data-centre>Centre</button><button data-tilt aria-pressed="false">Overhead</button></div>
    <button data-clear>Clear waypoint</button><p data-map-status role="status"></p>
    <h3>Places</h3><div data-places></div>
    ${explore ? '<p class="district-source"><a href="/credits.html#water-street" target="_blank" rel="noopener">NYC Open Data</a></p>' : ""}</aside>`;
  sheet.append(body);
  const chart = body.querySelector<HTMLElement>(".kade-map-chart")!;
  const status = body.querySelector<HTMLElement>("[data-map-status]")!;
  const tilt = body.querySelector<HTMLButtonElement>("[data-tilt]")!;
  let data: DistrictData = {}, frame: MapFrame | undefined, marker: MapPoint | undefined, mission: DistrictPoint | undefined;
  let path: readonly MapPoint[] = [], lastRouteX = Infinity, lastRouteZ = Infinity;
  let atlas: ReturnType<typeof import("./district-atlas.ts")["createAtlas"]> | undefined;
  let showing = false, flatMode = false, overhead = false, failed = false;
  let create: Promise<void> | undefined;

  function route() {
    if (!explore || !marker || !frame) return [];
    lastRouteX = frame.x;
    lastRouteZ = frame.z;
    return explore.network.route(frame, marker);
  }
  function mark(point?: MapPoint) {
    if (legacy) {
      legacy.mark(point);
      status.textContent = point ? (legacy.route.length ? "Waypoint set" : "Waypoint set · No street route") : "Waypoint cleared";
    } else {
      const next = point && explore?.network.snap(point);
      if (point && (!next || Math.hypot(point.x - next.x, point.z - next.z) > 32)) {
        status.textContent = "Choose a point near a walking route.";
        return;
      }
      marker = next;
      path = route();
      status.textContent = marker ? (path.length ? "Walking route marked" : "No walking route") : "Waypoint cleared";
    }
    atlas?.request();
  }
  async function show() {
    sheet.hidden = false;
    flat.setAttribute("aria-pressed", String(flatMode));
    if (flatMode && legacy) {
      atlas?.close();
      body.hidden = true;
      legacyBody!.hidden = false;
      legacy.open();
      return;
    }
    if (legacyBody) legacyBody.hidden = true;
    body.hidden = false;
    if (!atlas) {
      status.textContent = "Loading district map…";
      closeButton.focus({ preventScroll: true });
      create ??= Promise.all([import("./district-atlas.ts"), import("./district-surface.ts")]).then(([view, source]) => {
        const surface = explore?.surface ?? source.storySurface(lay, data);
        body.querySelector("[data-place]")!.textContent = surface.name;
        atlas = view.createAtlas({ chart, tools: body.querySelector<HTMLElement>("[data-places]")!, surface, motion,
          mark, state: () => ({ frame, marker: legacy?.point ?? marker, route: legacy?.route ?? path, mission }),
        });
      });
      try { await create; }
      catch (error) {
        console.warn("District atlas unavailable", error);
        if (!showing) return;
        failed = true;
        if (legacy) { flatMode = true; flat.disabled = true; void show(); }
        else { status.textContent = "District map unavailable"; flat.disabled = true; }
        return;
      }
      if (!showing || (flatMode && legacy)) return;
      status.textContent = "";
    }
    atlas?.open(flatMode || overhead);
    atlas?.focus();
  }

  flat.onclick = () => {
    if (failed) return;
    flatMode = !flatMode;
    if (legacy) void show();
    else {
      flat.setAttribute("aria-pressed", String(flatMode));
      tilt.disabled = flatMode;
      atlas?.tilt(flatMode || overhead);
    }
  };
  tilt.onclick = () => {
    overhead = !overhead;
    tilt.setAttribute("aria-pressed", String(overhead));
    atlas?.tilt(overhead);
  };
  body.querySelector<HTMLButtonElement>("[data-clear]")!.onclick = () => mark();
  body.querySelector<HTMLButtonElement>("[data-centre]")!.onclick = () => atlas?.center();
  for (const button of body.querySelectorAll<HTMLButtonElement>("[data-rotate]")) {
    button.onclick = () => atlas?.rotate(Number(button.dataset.rotate));
  }
  for (const button of body.querySelectorAll<HTMLButtonElement>("[data-zoom]")) {
    button.onclick = () => atlas?.magnify(Number(button.dataset.zoom));
  }

  return {
    element: sheet,
    mission(target?: MapPoint, arms = false) {
      legacy?.mission(target, arms);
      mission = target ? { ...target, id: arms ? "arms" : "pickup", kind: "mission", label: arms ? "Harbor Arms" : "Night pickup" } : undefined;
      atlas?.request();
    },
    data(value: DistrictData) {
      data = value;
      legacy?.data(value);
      atlas?.dispose();
      atlas = undefined;
      create = undefined;
      if (showing) void show();
    },
    open() { showing = true; heading.textContent = explore ? "Water Street" : "District map"; void show(); },
    close() { showing = false; atlas?.close(); legacy?.close(); sheet.hidden = true; },
    dispose() { showing = false; atlas?.dispose(); sheet.remove(); },
    refresh(state: MapFrame) {
      frame = state;
      legacy?.refresh(state);
      if (explore && marker && Math.hypot(state.x - lastRouteX, state.z - lastRouteZ) > 4) path = route();
    },
    get route() { return legacy?.route ?? path; },
  };
}
