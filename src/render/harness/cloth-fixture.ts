import { BONE, ERA, MATERIAL, MESH_ASSET_BASE } from "../../shared/contract.ts";
import { SKIN_BYTES, VERTEX_BYTES, type PackIndex, type PackLook } from "../../shared/assets.ts";

export const CLOTH_LOOK=250;
export const COAT=MESH_ASSET_BASE+624;
export const CAP=MESH_ASSET_BASE+625;
export const REVIEW_LOOK: PackLook = {
  look:CLOTH_LOOK, name:"Loose-layer fixture", eraMask:ERA.PRESENT,
  parts:[{mesh:COAT,tint:0xff293584},{mesh:CAP,tint:0xff718ac7}],
  dirt:.22,tags:["review"],
};

export function costumePack(): ArrayBuffer {
  const w=16,h=22,count=w*h;
  const skin=count*VERTEX_BYTES, indices=skin+count*SKIN_BYTES;
  const countIndices=(w-1)*(h-1)*6;
  const acc=indices+countIndices*4, accIndices=acc+4*VERTEX_BYTES;
  const index: PackIndex={
    surfaces:[],materials:[],meshes:[
      {id:COAT,name:"character/review-coat",category:"character",slot:"outfit",bodyType:"review",eraMask:ERA.PRESENT,min:[-.4,.38,.13],max:[.4,1.47,.29],
        lods:[{vertexOffset:0,vertexCount:count,skinOffset:skin,indexOffset:indices,screen:1,parts:[{material:MATERIAL.CLOTH,firstIndex:0,indexCount:countIndices}]}]},
      {id:CAP,name:"character/review-cap",category:"character",slot:"accessory",bodyType:"review",bone:BONE.HEAD,eraMask:ERA.PRESENT,min:[-.13,-.05,.08],max:[.13,.16,.09],
        lods:[{vertexOffset:acc,vertexCount:4,indexOffset:accIndices,screen:1,parts:[{material:MATERIAL.CLOTH,firstIndex:0,indexCount:6}]}]},
    ],
  };
  const json=new TextEncoder().encode(JSON.stringify(index));
  const base=Math.ceil((8+json.length)/256)*256;
  const buffer=new ArrayBuffer(base+accIndices+24);
  const b=new DataView(buffer);
  b.setUint32(0,0x4b504b31);
  b.setUint32(4,json.length,true);
  new Uint8Array(buffer,8,json.length).set(json);
  function vertex(at:number,x:number,y:number,z:number,u:number,v:number,sway:number): void {
    b.setFloat32(at,x,true);b.setFloat32(at+4,y,true);b.setFloat32(at+8,z,true);
    b.setInt8(at+14,127);b.setInt8(at+16,127);b.setInt8(at+19,127);
    b.setFloat32(at+20,u,true);b.setFloat32(at+24,v,true);
    b.setUint8(at+28,255);b.setUint8(at+30,255);b.setUint8(at+31,Math.round(sway*255));
  }
  for(let j=0;j<h;j++) for(let i=0;i<w;i++) {
    const u=i/(w-1),v=j/(h-1),k=j*w+i;
    vertex(base+k*VERTEX_BYTES,(u-.5)*(.72-.19*v),.40+v*1.05,.19+.023*Math.cos(u*21)*(1-v),u,v,(1-v)**1.2);
    b.setUint8(base+skin+k*SKIN_BYTES,BONE.TORSO);
    b.setUint8(base+skin+k*SKIN_BYTES+4,255);
  }
  const triangles=new Uint32Array(buffer,base+indices,countIndices);
  let t=0;
  for(let j=0;j<h-1;j++) for(let i=0;i<w-1;i++) {
    const a=j*w+i,c=a+w;
    triangles[t++]=a;triangles[t++]=a+1;triangles[t++]=c;
    triangles[t++]=c;triangles[t++]=a+1;triangles[t++]=c+1;
  }
  for(let i=0;i<4;i++) {
    const u=i%2,v=i>>>1;
    vertex(base+acc+i*VERTEX_BYTES,(u-.5)*.25,-.037+v*.19,.093,u,v,0);
  }
  new Uint32Array(buffer,base+accIndices,6).set([0,1,2,2,1,3]);
  return buffer;
}
