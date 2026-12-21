import { MATERIAL } from "../shared/contract.ts";
import { SKIN_BYTES, VERTEX_BYTES, type PackLod } from "../shared/assets.ts";
import { CLOTH_JOB_SIZE } from "./consts.ts";

const NO_LINK = 1023;
export const CLOTH_NODE_BYTES = 48;
export interface ClothGraph {
  data: ArrayBuffer;
  nodeByVertex: Int16Array;
  count: number;
}

/** Weld seams and simplify the loose region in rest space before it reaches the frame loop. */
export function clothGraph(pack: ArrayBuffer, blob: number, lod: PackLod, fabric: ReadonlyMap<number,string>): ClothGraph | undefined {
  if (lod.skinOffset===undefined) return;
  const vertices=new DataView(pack,blob+lod.vertexOffset,lod.vertexCount*VERTEX_BYTES);
  const skin=new DataView(pack,blob+lod.skinOffset,lod.vertexCount*SKIN_BYTES);
  const active=new Uint8Array(lod.vertexCount);
  const triangles: Uint32Array[]=[];
  for(const part of lod.parts) {
    const kind=fabric.get(part.material);
    const classId=kind==="hair"?3:part.material===MATERIAL.LEATHER?2:kind==="cloth"||part.material===MATERIAL.CLOTH?1:0;
    if(!classId) continue;
    const faces=new Uint32Array(pack,blob+lod.indexOffset+part.firstIndex*4,part.indexCount);
    triangles.push(faces);
    for(const v of faces) active[v]=classId;
  }

  const nodeByVertex=new Int16Array(lod.vertexCount).fill(-1);
  const representatives: number[]=[];
  const cells=new Map<string,number>();
  let step=.036;
  for(;;) {
    nodeByVertex.fill(-1); representatives.length=0; cells.clear();
    for(let i=0;i<lod.vertexCount;i++) {
      if(!active[i]) continue;
      const o=i*VERTEX_BYTES;
      const xyz=Math.floor(vertices.getFloat32(o,true)/step)+","+
        Math.floor(vertices.getFloat32(o+4,true)/step)+","+
        Math.floor(vertices.getFloat32(o+8,true)/step)+","+active[i];
      let node=cells.get(xyz);
      if(node===undefined) {
        node=representatives.length;
        representatives.push(i);
        cells.set(xyz,node);
      } else {
        // Keep real loose tips in mixed cells. Fully pinned neighbours remain anchors.
        const other=representatives[node]*VERTEX_BYTES;
        if(vertices.getUint8(o+31)>vertices.getUint8(other+31)) representatives[node]=i;
      }
      nodeByVertex[i]=node;
      if(representatives.length>CLOTH_JOB_SIZE) break;
    }
    if(representatives.length<=CLOTH_JOB_SIZE) break;
    step*=1.33;
  }
  const count=representatives.length;
  if(!count || !representatives.some(v=>vertices.getUint8(v*VERTEX_BYTES+31)>0)) return;
  const adjacency=Array.from({length:count},()=>new Set<number>());
  function link(a: number, b: number): void {
    if(a<0 || b<0 || a===b) return;
    adjacency[a].add(b); adjacency[b].add(a);
  }
  for(const faces of triangles) for(let i=0;i<faces.length;i+=3) {
    const a=nodeByVertex[faces[i]],b=nodeByVertex[faces[i+1]],c=nodeByVertex[faces[i+2]];
    link(a,b);link(b,c);link(c,a);
  }
  const xyz=new Float32Array(count*3);
  representatives.forEach((v,i)=>{
    for(let j=0;j<3;j++) xyz[i*3+j]=vertices.getFloat32(v*VERTEX_BYTES+j*4,true);
  });
  function lengthSquared(a:number,b:number): number {
    const dx=xyz[a*3]-xyz[b*3],dy=xyz[a*3+1]-xyz[b*3+1],dz=xyz[a*3+2]-xyz[b*3+2];
    return dx*dx+dy*dy+dz*dz;
  }
  const data=new ArrayBuffer(count*CLOTH_NODE_BYTES);
  const f=new Float32Array(data),u=new Uint32Array(data);
  for(let n=0;n<count;n++) {
    const v=representatives[n];
    const o=n*12;
    f[o]=xyz[n*3];f[o+1]=xyz[n*3+1];f[o+2]=xyz[n*3+2];
    f[o+3]=vertices.getUint8(v*VERTEX_BYTES+31)/255;
    u[o+4]=skin.getUint32(v*SKIN_BYTES,true);u[o+5]=skin.getUint32(v*SKIN_BYTES+4,true);
    const neighbours=[...adjacency[n]].sort((a,b)=>lengthSquared(n,a)-lengthSquared(n,b));
    const bend=new Set<number>();
    for(const a of neighbours) for(const b of adjacency[a]) {
      if(b!==n && !adjacency[n].has(b)) bend.add(b);
    }
    const second=[...bend].sort((a,b)=>lengthSquared(n,a)-lengthSquared(n,b));
    u[o+6]=(neighbours[0]??NO_LINK)|((neighbours[1]??NO_LINK)<<10)|((neighbours[2]??NO_LINK)<<20);
    u[o+7]=(second[0]??NO_LINK)|((second[1]??NO_LINK)<<10);
    f[o+8]=active[v]===2?.3:active[v]===3?1.7:1;
  }
  return {data,nodeByVertex,count};
}
