import {roadsFor} from "../world/roads.ts";
import type { CityLayout, MapFrame, MapPoint } from "./map.ts";

export interface DistrictPoint extends MapPoint {
  id: string;
  label: string;
  kind: "garage" | "shop" | "mission" | "car" | "landmark";
}
export interface DistrictData {
  streets?: { readonly eastWest?: readonly string[]; readonly northSouth?: readonly string[] };
  buildings?: readonly {x0:number; x1:number; z0:number; z1:number}[];
  points?: readonly DistrictPoint[];
  ownCar?: DistrictPoint;
}
type Segment = { point: MapPoint; endpoints: readonly MapPoint[]; alongX: boolean };
const delta = (a:MapPoint,b:MapPoint) => Math.abs(a.x-b.x)+Math.abs(a.z-b.z);
const clamp = (v:number,a:number,b:number) => Math.max(a,Math.min(b,v));

// Snap to the closest traversable segment on each axis.
function roads(lay:CityLayout, p:MapPoint): Segment[] {
  const result: Segment[] = [];
  for (const alongX of [true,false]) {
    const tracks = alongX ? lay.Z : lay.X, bends = alongX ? lay.X : lay.Z;
    if (bends.length < 2 || !tracks.length) continue;
    const cross = alongX ? p.z : p.x;
    const track = tracks.reduce((best,t) => Math.abs(t-cross)<Math.abs(best-cross) ? t : best);
    const along = clamp(alongX?p.x:p.z,bends[0],bends[bends.length-1]);
    const i = Math.max(1,bends.findIndex(v=>v>=along));
    const pointAt = (v:number) => alongX ? {x:v,z:track} : {x:track,z:v};
    const graph=roadsFor(lay), first=pointAt(bends[i-1]), last=pointAt(bends[i]);
    if (!graph.links(graph.nearest(first.x,first.z),graph.nearest(last.x,last.z))) continue;
    result.push({alongX,point:pointAt(along),endpoints:[pointAt(bends[i-1]),pointAt(bends[i])]});
  }
  return result;
}
function closest(lay:CityLayout, point:MapPoint): Segment|undefined {
  const options=roads(lay,point);
  return options.sort((a,b)=>delta(a.point,point)-delta(b.point,point))[0];
}
export function streetRoute(lay:CityLayout, start:MapPoint, end:MapPoint): readonly MapPoint[] {
  let best: readonly MapPoint[] = [], cost = Infinity;
  function tryPath(path: readonly MapPoint[]) {
    let total = 0;
    for (let i=1;i<path.length;i++) total += delta(path[i-1],path[i]);
    if (total < cost) { best = path; cost = total; }
  }
  const a=closest(lay,start), b=closest(lay,end);
  if(a && b) {
    if (delta(a.endpoints[0],b.endpoints[0])===0 && delta(a.endpoints[1],b.endpoints[1])===0) {
      tryPath([start,a.point,b.point,end]);
    }
    for (const p of a.endpoints) for (const q of b.endpoints) {
      const graph=roadsFor(lay);
      const ids=graph.route(graph.nearest(p.x,p.z),graph.nearest(q.x,q.z));
      if (ids.length) tryPath([start,a.point,...ids.map(id=>graph.point(id)),b.point,end]);
    }
  }
  return best.slice(1,-1);
}

const ns = "http://www.w3.org/2000/svg";
const shapes = {
  garage:"M-5 5V-2l5-3 5 3v7z M-3 5V0h6v5",
  shop:"M-4 5v-8h8v8z M-2-3v-2h4v2",
  mission:"M0-6 6 0 0 6-6 0z",
  car:"M-5 3v-6H5v6z M-3-3v-2 M3-3v-2 M-3 3v2 M3 3v2",
  landmark:"M-5 4h10 M-4 2v-5H4v5 M-6-3 0-6l6 3",
  marker:"M0 6-4 0a4 4 0 1 1 8 0z",
};
function svg<K extends keyof SVGElementTagNameMap>(tag:K, attrs:Record<string,string|number>, target:SVGElement):SVGElementTagNameMap[K] {
  const node = document.createElementNS(ns,tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,String(value));
  target.append(node);
  return node;
}

export function createDistrict(host:HTMLElement, lay:CityLayout, close:()=>void) {
  const sheet = document.createElement("section");
  sheet.className = "kade-district kade-extra";
  sheet.hidden = true;
  sheet.innerHTML = `<header><h2>District map</h2><button data-close>Close</button></header><div class="kade-map-body"><div class="kade-map-chart"></div>
    <aside><h3>Map legend</h3><div class="kade-map-filters"></div><p>Click to mark the nearest street. Drag or use arrow keys to pan.</p>
    <div class="kade-actions"><button data-zoom="1.3" aria-label="Zoom in">+</button><button data-zoom=".77" aria-label="Zoom out">−</button><button data-center>Centre</button></div><p><button data-clear>Clear marker</button></p><p data-map-status role="status"></p></aside></div>`;
  host.append(sheet);
  const map = document.createElementNS(ns,"svg");
  map.setAttribute("tabindex","0"); map.setAttribute("aria-label","Street map. Enter places a marker at the centre.");
  sheet.querySelector(".kade-map-chart")!.append(map);
  const base = svg("g",{},map);
  const route = svg("polyline",{class:"district-route"},map);
  const markers = svg("g",{class:"district-points"},map);
  const pin = svg("path",{d:shapes.marker,class:"district-pin",visibility:"hidden"},map);
  const arrow = svg("path",{d:"M0-7 5 5 0 3-5 5z",class:"district-player"},map);
  const status = sheet.querySelector<HTMLElement>("[data-map-status]")!;
  const legend = sheet.querySelector(".kade-map-filters")!;
  const hidden = new Set<DistrictPoint["kind"]>();
  const labels = {garage:"Garage",shop:"Shops",mission:"Objectives",car:"Your car",landmark:"Places"};
  for (const [kind,label] of Object.entries(labels)) {
    const item = document.createElement("label");
    const input = document.createElement("input");
    input.type="checkbox"; input.checked=true;
    const symbol = document.createElementNS(ns,"svg");
    symbol.setAttribute("viewBox","-8 -8 16 16");
    symbol.setAttribute("aria-hidden","true");
    svg("path",{d:shapes[kind as keyof typeof labels]},symbol);
    item.append(input,symbol,label); legend.append(item);
    input.onchange = () => {
      if (input.checked) hidden.delete(kind as DistrictPoint["kind"]); else hidden.add(kind as DistrictPoint["kind"]);
      drawPoints();
    };
  }

  let data: DistrictData = {}, frame: MapFrame | undefined, point: MapPoint | undefined;
  let lastX = Infinity, lastZ = Infinity, path: readonly MapPoint[] = [], routeDirty = true;
  const width = lay.W+50, depth = lay.D+100;
  let panX=0, panZ=19, zoom=1;
  function view() { map.setAttribute("viewBox",`${panX-width/zoom/2} ${panZ-depth/zoom/2} ${width/zoom} ${depth/zoom}`); }
  function drawBase() {
    base.replaceChildren();
    svg("rect",{x:-2500,y:-2500,width:5000,height:5000,class:"district-land"},base);
    svg("rect",{x:-2500,y:lay.D/2+13,width:5000,height:2500,class:"district-water"},base);
    const shore=lay.D/2+13;
    const waves=Array.from({length:4},(_,i)=>{
      const z=shore+10+i*7;
      return `M${-lay.W/2} ${z}h54m10 0h42m17 0h66m23 0h52m9 0h60`;
    }).join(" ");
    svg("path",{d:waves,class:"district-waves"},base);
    svg("text",{x:lay.W/2-33,y:shore+23,class:"district-river-label"},base).textContent="EAST RIVER";
    svg("text",{x:lay.W/2-9,y:-lay.D/2-13,class:"district-compass"},base).textContent="N ↑";
    svg("rect",{x:-lay.W/2,y:-lay.D/2,width:lay.W,height:lay.D+13,class:"district-roads"},base);
    for (const b of lay.blocks) {
      svg("rect",{x:b.x0,y:b.z0,width:b.x1-b.x0,height:b.z1-b.z0,class:"district-block "+b.kind},base);
      if (b.kind === "P") {
        const lake = Array.from({length:72},(_,i) => {
          const t=i/72*Math.PI*2,r=1+.16*Math.sin(2*t+1)+.09*Math.sin(3*t+4)+.05*Math.sin(t*5);
          return `${(b.x0+b.x1)/2+4+Math.cos(t)*25*r},${(b.z0+b.z1)/2+1+Math.sin(t)*13.5*r}`;
        }).join(" ");
        svg("polygon",{points:lake,class:"district-water"},base);
      }
    }
    for (const b of data.buildings ?? []) svg("rect",{x:b.x0,y:b.z0,width:b.x1-b.x0,height:b.z1-b.z0,class:"district-house"},base);
    for (const [i,z] of lay.Z.entries()) {
      const name=data.streets?.eastWest?.[i];
      if (name) svg("text",{x:-lay.W/2+12,y:z+1.6},base).textContent=name;
    }
    for (const [i,x] of lay.X.entries()) {
      const name=data.streets?.northSouth?.[i], z=-lay.D/2+20;
      if (name) svg("text",{x,y:z,transform:`rotate(-90 ${x} ${z})`},base).textContent=name;
    }
  }
  let mission:DistrictPoint|undefined;
  function drawPoints() {
    markers.replaceChildren();
    for (const entry of [...(mission?[mission]:[]), ...(data.points ?? []), ...(data.ownCar ? [data.ownCar] : [])]) {
      if (hidden.has(entry.kind)) continue;
      const group=svg("g",{transform:`translate(${entry.x} ${entry.z})`},markers);
      svg("path",{d:shapes[entry.kind]},group);
      svg("title",{},group).textContent=entry.label;
    }
  }
  function mark(next?:MapPoint) {
    if(next){
      next=closest(lay,next)?.point??next;
    }
    point=next;
    routeDirty=true;
    pin.setAttribute("visibility",next?"visible":"hidden");
    if (next) pin.setAttribute("transform",`translate(${next.x} ${next.z})`);
    status.textContent=next?"Marker set":"Marker cleared";
    refresh();
  }
  const network=roadsFor(lay);
  let lastDraw=-Infinity, revision=-1;
  function refresh(state?:MapFrame) {
    if (state) frame=state;
    if (revision!==network.revision) {revision=network.revision;routeDirty=true;}
    if (!frame) return;
    const now=performance.now();
    if (now-lastDraw<100 && !routeDirty) return;
    lastDraw=now;
    if (!sheet.hidden) arrow.setAttribute("transform",`translate(${frame.x} ${frame.z}) rotate(${frame.heading*180/Math.PI})`);
    if (!routeDirty && (!point || Math.hypot(frame.x-lastX,frame.z-lastZ)<4)) return;
    routeDirty=false; lastX=frame.x; lastZ=frame.z;
    path=point?streetRoute(lay,frame,point):[];
    route.setAttribute("points",path.map(p=>`${p.x},${p.z}`).join(" "));
  }
  function magnify(factor:number) { zoom=clamp(zoom*factor,.7,6); view(); }
  function center() { panX=frame?.x??0; panZ=frame?.z??19; view(); }
  function world(e:PointerEvent) {
    const matrix=map.getScreenCTM();
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix?.inverse());
  }
  let drag:{x:number;y:number;moved:boolean;id:number}|undefined;
  map.onpointerdown=e=>{ if(e.button!==0)return; drag={x:e.clientX,y:e.clientY,moved:false,id:e.pointerId}; map.setPointerCapture(e.pointerId); };
  map.onpointermove=e=>{
    if(!drag || e.pointerId!==drag.id)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved && Math.hypot(dx,dy)<4)return;
    const scale=map.getScreenCTM()?.a??1;
    panX-=dx/scale; panZ-=dy/scale;
    drag.x=e.clientX; drag.y=e.clientY; drag.moved=true; view();
  };
  map.onpointerup=e=>{ if(drag?.id===e.pointerId&&!drag.moved) { const p=world(e); mark({x:p.x,z:p.y}); } drag=undefined; };
  map.onpointercancel=()=>{drag=undefined;};
  map.onwheel=e=>{e.preventDefault();magnify(e.deltaY<0?1.12:.89);};
  map.onkeydown=e=>{
    const step=18/zoom;
    if(e.key==="ArrowUp")panZ-=step; else if(e.key==="ArrowDown")panZ+=step;
    else if(e.key==="ArrowLeft")panX-=step; else if(e.key==="ArrowRight")panX+=step;
    else if(e.key==="Enter")mark({x:panX,z:panZ});
    else if(e.key==="+"||e.key==="=")magnify(1.3);
    else if(e.key==="-")magnify(.77); else return;
    e.preventDefault();view();
  };
  sheet.querySelector<HTMLButtonElement>("[data-close]")!.onclick=close;
  sheet.querySelector<HTMLButtonElement>("[data-clear]")!.onclick=()=>mark();
  sheet.querySelector<HTMLButtonElement>("[data-center]")!.onclick=center;
  for(const button of sheet.querySelectorAll<HTMLButtonElement>("[data-zoom]"))button.onclick=()=>magnify(Number(button.dataset.zoom));
  drawBase();view();
  return {
    element:sheet,
    mission(target?:MapPoint,arms=false) {
      const follow=arms || !point || point===mission;
      mission=target?{id:arms?"arms":"pickup",kind:"mission",label:arms?"Harbor Arms":"Night pickup",x:target.x,z:target.z}:undefined;
      drawPoints();
      if (follow) {
        point=mission;
        routeDirty=true;
        pin.setAttribute("visibility","hidden");
      }
    },
    open(){sheet.hidden=false; routeDirty=true; refresh(); map.focus();},
    close(){sheet.hidden=true;},
    data(value:DistrictData){data=value;drawBase();drawPoints();},
    refresh,
    get route(){return path;},
  };
}
