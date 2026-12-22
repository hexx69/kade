import { BONE, FLAG, I, MAX_DYNAMIC } from "../shared/contract.ts";
import type { CamState } from "./scene.ts";

const CAPACITY = Math.floor(MAX_DYNAMIC / BONE.COUNT);
const TABLE_SIZE = 2 ** Math.ceil(Math.log2(CAPACITY * 2));
const LOOK_COUNT = 256;
const NEIGHBOR_RANGE_SQ = 25 * 25;
const DISSOLVE_SECONDS = .4;
const hash = (value: number): number => {
  let n = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
};

interface Seen {
  keys: Uint32Array;
  requested: Uint8Array;
  chosen: Uint8Array;
  outgoing: Uint8Array;
  since: Float32Array;
}
const seen = (): Seen => ({
  keys: new Uint32Array(TABLE_SIZE),
  requested: new Uint8Array(TABLE_SIZE),
  chosen: new Uint8Array(TABLE_SIZE),
  outgoing: new Uint8Array(TABLE_SIZE),
  since: new Float32Array(TABLE_SIZE),
});

function find(table: Seen, entity: number): number {
  let slot = hash(entity) & (TABLE_SIZE - 1);
  while (table.keys[slot] && table.keys[slot] !== entity) slot = (slot + 1) & (TABLE_SIZE - 1);
  return slot;
}

/** Ready looks may be reused outside a visible neighbourhood. In view, the
 * owner's recipe wins and a substitute only lasts until a safe upgrade. */
export class LookRoster {
  readonly base = new Uint32Array(CAPACITY);
  readonly chosen = new Uint8Array(CAPACITY);
  readonly outgoing = new Uint8Array(CAPACITY);
  readonly coverage = new Float32Array(CAPACITY);
  readonly ready = new Uint8Array(LOOK_COUNT);
  count = 0;

  private readonly eligible = new Uint8Array(4 * LOOK_COUNT);
  private readonly lengths = new Uint8Array(4);
  private readonly requested = new Uint8Array(CAPACITY);
  private readonly era = new Uint8Array(CAPACITY);
  private readonly entity = new Uint32Array(CAPACITY);
  private readonly oldSlots = new Int16Array(CAPACITY);
  private readonly visible = new Uint8Array(CAPACITY);
  private readonly held = new Uint8Array(CAPACITY);
  private readonly first = new Int16Array(LOOK_COUNT);
  private readonly next = new Int16Array(CAPACITY);
  private readonly claimed = new Int16Array(LOOK_COUNT);
  private readonly nextClaim = new Int16Array(CAPACITY);
  private readonly retiring = new Int16Array(LOOK_COUNT);
  private readonly nextRetiring = new Int16Array(CAPACITY);
  private previous = seen();
  private current = seen();

  rebuild(): void {
    this.lengths.fill(0);
    for (let era = 1; era <= FLAG.ERA_MASK; era++) {
      for (let id = 2; id < LOOK_COUNT; id++) {
        if (this.ready[id] & era) this.eligible[era * LOOK_COUNT + this.lengths[era]++] = id;
      }
    }
  }

  begin(): void {
    this.count = 0;
    this.current.keys.fill(0);
    this.first.fill(-1);
    this.claimed.fill(-1);
    this.retiring.fill(-1);
  }

  add(base: number, entity: number, requested: number, flags: number): void {
    const at = this.count++;
    this.base[at] = base;
    this.entity[at] = entity;
    this.requested[at] = requested;
    this.era[at] = flags & FLAG.ERA_MASK;
    this.chosen[at] = 0;
    this.outgoing[at] = 0;
    this.coverage[at] = 1;
  }

  private occupy(at: number, look: number): void {
    this.chosen[at] = look;
    if (this.visible[at]) {
      this.next[at] = this.first[look];
      this.first[look] = at;
    }
  }

  private conflicts(at: number, look: number, words: Float32Array, first: Int16Array, next: Int16Array): boolean {
    if (!this.visible[at]) return false;
    const pos = this.base[at] + I.POS;
    for (let other = first[look]; other >= 0; other = next[other]) {
      if(other===at)continue;
      const target = this.base[other] + I.POS;
      const x = words[pos] - words[target];
      const y = words[pos + 1] - words[target + 1];
      const z = words[pos + 2] - words[target + 2];
      if(x*x+y*y+z*z<NEIGHBOR_RANGE_SQ)return true;
    }
    return false;
  }

  resolve(words: Float32Array, camera:CamState, planes:Float32Array, planeOffset:number,
    time:number, immediate:boolean, instant:boolean): void {
    for(let at=0;at<this.count;at++) {
      const i=this.base[at]+I.POS;
      const x=words[i], y=words[i+1]+.25, z=words[i+2];
      let inView=true;
      // Include a person's full silhouette so a change does not appear on a
      // head or a shoulder that is still visible at the edge of the screen.
      for(let j=planeOffset;j<planeOffset+24;j+=4) {
        if(planes[j]*x+planes[j+1]*y+planes[j+2]*z+planes[j+3]<-1.05) {
          inView=false;
          break;
        }
      }
      this.visible[at]=+inView;
      const dx=x-camera.x,dy=y-camera.y,dz=z-camera.z;
      this.held[at]=+(inView && !immediate && dx*dx+dy*dy+dz*dz<=NEIGHBOR_RANGE_SQ);
      const entity=this.entity[at], request=this.requested[at];
      const slot=find(this.previous,entity);
      const same=this.previous.keys[slot]===entity && this.previous.requested[slot]===request;
      this.oldSlots[at]=same?slot:-1;
      if(inView && (this.ready[request]&this.era[at])) {
        this.nextClaim[at]=this.claimed[request];
        this.claimed[request]=at;
      }
    }

    // Seat owners before substitutions, then keep continuity for people
    // the camera can still see at conversational distance.
    for(let at=0;at<this.count;at++) {
      const request=this.requested[at], slot=this.oldSlots[at];
      if(!(this.ready[request]&this.era[at]))continue;
      const old=slot<0?0:this.previous.chosen[slot];
      if(this.held[at] && old && old!==request)continue;
      if(!this.conflicts(at,request,words,this.first,this.next))this.occupy(at,request);
    }
    for(let at=0;at<this.count;at++) {
      if(!this.held[at] || this.chosen[at])continue;
      const slot=this.oldSlots[at], old=slot<0?0:this.previous.chosen[slot];
      if(old && (this.ready[old]&this.era[at]) && !this.conflicts(at,old,words,this.first,this.next)) {
        this.occupy(at,old);
      }
    }
    for(let at=0;at<this.count;at++) {
      if(this.chosen[at] || this.requested[at]===1)continue;
      const slot=this.oldSlots[at];
      // If two incumbents meet, clear one rather than swapping its face in
      // full view. It is eligible to dissolve in with a unique look next tick.
      if(this.held[at] && slot>=0 && this.previous.chosen[slot])continue;
      const era=this.era[at], count=this.lengths[era], offset=era*LOOK_COUNT;
      const anchor=2+hash(this.entity[at]^Math.imul(this.requested[at],0x9e3779b1))%(LOOK_COUNT-2);
      let start=0;
      while(start<count && this.eligible[offset+start]<anchor)start++;
      for(let i=0;i<count;i++) {
        const candidate=this.eligible[offset+(start+i)%count];
        if(this.conflicts(at,candidate,words,this.first,this.next) ||
          this.conflicts(at,candidate,words,this.claimed,this.nextClaim))continue;
        this.occupy(at,candidate);
        break;
      }
    }

    for(let at=0;at<this.count;at++) {
      const prev=this.oldSlots[at], look=this.chosen[at];
      const old=prev<0?0:this.previous.chosen[prev];
      let outgoing=0,since=-1;
      if(!instant && look && prev>=0) {
        if(old===look) {
          since=this.previous.since[prev];
          outgoing=this.previous.outgoing[prev];
        } else if(!old || (immediate && this.visible[at])) {
          since=time;
          outgoing=old;
        }
        if(since>=0 && time-since<DISSOLVE_SECONDS) {
          this.coverage[at]=Math.max(0,(time-since)/DISSOLVE_SECONDS);
          if(outgoing && (this.ready[outgoing]&this.era[at]) && this.visible[at] &&
            !this.conflicts(at,outgoing,words,this.first,this.next) &&
            !this.conflicts(at,outgoing,words,this.retiring,this.nextRetiring)) {
            this.outgoing[at]=outgoing;
            this.nextRetiring[at]=this.retiring[outgoing];
            this.retiring[outgoing]=at;
          }
        } else since=-1;
      }
      const entity=this.entity[at], slot=find(this.current,entity);
      this.current.keys[slot]=entity;
      this.current.requested[slot]=this.requested[at];
      this.current.chosen[slot]=look;
      this.current.outgoing[slot]=this.outgoing[at];
      this.current.since[slot]=since;
    }
    const old=this.previous;
    this.previous=this.current;
    this.current=old;
  }
}
