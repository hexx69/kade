// Coordinates are metres, with north at negative Z, as in src/ui/district.ts.
const mapIcons = { Garage: 'garage', Shops: 'bag', Objectives: 'diamond', 'Your car': 'car', Places: 'pin' };
const driveways = ['Dock Avenue', 'Mercy Avenue', 'Orchard Avenue', 'Foundry Avenue'];
const crossStreets = ['Pike Street', 'Tallow Street', 'Waterfront Drive'];
const home = { x: -71, z: 0 };
const deli = atlas.buildings.find(({ id, dir, rect }) => id === 'orchard-deli' && dir === 'n' && rect[0] < home.x && rect[1] > 0);
const garage = atlas.blocks.find(block => block.kind === 'G').yard;
const mapPlaces = [
  { name: 'Garage', kind: 'Garage', x: (garage.x0 + garage.x1) / 2, z: garage.z1 },
  { name: 'Lucky 9 Deli', kind: 'Shops', x: (deli.rect[0] + deli.rect[2]) / 2, z: deli.rect[1] - 3 },
  { name: 'After hours', kind: 'Objectives', x: 93, z: 0 },
  { name: 'Your car', kind: 'Your car', x: -45, z: 77.4 },
  { name: 'Park', kind: 'Places', x: 3, z: -40 },
];
const mapFilters = new Set(Object.keys(mapIcons));
let waypoint = mapPlaces[0];

function cityInk(full) {
  const { W, D, quay, X, Z } = atlas;
  const blocks = atlas.blocks.map(b => {
    const w = b.x1 - b.x0, d = b.z1 - b.z0;
    if (b.kind !== 'P') return `<rect class="map-block" x="${b.x0}" y="${b.z0}" width="${w}" height="${d}" rx="3.6"/>`;
    const cx = b.x0 + w / 2 + 4, cz = b.z0 + d / 2 + 1;
    const lake = factor => Array.from({ length: 72 }, (_, index) => {
      const t = index / 72 * 2 * Math.PI;
      const r = factor * (1 + .16 * Math.sin(2 * t + 1) + .09 * Math.sin(3 * t + 4) + .05 * Math.sin(5 * t));
      return `${cx + 25 * r * Math.cos(t)},${cz + 13.5 * r * Math.sin(t)}`;
    }).join(' ');
    return `<rect class="map-block map-park" x="${b.x0}" y="${b.z0}" width="${w}" height="${d}" rx="3.6"/>
      <polygon class="map-water" points="${lake(1)}"/><polygon class="map-trail" points="${lake(1.19)}"/>`;
  }).join('');
  const buildings = atlas.buildings.map(({ rect: [x, z, right, bottom] }) =>
    `<rect class="map-building" x="${x}" y="${z}" width="${right - x}" height="${bottom - z}" rx=".5"/>`).join('');
  const labels = full ? `
    ${Z.map((z, i) => `<text class="map-label" x="-99" y="${z + 1.5}" text-anchor="middle">${crossStreets[i]}</text>`).join('')}
    ${X.map((x, i) => `<text class="map-label" x="${x}" y="-24" text-anchor="middle" transform="rotate(-90 ${x} -24)">${driveways[i]}</text>`).join('')}
    <text class="map-water-label" text-anchor="middle" x="87" y="${quay + 22}">East River</text>
    <text class="map-label" text-anchor="middle" x="40" y="${quay - 4}">Waterfront Promenade</text>` : '';
  return `<rect class="map-land" x="-3000" y="-3000" width="6000" height="6000"/>
    <rect class="map-water" x="-3000" y="${quay}" width="6000" height="3000"/>
    ${[5, 13, 28, 35].map((n, i) => `<path class="water-line" opacity="${.7 - i * .14}" d="M-2500 ${quay+n}h5000"/>`).join('')}
    <rect class="map-road" x="${-W/2}" y="${-D/2}" width="${W}" height="${D + 13.2}"/>
    ${X.map(x => `<path class="map-road-center" d="M${x} ${-D/2}V${D/2}"/>`).join('')}
    ${Z.map(z => `<path class="map-road-center" d="M${-W/2} ${z}H${W/2}"/>`).join('')}
    ${blocks}${buildings}${labels}`;
}

function miniMap(x, z, heading, driving = false) {
  const w = driving ? 145 : 101, h = w / 1.69;
  return `<svg class="mini-map" aria-hidden="true" viewBox="${x - w / 2} ${z - h / 2} ${w} ${h}">
    ${cityInk(false)}<path class="map-player" transform="translate(${x} ${z}) rotate(${heading})" d="M0 -4.8 3.5 3.5 0 2.3 -3.5 3.5Z"/>
    <text x="${x+w/2-8}" y="${z-h/2+8}" fill="white" font-size="5">N</text></svg>`;
}

const mapDistance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

function roadSnaps(point) {
  return [true, false].map(alongX => {
    const tracks = alongX ? atlas.Z : atlas.X, bends = alongX ? atlas.X : atlas.Z;
    const cross = alongX ? point.z : point.x;
    const along = alongX ? point.x : point.z;
    const track = tracks.reduce((best, lane) => Math.abs(lane - cross) < Math.abs(best - cross) ? lane : best);
    const snapped = Math.min(bends.at(-1), Math.max(bends[0], along));
    const j = Math.max(1, bends.findIndex(lane => lane >= snapped));
    const onTrack = n => alongX ? { x: n, z: track } : { x: track, z: n };
    return { alongX, track, point: onTrack(snapped), ends: [onTrack(bends[j - 1]), onTrack(bends[j])] };
  }).sort((a, b) => mapDistance(a.point, point) - mapDistance(b.point, point));
}

function routeTo(end) {
  // Same connected-road model as streetRoute in district.ts.
  const a = roadSnaps(home)[0], b = roadSnaps(end)[0];
  const candidates = a.ends.flatMap(p => b.ends.map(q => [home, a.point, p, { x: q.x, z: p.z }, q, b.point, end]));
  if (a.alongX === b.alongX && a.track === b.track) candidates.push([home, a.point, b.point, end]);
  const cost = path => path.slice(1).reduce((sum, p, i) => sum + mapDistance(p, path[i]), 0);
  const path = candidates.reduce((best, p) => cost(p) < cost(best) ? p : best);
  return { metres: Math.round(cost(path)), points: path.map(p => `${p.x},${p.z}`).join(' ') };
}

function mountMap() {
  const board = document.querySelector('.map-board');
  const routeLayer = board.querySelector('.map-route-layer'), placesLayer = board.querySelector('.map-place-layer');
  const status = document.querySelector('.map-status [role=status]');
  const clear = document.querySelector('[data-map-command=clear]');
  const scaleBar = document.querySelector('.map-scale');
  let x = -37, z = 10, zoom = 1, unitsPerPixel = 1, drag;
  function frame() {
    const { width, height } = board.getBoundingClientRect();
    unitsPerPixel = Math.max(448 / width, 255 / height) / zoom;
    const w = width * unitsPerPixel, h = height * unitsPerPixel;
    board.setAttribute('viewBox', `${x-w/2} ${z-h/2} ${w} ${h}`);
    const metres = zoom >= 2 ? 25 : 50;
    scaleBar.textContent = metres + ' m';
    scaleBar.style.width = metres / unitsPerPixel + 'px';
  }
  function paintRoute() {
    if (!waypoint) {
      routeLayer.replaceChildren();
      status.textContent = 'No waypoint';
      clear.disabled = true;
      return;
    }
    const route = routeTo(waypoint);
    routeLayer.innerHTML = `<polyline class="route-shadow" points="${route.points}"/><polyline class="route-line" points="${route.points}"/>
      <circle class="map-pin" cx="${waypoint.x}" cy="${waypoint.z}" r="2.3"/>`;
    status.textContent = `${waypoint.name} · ${route.metres} m`;
    clear.disabled = false;
  }
  function paintPlaces() {
    placesLayer.innerHTML = mapPlaces.map((p, index) => mapFilters.has(p.kind) ? `
      <g transform="translate(${p.x} ${p.z})" class="map-place" role="button" tabindex="0" data-place="${index}" aria-label="Route to ${p.name}">
        <title>${p.name}</title><circle r="5.9"/><svg x="-3.8" y="-3.8" width="7.6" height="7.6" viewBox="0 0 24 24" class="icon" aria-hidden="true">${iconPaths[mapIcons[p.kind]]}</svg></g>` : '').join('');
  }
  function setPoint(point) { waypoint = point; paintRoute(); }
  function cursorPoint(event) {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(board.getScreenCTM().inverse());
    return { ...roadSnaps({ x: point.x, z: point.y })[0].point, name: 'Waypoint' };
  }
  function scale(by) { zoom = Math.min(4, Math.max(.7, zoom * by)); frame(); }
  board.addEventListener('wheel', event => {
    event.preventDefault();
    scale(event.deltaY > 0 ? .86 : 1.16);
  }, { passive: false });
  board.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('[data-place]')) return;
    drag = { x: event.clientX, y: event.clientY, startX: x, startZ: z, moved: false };
    board.setPointerCapture(event.pointerId);
  });
  board.addEventListener('pointermove', event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dz = event.clientY - drag.y;
    if (Math.hypot(dx, dz) > 4) drag.moved = true;
    if (!drag.moved) return;
    x = drag.startX - dx * unitsPerPixel;
    z = drag.startZ - dz * unitsPerPixel;
    frame();
  });
  board.addEventListener('pointerup', event => {
    if (drag && !drag.moved) setPoint(cursorPoint(event));
    drag = undefined;
  });
  board.addEventListener('pointercancel', () => { drag = undefined; });
  board.addEventListener('click', event => {
    const place = event.target.closest('[data-place]');
    if (place) setPoint(mapPlaces[+place.dataset.place]);
  });
  board.addEventListener('keydown', event => {
    const place = event.target.closest('[data-place]');
    const key = event.key;
    if (key === 'Enter' || key === ' ') {
      event.preventDefault();
      setPoint(place ? mapPlaces[+place.dataset.place] : { ...roadSnaps({ x, z })[0].point, name: 'Waypoint' });
      return;
    }
    const shifts = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (!(key in shifts)) return;
    event.preventDefault();
    x += shifts[key][0] * 13 / zoom;
    z += shifts[key][1] * 13 / zoom;
    frame();
  });
  document.querySelectorAll('[data-map-kind]').forEach(button => button.addEventListener('click', () => {
    const kind = button.dataset.mapKind;
    if (mapFilters.has(kind)) mapFilters.delete(kind); else mapFilters.add(kind);
    button.setAttribute('aria-pressed', mapFilters.has(kind));
    paintPlaces();
  }));
  const commands = { in: () => scale(1.25), out: () => scale(.8), center: () => { x = -37; z = 10; zoom = 1; frame(); }, clear: () => setPoint(null) };
  document.querySelectorAll('[data-map-command]').forEach(button => button.addEventListener('click', commands[button.dataset.mapCommand]));
  paintPlaces();
  paintRoute();
  frame();
  window.addEventListener('resize', frame, { signal: viewSignal });
}
