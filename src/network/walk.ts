import type {SnapshotEntry} from "./room.ts";

interface Peer {
  x:number; y:number; z:number; yaw:number; off:boolean; walk:string;
  play(name:string):void;
}
interface Actor {
  frozen:boolean; yaw:number; face:number;
  keys:{axis():{x:number; y:number}}; on(key:string):boolean;
  at:{set(x:number,y:number,z:number):void}; vel:{set(x:number,y:number,z:number):void};
  body:{setNextKinematicTranslation(p:{x:number;y:number;z:number}):void};
}

export async function walkRoom(player:Actor, peers:Peer[], shore:number) {
  const send=(body:object)=>fetch("/session",{method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(body),signal:AbortSignal.timeout(2500)});
  let id="", token="",seq=0,busy=false, message="Joining waterfront…";
  let rows:SnapshotEntry[]=[];
  const ids=peers.map(()=>"");
  const next={x:0,y:1.05,z:shore};
  async function poll() {
    if (busy) return;
    busy=true;
    try {
      if(!token) {
        const response=await send({join:true});
        if(!response.ok){message="Room unavailable · Retrying";return;}
        ({token,id}=await response.json());
        seq=0;
      }
      const axis=player.keys.axis(), s=Math.sin(player.yaw), c=Math.cos(player.yaw);
      const response=await send({token,seq:++seq,x:player.frozen?0:-s*axis.y+c*axis.x,
        z:player.frozen?0:-c*axis.y-s*axis.x,sprint:player.on("run")});
      if(!response.ok){if(response.status===401)token="";throw Error();}
      rows=(await response.json()).players;
      // Keep the same stand-in for a participant when someone else leaves.
      for (let i=0;i<ids.length;i++) {
        if (!ids[i] || rows.some(row=>row.id===ids[i])) continue;
        ids[i]="";
        peers[i].off=true;
      }
      for (const row of rows) {
        if (row.id===id || ids.includes(row.id)) continue;
        const slot=ids.indexOf("");
        if (slot<0) break;
        ids[slot]=row.id;
        peers[slot].x=row.x;
        peers[slot].z=shore+row.z;
      }
      message="Waterfront · "+rows.length+" / 8";
    } catch {message="Connection lost · Retrying";}
    finally {busy=false;}
  }
  for(const p of peers)p.off=true;
  await poll();
  const timer=setInterval(poll,67);
  addEventListener("pagehide",()=>{
    clearInterval(timer);
    if(token)void fetch("/session",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},
      body:JSON.stringify({token,leave:true})}).catch(()=>{});
  },{once:true});
  return {
    get message(){return message;},
    step(dt:number) {
      const k=1-Math.exp(-16*dt);
      for(const row of rows){
        if(row.id===id){
          const dx=(row.x-next.x)*k,dz=(shore+row.z-next.z)*k;
          next.x+=dx; next.z+=dz;
          player.at.set(next.x,.15,next.z);
          player.body.setNextKinematicTranslation(next);
          player.vel.set(dx/dt,0,dz/dt);
          if(Math.hypot(dx,dz)>.001)player.face=Math.atan2(dx,dz);
        } else {
          const slot=ids.indexOf(row.id);
          if(slot<0)continue;
          const p=peers[slot];
          const dx=(row.x-p.x)*k,dz=(shore+row.z-p.z)*k;
          p.off=false;p.x+=dx;p.y=.15;p.z+=dz;
          const speed=Math.hypot(dx,dz)/dt;
          if(speed>.1)p.yaw=Math.atan2(dx,dz);
          p.play(speed>.1?(speed>3?"run":p.walk):"idle_1");
        }
      }
    }
  };
}
