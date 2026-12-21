import { VERTEX_BYTES, type PackIndex } from "../../shared/assets.ts";
import { MATERIAL_ASSET_BASE, MESH_ASSET_BASE } from "../../shared/contract.ts";

export const HERO_MESH=MESH_ASSET_BASE+600;
export const HERO_MATERIAL=MATERIAL_ASSET_BASE+140;

/** A tiny bent sign mesh with a full 2048 BC7 chain, for upload and wind validation. */
export function heroPack(): ArrayBuffer {
  const side=2048;
  const offsets: {offset:number;bytes:number}[]=[];
  let end=0;
  for(let s=side;s>=1;s/=2) {
    const align=Math.ceil(end/256)*256;
    const bytes=Math.max(1,s/4)**2*16;
    offsets.push({offset:align,bytes});
    end=align+bytes;
  }
  const extra=Math.ceil(end/256)*256;
  const vertices=2*extra;
  const indices=vertices+4*VERTEX_BYTES;
  const index: PackIndex={
    surfaces:[{id:HERO_MATERIAL,name:"Review BC7 sign",size:side,a:offsets,b:offsets.map(m=>({offset:m.offset+extra,bytes:m.bytes})),metres:1}],
    materials:[{id:HERO_MATERIAL,surface:HERO_MATERIAL,mapping:"uv",tintable:false,roughnessScale:1,emissive:.05,kind:"opaque"}],
    meshes:[{id:HERO_MESH,name:"prop/review-bc7-sign",category:"prop",min:[-.5,0,0],max:[.5,1,.1],lods:[
      {vertexOffset:vertices,vertexCount:4,indexOffset:indices,screen:1,parts:[{material:HERO_MATERIAL,firstIndex:0,indexCount:6}]},
    ]}],
  };
  const json=new TextEncoder().encode(JSON.stringify(index));
  const blob=Math.ceil((8+json.length)/256)*256;
  const out=new ArrayBuffer(blob+indices+24);
  const data=new DataView(out);
  data.setUint32(0,0x4b504b31);
  data.setUint32(4,json.length,true);
  new Uint8Array(out,8,json.length).set(json);
  // Mode 6 constant BC7 block. All selectors stay at zero.
  function writeBlock(at:number, color:number[]): void {
    let bit=7;
    data.setUint8(at,64);
    for(const channel of color) for(let e=0;e<2;e++) for(let i=0;i<7;i++,bit++) {
      const o=at+(bit>>>3);
      data.setUint8(o,data.getUint8(o)|((channel>>>(i+1)&1)<<(bit&7)));
    }
  }
  const a=[126,70,36,254], b=[128,128,148,0];
  for(const mip of offsets) {
    writeBlock(blob+mip.offset,a); writeBlock(blob+extra+mip.offset,b);
    const x=new Uint8Array(out,blob+mip.offset,mip.bytes), y=new Uint8Array(out,blob+extra+mip.offset,mip.bytes);
    for(let at=16;at<mip.bytes;at*=2) {
      x.copyWithin(at,0,Math.min(at,mip.bytes-at));
      y.copyWithin(at,0,Math.min(at,mip.bytes-at));
    }
  }
  for(let i=0;i<4;i++) {
    const x=i%2,y=i>>>1;
    const at=blob+vertices+i*VERTEX_BYTES;
    data.setFloat32(at,x-.5,true); data.setFloat32(at+4,y,true); data.setFloat32(at+8,.08*y,true);
    data.setInt8(at+14,127); data.setInt8(at+16,127); data.setInt8(at+19,127);
    data.setFloat32(at+20,x,true); data.setFloat32(at+24,1-y,true);
    data.setUint8(at+28,255); data.setUint8(at+31,Math.round(y*255));
  }
  new Uint32Array(out,blob+indices,6).set([0,1,2,2,1,3]);
  return out;
}
