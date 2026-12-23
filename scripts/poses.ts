import {readFileSync} from "node:fs";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {MeshoptDecoder} from "three/addons/libs/meshopt_decoder.module.js";
import {keep} from "../src/world/pose-library.ts";

// Store shared local transforms once. Skeleton proportions and hand grips
// remain per actor, so they are still resolved against the loaded model.
export async function packPoses() {
  const base="public/city/people/motions";
  const info=JSON.parse(readFileSync(base+".json","utf8"));
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const {animations}=await loader.parseAsync(Uint8Array.from(readFileSync(base+".glb")).buffer,"");
  const tracks:Record<string,unknown[]>={}, data:Buffer[]=[];
  let offset=0;
  for(const [name,meta] of Object.entries(info)) {
    const selected=keep(name,meta as {speed?:number});
    if (!selected) continue;
    const clip=animations.find(c=>c.name===name);
    if (!clip) throw Error("Missing crowd clip "+name);
    const duration=Math.min(selected[0],clip.duration), n=Math.max(2,Math.round(duration*selected[1]));
    tracks[name]=[];
    for(const t of clip.tracks) {
      const cut=t.name.lastIndexOf("."), kind=t.name.slice(cut+1);
      if(kind!=="quaternion" && kind!=="position")continue;
      const width=kind==="position"?3:4, out=new Float32Array(width*n), f=t.createInterpolant();
      for(let i=0;i<n;i++)out.set(f.evaluate(i/n*duration).subarray(0,width),i*width);
      tracks[name].push([t.name.slice(0,cut),width,offset,out.length]);
      data.push(Buffer.from(out.buffer));
      offset+=out.length;
    }
  }
  const header=Buffer.from(JSON.stringify({info,animations:animations.map(({name,duration})=>({name,duration})),tracks}));
  const prefix=Buffer.alloc(4+Math.ceil(header.length/4)*4);
  prefix.writeUInt32LE(header.length);
  header.copy(prefix,4);
  return Buffer.concat([prefix,...data]);
}
