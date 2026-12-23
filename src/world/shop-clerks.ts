import { CLERK_MODELS } from "./looks.ts";
import type { Door, Economy } from "./economy.ts";
type Point = { x: number; y: number; z: number };
type ClerkPose = Point & {
  yaw: number;
  gaze: Point | null;
  clip: unknown;
  kind: { clips: Record<string, unknown> };
  play(clip: string, rate?: number): void;
};

type Clerk = {
  door: Door;
  p: ClerkPose;
  homeYaw: number;
  timer: number;
};

// Clerks share the existing crowd meshes and animation atlas.
export class ShopClerks {
  readonly list: Clerk[] = [];

  readonly target: Point;

  constructor(target: Point) { this.target = target; }

  static async create(people: { add(name: string, role: keyof typeof CLERK_MODELS, id: string): Promise<ClerkPose | null> }, economy: Economy, target: Point) {
    const clerks = new ShopClerks(target);
    let index = 0;
    for (const door of economy.doors) {
      if (!door.counter || !door.clerk || (door.shop !== "deli" && door.shop !== "hardware")) continue;
      const role = door.shop === "deli" ? "grocery" : "arms";
      const p = await people.add(CLERK_MODELS[role], role, door.id);
      if (!p) continue;
      const c = door.counter;
      ({x:p.x,y:p.y,z:p.z} = door.clerk);
      p.yaw = Math.atan2(c.fx, c.fz);
      p.play("idle_1", .92 + (index % 3) * .06);
      clerks.list.push({ door, p, homeYaw: p.yaw, timer: 4 + index++ % 5 });
    }
    return clerks;
  }

  step(dt: number, hour: number, economy: Economy, wanted: number) {
    const target = this.target;
    for (const clerk of this.list) {
      const p = clerk.p, dx = target.x - p.x, dz = target.z - p.z;
      const near = dx * dx + dz * dz < 25 && Math.abs(target.y - p.y) < 2;
      const available = economy.open(clerk.door.shop, hour) && !wanted;
      p.gaze = near && available ? target : null;
      const yaw = near ? Math.atan2(dx, dz) : clerk.homeYaw;
      const delta = Math.atan2(Math.sin(yaw - p.yaw), Math.cos(yaw - p.yaw));
      p.yaw += delta * Math.min(1, dt * 2);
      if (near && !available) {
        p.play(wanted && p.kind.clips.idle_watch ? "idle_watch" : "idle_1");
        continue;
      }
      clerk.timer -= dt;
      if (clerk.timer <= 0) {
        const clip = p.clip === p.kind.clips.idle_1 ? "idle_shift_weight" : "idle_1";
        p.play(p.kind.clips[clip] ? clip : "idle_1");
        clerk.timer = 7 + (clerk.door.x * clerk.door.x % 4);
      }
    }
  }
}
