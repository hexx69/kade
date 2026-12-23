import {randomUUID} from 'node:crypto';
import {Room} from './room.ts';

// Single-process walking room for the self-hosted build. Private join
// tokens are never included in snapshots or URLs.
export function session() {
  const room=new Room(), tokens=new Map();
  let tick=0, players=[];
  const timer=setInterval(()=>{
    room.step(.05);
    tick++;
    players=room.snapshot();
    for(const [token,id] of tokens) if(!players.some(p=>p.id===id)) tokens.delete(token);
  },50);
  timer.unref();
  return async function handle(req,res) {
    const send=(status,value)=>{res.writeHead(status,{'Cache-Control':'no-store','Content-Type':'application/json'});res.end(JSON.stringify(value));};
    if(req.method==='GET')return send(200,{mode:'walk-v1'});
    if(req.method!=='POST'||req.headers['content-type']!=='application/json')return send(400,{});
    if(req.headers.origin && !["http://","https://"].some(s=>s+req.headers.host===req.headers.origin))return send(403,{});
    let body='';
    try{
      for await(const chunk of req){body+=chunk;if(body.length>512)return send(413,{});}
      const input=JSON.parse(body);
      if(input.join===true){
        const id=randomUUID(),token=randomUUID();
        if(!room.join(id))return send(409,{});
        tokens.set(token,id);
        return send(200,{token,id});
      }
      const id=tokens.get(input.token);
      if(!id)return send(401,{});
      if(input.leave){room.leave(id);tokens.delete(input.token);return send(200,{});}
      if(!room.input(id,input.seq,input.x,input.z,input.sprint))return send(400,{});
      send(200,{tick,players});
    }catch{send(400,{});}
  };
}
