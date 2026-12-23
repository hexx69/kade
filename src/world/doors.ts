import { BufferAttribute, BufferGeometry } from "three/webgpu";

// A car has a single indexed shell. Cut the window and the painted skin on
// the same planes, duplicating the seam so the roof and sills stay rigid.
export function cutDoors(source: BufferGeometry, name: string, box: number[]) {
  const half = box[3], height = name === "cop" ? 1.44 : box[4];
  const bus = name === "bus", school = name === "schoolbus";
  const front = bus ? 5.25 : school ? 3.04 : name === "postvan" ? 1.55 : Math.min(1, box[5]*.39);
  const back = bus ? 3.9 : school ? 1.76 : name === "postvan" ? .28 : front - Math.min(1.36, box[5]*.58);
  const bottom = Math.max(box[1]+.1, height*.21), top = height*.935;
  const pos = source.getAttribute("position");
  const attributes = Object.entries(source.attributes);
  const indices: number[] = [], tags: number[] = [];
  const copies = new Map<number,number>();
  const output = attributes.map(() => [] as number[]);
  // New points retain their interpolation weights for every texture channel.
  type Vertex = {x:number,y:number,z:number,id:number,a?:Vertex,b?:Vertex,t?:number};
  const vertex = (i:number):Vertex => ({x:pos.getX(i),y:pos.getY(i),z:pos.getZ(i),id:i});
  function component(v:Vertex,k:number,c:number):number {
    if (v.id >= 0) return attributes[k][1].getComponent(v.id,c);
    return component(v.a!,k,c)*(1-v.t!) + component(v.b!,k,c)*v.t!;
  }
  function emit(poly:Vertex[],side:number) {
    if (poly.length < 3) return;
    const ids = poly.map(v => {
      const key = v.id*3+side;
      if (v.id >= 0 && copies.has(key)) return copies.get(key)!;
      const id = tags.length;
      if (v.id >= 0) copies.set(key,id);
      tags.push(side);
      for (let k=0;k<attributes.length;k++) for(let c=0;c<attributes[k][1].itemSize;c++)
        output[k].push(component(v,k,c));
      return id;
    });
    for(let j=2;j<ids.length;j++) indices.push(ids[0],ids[j-1],ids[j]);
  }
  const planes = [
    (v:Vertex,s:number)=>s*v.x-half*.69,
    (v:Vertex)=>v.y-bottom, (v:Vertex)=>top-v.y,
    (v:Vertex)=>v.z-back,
    (v:Vertex)=>front-v.z-Math.max(0,v.y-height*.62)*(bus || school ? .08 : .65),
  ];
  const bounds = planes.slice(1);
  const index = source.index;
  for(let i=0;i<(index?.count ?? pos.count);i+=3) {
    const tri = [vertex(index?.getX(i)??i),vertex(index?.getX(i+1)??i+1),vertex(index?.getX(i+2)??i+2)];
    if (bounds.some(plane=>tri.every(v=>plane(v,1)<0)) || tri.every(v=>Math.abs(v.x)<half*.69)) {
      emit(tri,0); continue;
    }
    // Partition both sides, including triangles spanning the full vehicle.
    let remaining = [tri];
    for(const side of [1,-1]) {
      const outside:Vertex[][] = [];
      for(let poly of remaining) {
        for(const plane of planes) {
          if (poly.every(v=>plane(v,side)>=0)) continue;
          if (poly.every(v=>plane(v,side)<=0)) { outside.push(poly); poly=[]; break; }
          const keep:Vertex[]=[], discard:Vertex[]=[];
          let a=poly[poly.length-1], da=plane(a,side);
          for(const b of poly) {
            const db=plane(b,side);
            if (da*db<0) {
              const t=da/(da-db);
              const q={a,b,t,id:-1,x:a.x+t*(b.x-a.x),y:a.y+t*(b.y-a.y),z:a.z+t*(b.z-a.z)};
              keep.push(q); discard.push(q);
            }
            if(db>=0) keep.push(b);
            if(db<=0) discard.push(b);
            a=b; da=db;
          }
          outside.push(discard); poly=keep;
        }
        emit(poly,side);
      }
      remaining=outside;
    }
    for(const poly of remaining) emit(poly,0);
  }
  const result=new BufferGeometry();
  attributes.forEach(([key,attr],k)=>{
    const buffer=new BufferAttribute(new (attr.array.constructor as typeof Float32Array)(output[k].length),attr.itemSize,attr.normalized);
    for(let j=0;j<output[k].length;j++) buffer.setComponent(Math.floor(j/attr.itemSize),j%attr.itemSize,output[k][j]);
    result.setAttribute(key,buffer);
  });
  result.setIndex(indices);
  result.setAttribute("doorSide",new BufferAttribute(new Float32Array(tags),1));
  result.userData.hingeX=half*.91;
  result.userData.hingeZ=front;
  return result;
}
