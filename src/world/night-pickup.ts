import type {Door} from "./economy.ts";

type Stop = {x:number;z:number};
type Receipt = "deli" | "diner";
export class NightPickup {
  stage: "coffee"|"drive"|"complete" = "coffee";
  receipt?: Receipt;
  private waited = 0;
  private resultTime = 0;
  private interrupted = false;
  readonly counter?: Door;
  readonly grocery?: Door;
  readonly stop:Stop;
  constructor(doors:readonly Door[], stop:Stop) {
    this.grocery=doors.find(d=>d.shop==="deli" && d.counter);
    this.counter=doors.find(d=>d.shop==="diner") ?? this.grocery ?? doors.find(d=>d.shop==="deli");
    this.stop=stop;
  }
  get target() {
    if (!this.counter || this.stage==="complete") return undefined;
    return this.stage==="coffee" ? this.counter : this.stop;
  }
  purchase(item:string, door:Door) {
    if (this.stage!=="coffee" || item!=="coffee" || (door!==this.counter && door.shop!=="deli")) return false;
    this.stage="drive";
    this.receipt=door.shop==="deli" ? "deli" : "diner";
    return true;
  }
  get objective() {
    if (!this.counter) return "";
    if (this.stage==="complete") return this.resultTime>0 ? "Night pickup complete  +$75" : "";
    if (this.stage==="coffee") return this.counter.shop==="diner" && this.grocery
      ? "Night pickup · Buy coffee at the diner or grocery"
      : this.counter.shop==="diner" ? "Night pickup · Buy coffee at the diner" : "Night pickup · Buy coffee at the grocery";
    if (this.interrupted) return "Lose the police before the pickup";
    if (this.waited>0) return "Stay parked for Mara";
    return this.receipt==="deli" ? "Grocery receipt · Park at Waterfront Drive for express pickup" : "Drive to Waterfront Drive and park at the pickup";
  }
  step(dt:number, car:{pos:Stop;v:number}|null, wanted:number, failed:boolean) {
    this.resultTime=Math.max(0,this.resultTime-dt);
    if (this.stage!=="drive") return false;
    this.interrupted=wanted>0;
    if (failed || this.interrupted || !car || Math.abs(car.v)>.35 || Math.hypot(car.pos.x-this.stop.x,car.pos.z-this.stop.z)>7) {
      this.waited=0;
      return false;
    }
    this.waited+=dt;
    if (this.waited<(this.receipt==="deli" ? 2 : 3)) return false;
    this.stage="complete";
    this.resultTime=5;
    return true;
  }
  restore(stage:unknown, receipt?:unknown) {
    this.stage=stage==="drive"||stage==="complete"?stage:"coffee";
    this.receipt=this.stage!=="coffee" && (receipt==="deli" || receipt==="diner") ? receipt : undefined;
    this.waited=this.resultTime=0;
    this.interrupted=false;
  }
}
