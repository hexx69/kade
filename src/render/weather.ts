import type { Tune } from "../shared/contract.ts";

// One frame update derives time of day and feeds rain, fog and wind to the GPU.
// Rain increases the surface film before the puddle level rises. The film dries faster than puddles.
// Shelter heights are cached from voxels on chunk or grid changes.
// Sky and direct light sample the same drifting cloud field. No cloud pass or storm simulation.
// Verify clear noon, rain onset, saturated puddles and sheltered drying against the harness.
export class Weather {
  hour = 17.5;
  rain = 0;
  cloud = .15;
  wetness = 0;
  puddles = 0;
  gutter = 0;
  fog = 1;
  temperature = 18;
  lightning = 0;
  windX = .8;
  windZ = .35;

  setWetness(value: number): void {
    if (!Number.isFinite(value)) return;
    const amount = Math.max(0, Math.min(1, value));
    this.wetness = this.puddles = amount;
    this.gutter = amount * .80;
  }

  update(tune: Tune, dt: number, time: number): void {
    const target = Math.max(0,Math.min(1,tune.rain));
    this.hour = Number.isFinite(tune.hour) ? (tune.hour%24+24)%24 : 17.5;
    this.rain += (target-this.rain)*(1-Math.exp(-dt*(target>this.rain?3.5:3.0)));
    const wetTarget = Math.min(1,this.rain*.95);
    const drying = this.hour>=7 && this.hour<=18 ? .0056 : .0028;
    this.wetness += (wetTarget-this.wetness)*(1-Math.exp(-dt*(wetTarget>this.wetness?.69:drying)));
    const gutterTarget = Math.max(0,Math.min(1,(this.wetness-.21)*2.6))*this.rain;
    this.gutter += (gutterTarget-this.gutter)*(1-Math.exp(-dt*(gutterTarget>this.gutter?.78:.023)));
    const puddleTarget = Math.min(1,this.gutter*1.4)*this.rain;
    this.puddles += (puddleTarget-this.puddles)*(1-Math.exp(-dt*(puddleTarget>this.puddles?.41:drying*.80)));
    this.cloud += (.22+.68*this.rain-this.cloud)*(1-Math.exp(-dt*.23));
    this.fog += (Math.max(0,tune.fog)-this.fog)*(1-Math.exp(-dt*.95));
    this.temperature += (16 + 6*Math.cos((this.hour-15)*Math.PI/12)-this.temperature)*(1-Math.exp(-dt*.033));
    const angle=.42+Math.sin(time*.037)*.37;
    const strength=.62+this.rain*.86+(.17+.17*Math.sin(time*.82));
    this.windX=Math.cos(angle)*strength;
    this.windZ=Math.sin(angle)*strength;
  }
}
