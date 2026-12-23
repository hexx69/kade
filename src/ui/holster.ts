export const HOLD_MS = 180;

export class Holster {
  private last = 0;

  tap(active: number, items: readonly {available: boolean}[]): number {
    if (active > 0) {
      this.last = active;
      return 0;
    }
    return items[this.last]?.available ? this.last : 0;
  }
}
