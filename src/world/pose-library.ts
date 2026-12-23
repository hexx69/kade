export function keep(name:string, info:{speed?:number}) {
  if (info.speed) return [9,30];
  if (/^(react_wave|react_point|sit_down|sit_stand|turn)/.test(name)) return null;
  return /^(idle_1|react)/.test(name) ? [5,12] : [7,10];
}

export function unpackPoses(bytes:ArrayBuffer) {
  const size=new DataView(bytes).getUint32(0,true);
  const header=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,4,size)));
  const start=4+Math.ceil(size/4)*4;
  const samples=new Map();
  for(const [name,tracks] of Object.entries(header.tracks)) {
    const q=new Map(),p=new Map();
    for(const [node,width,offset,count] of tracks as [string,number,number,number][]) {
      (width===4?q:p).set(node,new Float32Array(bytes,start+offset*4,count));
    }
    samples.set(name,{q,p});
  }
  return {samples,animations:header.animations,info:header.info};
}
