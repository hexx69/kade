export class RoadGraph {
  readonly cols: number;
  readonly rows: number;
  readonly size: number;
  revision = 0;

  private readonly xs: readonly number[];
  private readonly zs: readonly number[];
  // closed[a * size + b] is true when the edge between a and b is blocked
  private readonly closed: Uint8Array;
  // flattened all-pairs shortest distance cache, row-major by (from * size + to)
  private dist: Float64Array;
  // flattened all-pairs next-hop for path reconstruction
  private nxt: Int32Array;
  private dirty = true;

  constructor(layout: { X: readonly number[]; Z: readonly number[] }) {
    this.xs = layout.X;
    this.zs = layout.Z;
    this.cols = layout.X.length;
    this.rows = layout.Z.length;
    this.size = this.cols * this.rows;
    this.closed = new Uint8Array(this.size * this.size);
    this.dist = new Float64Array(this.size * this.size);
    this.nxt = new Int32Array(this.size * this.size);
  }

  index(i: number, j: number): number {
    if (i < 0 || i >= this.cols || j < 0 || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  open(i: number, j: number): boolean {
    return i >= 0 && i < this.cols && j >= 0 && j < this.rows;
  }

  links(a: number, b: number): boolean {
    if (a < 0 || a >= this.size || b < 0 || b >= this.size) return false;
    if (!this.adjacent(a, b)) return false;
    return !this.closed[a * this.size + b];
  }

  close(a: number, b: number, blocked: boolean): void {
    if (a < 0 || a >= this.size || b < 0 || b >= this.size) return;
    if (!this.adjacent(a, b)) return;
    const val = blocked ? 1 : 0;
    if (this.closed[a * this.size + b] === val && this.closed[b * this.size + a] === val) return;
    this.closed[a * this.size + b] = val;
    this.closed[b * this.size + a] = val;
    this.dirty = true;
    this.revision++;
  }

  distance(a: number, b: number): number {
    if (a < 0 || a >= this.size || b < 0 || b >= this.size) return Infinity;
    if (this.dirty) this.rebuild();
    return this.dist[a * this.size + b];
  }

  route(a: number, b: number): number[] {
    if (a < 0 || a >= this.size || b < 0 || b >= this.size) return [];
    if (this.dirty) this.rebuild();
    if (this.dist[a * this.size + b] === Infinity) return [];
    const path: number[] = [];
    let cur = a;
    while (cur !== b) {
      path.push(cur);
      cur = this.nxt[cur * this.size + b];
    }
    path.push(b);
    return path;
  }

  nearest(x: number, z: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const dx = x - this.xs[i];
        const dz = z - this.zs[j];
        const d = dx * dx + dz * dz;
        if (d < bestD) {
          bestD = d;
          best = j * this.cols + i;
        }
      }
    }
    return best;
  }

  point(id: number): { x: number; z: number } {
    const i = id % this.cols;
    const j = Math.floor(id / this.cols);
    return { x: this.xs[i], z: this.zs[j] };
  }

  private adjacent(a: number, b: number): boolean {
    const ai = a % this.cols;
    const aj = Math.floor(a / this.cols);
    const bi = b % this.cols;
    const bj = Math.floor(b / this.cols);
    const di = Math.abs(ai - bi);
    const dj = Math.abs(aj - bj);
    // 4-connected grid: exactly one axis differs by 1
    return (di === 1 && dj === 0) || (di === 0 && dj === 1);
  }

  private edgeWeight(a: number, b: number): number {
    const ai = a % this.cols;
    const aj = Math.floor(a / this.cols);
    const bi = b % this.cols;
    const bj = Math.floor(b / this.cols);
    const dx = this.xs[ai] - this.xs[bi];
    const dz = this.zs[aj] - this.zs[bj];
    return Math.sqrt(dx * dx + dz * dz);
  }

  private rebuild(): void {
    const n = this.size;
    const d = this.dist;
    const nx = this.nxt;

    // Initialize distances
    for (let i = 0; i < n * n; i++) {
      d[i] = Infinity;
      nx[i] = -1;
    }
    for (let i = 0; i < n; i++) {
      d[i * n + i] = 0;
      nx[i * n + i] = i;
    }

    // Seed edges
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const a = j * this.cols + i;
        // right neighbor
        if (i + 1 < this.cols) {
          const b = a + 1;
          if (!this.closed[a * n + b]) {
            const w = this.edgeWeight(a, b);
            d[a * n + b] = w;
            d[b * n + a] = w;
            nx[a * n + b] = b;
            nx[b * n + a] = a;
          }
        }
        // down neighbor
        if (j + 1 < this.rows) {
          const b = a + this.cols;
          if (!this.closed[a * n + b]) {
            const w = this.edgeWeight(a, b);
            d[a * n + b] = w;
            d[b * n + a] = w;
            nx[a * n + b] = b;
            nx[b * n + a] = a;
          }
        }
      }
    }

    // Floyd-Warshall
    for (let k = 0; k < n; k++) {
      const kn = k * n;
      for (let i = 0; i < n; i++) {
        const in_ = i * n;
        const dik = d[in_ + k];
        if (dik === Infinity) continue;
        for (let j = 0; j < n; j++) {
          const dkj = d[kn + j];
          if (dkj === Infinity) continue;
          const through = dik + dkj;
          if (through < d[in_ + j]) {
            d[in_ + j] = through;
            nx[in_ + j] = nx[in_ + k];
          }
        }
      }
    }

    this.dirty = false;
  }
}

const networks = new WeakMap<object,RoadGraph>();
export function roadsFor(layout:{X:readonly number[],Z:readonly number[]}) {
  let graph = networks.get(layout);
  if (!graph) { graph = new RoadGraph(layout); networks.set(layout,graph); }
  return graph;
}
