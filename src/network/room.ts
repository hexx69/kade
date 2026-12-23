// Authoritative room for KADE multiplayer. Server owns position; clients send direction only.

export interface SnapshotEntry {
  id: string;
  x: number;
  z: number;
  seq: number;
}

interface Player {
  id: string;
  posX: number;
  posZ: number;
  dirX: number;
  dirZ: number;
  sprint: boolean;
  seq: number;
  lastInputAt: number;
}

const MAX_PLAYERS = 8;
const WALK_SPEED = 1.5;    // m/s
const SPRINT_SPEED = 5.0;  // m/s
const STALE_AFTER = 5.0;   // seconds without input before removal

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export class Room {
  private players = new Map<string, Player>();
  private time = 0;
  private spawnX: number;
  private spawnZ: number;

  constructor(spawnX = 0, spawnZ = 0) {
    this.spawnX = spawnX;
    this.spawnZ = spawnZ;
  }

  join(id: string): boolean {
    if (this.players.size >= MAX_PLAYERS) return false;
    if (this.players.has(id)) return false;
    this.players.set(id, {
      id,
      posX: this.spawnX,
      posZ: this.spawnZ,
      dirX: 0,
      dirZ: 0,
      sprint: false,
      seq: 0,
      lastInputAt: this.time,
    });
    return true;
  }

  leave(id: string): void {
    this.players.delete(id);
  }

  input(id: string, seq: number, x: number, z: number, sprint: boolean): boolean {
    const p = this.players.get(id);
    if (!p) return false;

    // Monotonic sequence prevents replay and reordering
    if (!Number.isSafeInteger(seq) || seq <= p.seq) return false;

    // Directional components must be finite
    if (!finite(x) || !finite(z)) return false;

    p.seq = seq;
    // Clamp to unit range; server never trusts magnitude beyond [-1,1]
    p.dirX = Math.max(-1, Math.min(1, x));
    p.dirZ = Math.max(-1, Math.min(1, z));
    p.sprint = !!sprint;
    p.lastInputAt = this.time;

    return true;
  }

  step(dt: number): void {
    if (!finite(dt) || dt <= 0) return;
    this.time += dt;

    dt=Math.min(.1,dt);

    for (const p of this.players.values()) {
      if (this.time - p.lastInputAt > STALE_AFTER) {
        this.players.delete(p.id);
        continue;
      }

      if (this.time-p.lastInputAt>.35) continue;
      // Normalize direction so diagonal movement doesn't exceed speed
      const len = Math.sqrt(p.dirX * p.dirX + p.dirZ * p.dirZ);
      if (len > 1e-6) {
        const nx = p.dirX / len;
        const nz = p.dirZ / len;
        const speed = p.sprint ? SPRINT_SPEED : WALK_SPEED;
        p.posX = this.spawnX+Math.max(-20,Math.min(20,p.posX-this.spawnX+nx*speed*dt));
        p.posZ = this.spawnZ+Math.max(-2,Math.min(2,p.posZ-this.spawnZ+nz*speed*dt));
      }
    }


  }

  snapshot(): SnapshotEntry[] {
    const out: SnapshotEntry[] = [];
    for (const p of this.players.values()) {
      out.push({ id: p.id, x: p.posX, z: p.posZ, seq: p.seq });
    }
    return out;
  }

  get size(): number {
    return this.players.size;
  }
}
