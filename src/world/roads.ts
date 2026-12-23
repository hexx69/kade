type Grid = { X: readonly number[]; Z: readonly number[] };
type RoadPoint = { x: number; z: number; y?: number; layer?: number };
type RoadLink = { from: number; to: number; ramp?: boolean; length?: number };
type Network = { nodes: readonly RoadPoint[]; edges: readonly RoadLink[] };
type Edge = { to: number; length: number; blocked: boolean };

export class RoadGraph {
  readonly cols: number;
  readonly rows: number;
  readonly size: number;
  revision = 0;
  private readonly nodes: readonly RoadPoint[];
  private readonly outgoing: Edge[][];
  private readonly costs: Float64Array;
  private readonly scores: Float64Array;
  private readonly previous: Int32Array;
  private readonly heap: number[] = [];
  private readonly slots: Int32Array;

  constructor(layout: Grid | Network) {
    this.cols = "X" in layout ? layout.X.length : 0;
    this.rows = "Z" in layout ? layout.Z.length : 0;
    this.nodes = "nodes" in layout ? layout.nodes.map(point => ({ ...point }))
      : layout.Z.flatMap(z => layout.X.map(x => ({ x, z })));
    this.size = this.nodes.length;
    this.outgoing = this.nodes.map(() => []);
    this.costs = new Float64Array(this.size);
    this.scores = new Float64Array(this.size);
    this.previous = new Int32Array(this.size);
    this.slots = new Int32Array(this.size);
    if ("edges" in layout) {
      for (const edge of layout.edges) this.add(edge);
    } else {
      for (let j = 0; j < this.rows; j++) for (let i = 0; i < this.cols; i++) {
        const from = this.index(i, j);
        if (i + 1 < this.cols) this.connect(from, from + 1);
        if (j + 1 < this.rows) this.connect(from, from + this.cols);
      }
    }
  }

  private connect(from: number, to: number) {
    this.add({ from, to });
    this.add({ from: to, to: from });
  }

  private add({ from, to, ramp, length }: RoadLink) {
    if (!this.valid(from) || !this.valid(to) || from === to || this.edge(from, to))
      throw new Error("Invalid or duplicate road link");
    if ((this.nodes[from].layer ?? 0) !== (this.nodes[to].layer ?? 0) && !ramp)
      throw new Error("A road linking two layers needs an explicit ramp");
    const direct = this.direct(from, to);
    const metres = length ?? direct;
    if (!Number.isFinite(metres) || metres < direct)
      throw new Error("Road length must cover the distance between its endpoints");
    this.outgoing[from].push({ to, length: metres, blocked: false });
  }

  private valid(id: number) { return Number.isInteger(id) && id >= 0 && id < this.size; }
  private edge(from: number, to: number) {
    const edges = this.outgoing[from];
    if (!edges) return;
    for (const edge of edges) if (edge.to === to) return edge;
  }

  index(i: number, j: number): number {
    return this.open(i, j) ? j * this.cols + i : -1;
  }

  open(i: number, j: number): boolean {
    return Number.isInteger(i) && Number.isInteger(j) && i >= 0 && i < this.cols && j >= 0 && j < this.rows;
  }

  links(from: number, to: number): boolean {
    return this.edge(from, to)?.blocked === false;
  }

  close(from: number, to: number, blocked: boolean): void {
    const a = this.setBlocked(from, to, blocked);
    const b = this.setBlocked(to, from, blocked);
    if (a || b) this.revision++;
  }

  closeDirection(from: number, to: number, blocked: boolean): void {
    if (this.setBlocked(from, to, blocked)) this.revision++;
  }

  private setBlocked(from: number, to: number, blocked: boolean) {
    const edge = this.edge(from, to);
    if (!edge || edge.blocked === blocked) return false;
    edge.blocked = blocked;
    return true;
  }

  distance(from: number, to: number): number { return this.search(from, to); }

  route(from: number, to: number): number[] {
    if (this.search(from, to) === Infinity) return [];
    const path = [to];
    for (let id = to; id !== from;) {
      id = this.previous[id];
      path.push(id);
    }
    return path.reverse();
  }

  nearest(x: number, z: number, y = 0, layer?: number): number {
    let best = -1, distance = Infinity;
    for (let id = 0; id < this.size; id++) {
      const point = this.nodes[id];
      if (layer !== undefined && (point.layer ?? 0) !== layer) continue;
      const d = (point.x - x) ** 2 + (point.z - z) ** 2 + ((point.y ?? 0) - y) ** 2;
      if (d < distance) { best = id; distance = d; }
    }
    return best;
  }

  point(id: number): Readonly<RoadPoint> { return this.nodes[id]; }

  snap(point: RoadPoint) {
    let best, bestDistance = Infinity;
    for (let from = 0; from < this.size; from++) {
      const a = this.nodes[from];
      for (const { to, blocked } of this.outgoing[from]) {
        if (blocked) continue;
        const b = this.nodes[to];
        if (point.layer !== undefined && point.layer !== (a.layer ?? 0) && point.layer !== (b.layer ?? 0)) continue;
        const dx = b.x - a.x, dz = b.z - a.z, y = a.y ?? 0, dy = (b.y ?? 0) - y;
        const length2 = dx * dx + dz * dz + dy * dy;
        const t = length2 ? Math.max(0, Math.min(1,
          ((point.x - a.x) * dx + (point.z - a.z) * dz + ((point.y ?? 0) - y) * dy) / length2)) : 0;
        const x = a.x + dx * t, z = a.z + dz * t, height = y + dy * t;
        const distance = (point.x - x) ** 2 + (point.z - z) ** 2 + ((point.y ?? 0) - height) ** 2;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = { from, to, t, point: { x, z, y: height } };
        }
      }
    }
    return best;
  }

  private direct(from: number, to: number) {
    const a = this.nodes[from], b = this.nodes[to];
    return Math.hypot(a.x - b.x, a.z - b.z, (a.y ?? 0) - (b.y ?? 0));
  }

  private search(from: number, to: number): number {
    if (!this.valid(from) || !this.valid(to)) return Infinity;
    if (from === to) return 0;
    this.costs.fill(Infinity);
    this.slots.fill(-1);
    this.heap.length = 0;
    this.costs[from] = 0;
    this.scores[from] = this.direct(from, to);
    this.queue(from);
    while (this.heap.length) {
      const id = this.take();
      if (id === to) return this.costs[id];
      for (const edge of this.outgoing[id]) {
        if (edge.blocked) continue;
        const cost = this.costs[id] + edge.length;
        if (cost >= this.costs[edge.to]) continue;
        this.costs[edge.to] = cost;
        this.previous[edge.to] = id;
        this.scores[edge.to] = cost + this.direct(edge.to, to);
        this.queue(edge.to);
      }
    }
    return Infinity;
  }

  private before(a: number, b: number) {
    return this.scores[a] < this.scores[b] || (this.scores[a] === this.scores[b] && a < b);
  }

  private queue(id: number) {
    let i = this.slots[id];
    if (i < 0) {
      i = this.heap.length;
      this.heap.push(id);
    }
    while (i > 0) {
      const p = (i - 1) >> 1, parent = this.heap[p];
      if (!this.before(id, parent)) break;
      this.heap[i] = parent;
      this.slots[parent] = i;
      i = p;
    }
    this.heap[i] = id;
    this.slots[id] = i;
  }

  private take() {
    const top = this.heap[0], last = this.heap.pop()!;
    this.slots[top] = -1;
    const count = this.heap.length;
    if (!count) return top;
    let i = 0;
    while (i * 2 + 1 < count) {
      const left = i * 2 + 1, right = left + 1;
      const child = right < count && this.before(this.heap[right], this.heap[left]) ? right : left;
      const next = this.heap[child];
      if (!this.before(next, last)) break;
      this.heap[i] = next;
      this.slots[next] = i;
      i = child;
    }
    this.heap[i] = last;
    this.slots[last] = i;
    return top;
  }
}

const networks = new WeakMap<object, RoadGraph>();
export function roadsFor(layout: Grid | Network) {
  let graph = networks.get(layout);
  if (!graph) {
    graph = new RoadGraph(layout);
    networks.set(layout, graph);
  }
  return graph;
}
