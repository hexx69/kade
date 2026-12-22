export const PROBE_COHORTS = 16;
const PROBES_PER_FRAME = PROBE_COHORTS / 4;
const SHADOW_PERIODS = [16, 32, 64] as const;

/** Schedules steady maintenance separately from the work a camera cut requires. */
export class MaintenanceSchedule {
  private readonly shadowDue = new Float64Array(SHADOW_PERIODS.length);
  private frame = 0;
  private historyDue = 120;
  private probeDebt = 0;
  private nextProbe = 0;

  staticShadows = 0;
  movingShadows = 0;
  frameHistory = false;
  probeStart = 0;
  probeCount = 0;
  probeSample = 0;

  shadows(cascades: number, expired: number, invalidate: boolean): void {
    const frame = ++this.frame;
    const mask = (1 << cascades) - 1;
    this.staticShadows = 0;
    this.movingShadows = 1;
    if (invalidate) {
      // A cut must never sample a shadow map from a different view or light.
      this.staticShadows = this.movingShadows = mask;
      for (let i = 0; i < cascades; i++) this.shadowDue[i] = frame + SHADOW_PERIODS[i];
      return;
    }

    const phase = frame & 3;
    if (cascades > 1 && (phase & 1) === 0) this.movingShadows |= 2;
    if (cascades > 2 && phase === 1) this.movingShadows |= 4;

    // Join a far or middle cache refresh to its regular update. Refresh the
    // near cache in a slot without a second moving cascade.
    let selected = -1;
    let earliest = Infinity;
    for (let i = 0; i < cascades; i++) {
      const bit = 1 << i;
      if (expired & bit) this.shadowDue[i] = Math.min(this.shadowDue[i], frame);
      const eligible = i === 0 ? this.movingShadows === 1 : (this.movingShadows & bit) !== 0;
      if (eligible && this.shadowDue[i] <= frame && this.shadowDue[i] < earliest) {
        selected = i;
        earliest = this.shadowDue[i];
      }
    }
    if (selected >= 0) {
      this.staticShadows = 1 << selected;
      this.shadowDue[selected] = frame + SHADOW_PERIODS[selected];
    }
  }

  probes(reset: boolean): void {
    this.frameHistory = false;
    this.probeStart = this.nextProbe;
    this.probeCount = 0;
    if (reset) {
      this.probeStart = this.nextProbe = 0;
      this.probeCount = PROBE_COHORTS;
      this.probeDebt = 0;
    } else {
      this.probeDebt = Math.min(PROBE_COHORTS * 4, this.probeDebt + PROBES_PER_FRAME);
      if (this.staticShadows === 0) {
        if (this.frame >= this.historyDue) {
          this.frameHistory = true;
          this.historyDue = this.frame + 120;
        } else {
          // Repay deferred samples in small slices to preserve the average
          // ray budget without putting a full probe update beside a refresh.
          this.probeCount = Math.min(PROBES_PER_FRAME + 1, this.probeDebt);
          this.probeDebt -= this.probeCount;
          this.nextProbe = (this.nextProbe + this.probeCount) % PROBE_COHORTS;
        }
      }
    }
    if (this.probeCount > 0) this.probeSample++;
  }
}
