export const ECONOMY = {
  startingCash: 120, drops: 48, dropSeconds: 90, nearCash: 1.35,
  price: { food: 8, coffee: 3, bread: 5, meal: 15, haircut: 20, wash: 12, book: 11, repair: 75, bat: 26, bottle: 3, ammo: 18, shells: 15, rifleAmmo: 24, smgAmmo: 22, armour: 45, knife: 16, pistol: 30, smg: 65, shotgun: 75, rifle: 95, drink: 7 },
  shops: {
    deli: [7, 23, ["food", "coffee"]], bakery: [6, 17, ["bread", "coffee"]],
    diner: [0, 24, ["coffee", "meal"]], barber: [9, 18, ["haircut"]],
    laundry: [7, 22, ["wash"]], bookshop: [10, 19, ["book"]],
    hardware: [0, 24, ["armour","ammo","rifleAmmo","shells","smgAmmo","pistol","smg","shotgun","rifle","knife","bat","bottle"]], bar: [17, 2, ["drink"]],
  },
} as const;
export type Item = keyof typeof ECONOMY.price;
export type Shop = keyof typeof ECONOMY.shops;
export interface BuildingShop {
  shop: string;
  doors: readonly { kind: string; position: readonly [number, number, number] }[];
}
export interface Door {
  id: string; shop: Shop; x: number; y: number; z: number;
  counter?: { x: number; y: number; z: number; fx: number; fz: number };
  clerk?: { x: number; y: number; z: number };
}
const activeDrops = () => Array.from({ length: ECONOMY.drops }, () => ({ amount: 0, time: 0, x: 0, y: 0, z: 0 }));

export class Economy {
  readonly state = { cash: ECONOMY.startingCash as number, time: 0, drops: activeDrops() };
  readonly doors: Door[] = [];

  building(id: string, metadata: BuildingShop, x: number, y: number, z: number, yaw: number, scale = 1,
    layout?: { door: number; service: readonly [number, number, number]; clerk?: readonly [number, number, number] }) {
    if (!Object.hasOwn(ECONOMY.shops, metadata.shop)) return;
    const shop = metadata.shop as Shop, c = Math.cos(yaw), s = Math.sin(yaw);
    for (let i = 0; i < metadata.doors.length; i++) {
      const door = metadata.doors[i];
      if (door.kind !== "shop") continue;
      const [u, h, v] = door.position;
      if (layout && i !== layout.door) continue;
      const row: Door = { id: id + "/" + i, shop, x: x + scale * (u * c + v * s), y: y + scale * h, z: z + scale * (v * c - u * s) };
      if (layout) {
        const [a, b, d] = layout.service;
        row.counter = {x:x + scale*(a*c+d*s), y:y + scale*b, z:z + scale*(d*c-a*s), fx:s, fz:c};
        if (layout.clerk) {
          const [a,b,d] = layout.clerk;
          row.clerk = {x:x + scale*(a*c+d*s), y:y + scale*b, z:z + scale*(d*c-a*s)};
        }
      }
      this.doors.push(row);
    }
  }

  open(shop: Shop, time: number) {
    const [open, close] = ECONOMY.shops[shop], h = (time % 24 + 24) % 24;
    return open <= close ? h >= open && h < close : h >= open || h < close;
  }
  nearestCounter(x: number, y: number, z: number) {
    let found: Door | undefined, closest = .76;
    for (const door of this.doors) {
      const c = door.counter;
      if (!c || (door.x-x)*c.fx + (door.z-z)*c.fz < .48 || Math.abs(c.y-y) > .45) continue;
      const approach = (x-c.x)*c.fx + (z-c.z)*c.fz;
      if (approach < -.20 || approach > .28) continue;
      const distance = Math.hypot(c.x - x, c.z - z);
      if (distance < closest) { closest = distance; found = door; }
    }
    return found;
  }
  purchase(item: Item, hour: number, x: number, y: number, z: number, grant: (item: Item) => boolean) {
    return this.purchaseAt(this.nearestCounter(x, y, z), item, hour, grant);
  }
  purchaseAt(door: Door | undefined, item: Item, hour: number, grant: (item: Item) => boolean) {
    if (!door) return "out of reach";
    if (!this.open(door.shop, hour)) return "closed";
    const stock: readonly Item[] = ECONOMY.shops[door.shop][2];
    if (!stock.includes(item)) return "unavailable";
    const price = ECONOMY.price[item];
    if (this.state.cash < price) return "insufficient cash";
    this.state.cash -= price;
    let accepted = false;
    try { accepted = grant(item); } finally { if (!accepted) this.state.cash += price; }
    return accepted ? "purchased" : "declined";
  }
  charge(cost: number) {
    if (!Number.isFinite(cost) || cost <= 0) return 0;
    const paid = Math.min(this.state.cash, Math.floor(cost));
    this.state.cash -= paid;
    return paid;
  }
  drop(amount: number, x: number, y: number, z: number) {
    if (!Number.isFinite(amount) || amount < 1) return false;
    for (const d of this.state.drops) if (d.amount === 0 || d.time <= this.state.time) {
      d.amount = Math.floor(amount); d.x = x; d.y = y; d.z = z;
      d.time = this.state.time + ECONOMY.dropSeconds;
      return true;
    }
    return false;
  }
  step(dt: number, x: number, y: number, z: number) {
    this.state.time += dt;
    for (const d of this.state.drops) if (d.amount > 0) {
      if (d.time <= this.state.time) d.amount = 0;
      else if (Math.hypot(d.x - x, d.y - y, d.z - z) < ECONOMY.nearCash) {
        this.state.cash += d.amount;
        d.amount = 0;
      }
    }
  }
  save() { return structuredClone(this.state); }
  restore(saved: typeof this.state) {
    this.state.cash = saved.cash;
    this.state.time = saved.time;
    for (let i = 0; i < this.state.drops.length; i++) {
      const d = saved.drops[i];
      if (d) Object.assign(this.state.drops[i], d);
      else this.state.drops[i].amount = 0;
    }
  }
}
