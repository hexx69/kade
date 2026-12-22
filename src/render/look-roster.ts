import { BONE, FLAG, I, MAX_DYNAMIC } from "../shared/contract.ts";

const CAPACITY = Math.floor(MAX_DYNAMIC / BONE.COUNT);
const TABLE_SIZE = 2 ** Math.ceil(Math.log2(CAPACITY * 2));
const LOOK_COUNT = 256;
const NEIGHBOR_RANGE_SQ = 25 * 25;
const hash = (value: number): number => {
  let n = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
};

interface Seen {
  keys: Uint32Array;
  requested: Uint8Array;
  chosen: Uint8Array;
}
const seen = (): Seen => ({
  keys: new Uint32Array(TABLE_SIZE),
  requested: new Uint8Array(TABLE_SIZE),
  chosen: new Uint8Array(TABLE_SIZE),
});

function find(table: Seen, entity: number): number {
  let slot = hash(entity) & (TABLE_SIZE - 1);
  while (table.keys[slot] && table.keys[slot] !== entity) slot = (slot + 1) & (TABLE_SIZE - 1);
  return slot;
}

/** Preserves a ready recipe for each continuously published person. The sim reuses vacant entity slots. */
export class LookRoster {
  readonly base = new Uint32Array(CAPACITY);
  readonly chosen = new Uint8Array(CAPACITY);
  readonly ready = new Uint8Array(LOOK_COUNT);
  readonly declared = new Uint8Array(LOOK_COUNT);
  count = 0;
  private readonly eligible = new Uint8Array(4 * LOOK_COUNT);
  private readonly lengths = new Uint8Array(4);

  rebuild(): void {
    this.lengths.fill(0);
    for (let era = 1; era <= FLAG.ERA_MASK; era++) {
      for (let id = 2; id < LOOK_COUNT; id++) {
        if (this.ready[id] & era) this.eligible[era * LOOK_COUNT + this.lengths[era]++] = id;
      }
    }
  }
  private readonly requested = new Uint8Array(CAPACITY);
  private readonly era = new Uint8Array(CAPACITY);
  private readonly entity = new Uint32Array(CAPACITY);
  private readonly first = new Int16Array(LOOK_COUNT);
  private readonly next = new Int16Array(CAPACITY);
  private previous = seen();
  private current = seen();

  begin(): void {
    this.count = 0;
    this.current.keys.fill(0);
    this.first.fill(-1);
  }

  add(base: number, entity: number, requested: number, flags: number): void {
    const at = this.count++;
    this.base[at] = base;
    this.entity[at] = entity;
    this.requested[at] = requested;
    this.era[at] = flags & FLAG.ERA_MASK;
    this.chosen[at] = 0;
  }

  private occupy(at: number, look: number): void {
    this.chosen[at] = look;
    this.next[at] = this.first[look];
    this.first[look] = at;
  }

  private nearest(at: number, look: number, words: Float32Array): number {
    const pos = this.base[at] + I.POS;
    let distance = NEIGHBOR_RANGE_SQ;
    for (let other = this.first[look]; other >= 0; other = this.next[other]) {
      const target = this.base[other] + I.POS;
      const x = words[pos] - words[target];
      const z = words[pos + 2] - words[target + 2];
      distance = Math.min(distance, x*x + z*z);
    }
    return distance;
  }

  resolve(words: Float32Array): void {
    for (let at = 0; at < this.count; at++) {
      const entity = this.entity[at];
      const slot = find(this.previous, entity);
      const look = this.previous.chosen[slot];
      if (this.previous.keys[slot] === entity && this.previous.requested[slot] === this.requested[at]
          && (this.ready[look] & this.era[at])) this.occupy(at, look);
    }

    for (let at = 0; at < this.count; at++) {
      const request = this.requested[at];
      const era = this.era[at];
      if (!this.chosen[at]) {
        if (request === 1) {
          if (this.ready[1] & era) this.occupy(at, 1);
        } else if (request > 1 && (!(this.declared[request] & era) || (this.ready[request] & era))) {
          const count = this.lengths[era];
          const start = count ? hash(this.entity[at] ^ Math.imul(request, 0x9e3779b1)) % count : 0;
          let best = 0;
          let bestDistance = -1;
          for (let step = -1; step < count; step++) {
            const candidate = step < 0 ? request : this.eligible[era * LOOK_COUNT + (start + step) % count];
            if (!(this.ready[candidate] & era)) continue;
            const distance = this.nearest(at, candidate, words);
            if (distance > bestDistance) {
              best = candidate;
              bestDistance = distance;
            }
            if (distance >= NEIGHBOR_RANGE_SQ) break;
          }
          if (best) this.occupy(at, best);
        }
      }
      const slot = find(this.current, this.entity[at]);
      this.current.keys[slot] = this.entity[at];
      this.current.requested[slot] = request;
      this.current.chosen[slot] = this.chosen[at];
    }

    const old = this.previous;
    this.previous = this.current;
    this.current = old;
  }
}
