import type { SaveEntry, SaveSlot, SaveSystem } from "./save.ts";

export interface WeaponItem { name: string; ammunition?: number; reserve?: number; available: boolean }
export type ShopKind = "Gun shop" | "Equipment" | "Clothing" | "Food" | "Garage";
export interface ShopItem { id: string; name: string; description?: string; price: number; owned?: boolean; equipped?: boolean }
export interface ShopState { name: string; kind: ShopKind; money: number; items: readonly ShopItem[] }
export interface PhoneEntry { id: string; name: string; detail: string }
export interface PhoneState { messages?: readonly PhoneEntry[]; contacts?: readonly PhoneEntry[] }

const iconPaths = [
  "M4 14v-5h3V5h3v3h3V5h3v4h4v7l-4 4H8z",
  "M4 18l3 2L20 7l-3-3z M7 14l4 4",
  "M3 7h17v5h-8l-2 7H6l2-7H3z",
  "M2 8h20v4H11l-2 6H5l1-6H2z M12 12v4h4",
  "M2 8h20v3H13l-3 7H6l1-7H2z M4 6h10",
  "M2 8h20v3h-5l-2 5h-4l1-5H2z M8 5h8 M11 5v3",
  "M7 9a5 5 0 1 0 10 0l-2-4H9z M10 5V2h5",
  "M3 12h18 M12 3v18 M7 7h10v10H7z",
];
const svgNS = "http://www.w3.org/2000/svg";
const dollars = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
export const moneyLabel = (value:number) => dollars.format(value);

export function makePanel(host:HTMLElement, label:string, close:()=>void, className:string) {
  const node=document.createElement("section");
  node.className="kade-extra "+className;
  node.hidden=true;
  const title=document.createElement("h2");
  title.textContent=label;
  const header=document.createElement("header");
  const button=document.createElement("button");
  button.type="button";button.textContent="Close";button.onclick=close;
  const body=document.createElement("div");
  body.className="kade-extra-body";
  header.append(title,button);node.append(header,body);host.append(node);
  return {node,title,body,button};
}

export function makeWheel(host:HTMLElement, choose:(slot:number)=>void) {
  const wheel=document.createElement("section");
  wheel.className="kade-wheel";wheel.hidden=true;wheel.setAttribute("aria-label","Equipment selector");
  const chart=document.createElementNS(svgNS,"svg");
  chart.setAttribute("viewBox","0 0 340 340");
  wheel.append(chart);
  const name=document.createElement("div");
  name.className="kade-wheel-readout";
  const title=document.createElement("strong"),ammo=document.createElement("span");
  name.append(title,ammo);wheel.append(name);host.append(wheel);
  let items:readonly WeaponItem[]=[], active=-1, original=-1;
  const parts:SVGGElement[]=[];
  const point=(angle:number,r:number)=>[170+Math.cos(angle)*r,170+Math.sin(angle)*r].join(" ");
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4-Math.PI/2, a=angle-.365, b=angle+.365;
    const group=document.createElementNS(svgNS,"g");
    group.setAttribute("role","button");group.setAttribute("aria-label","Equipment slot "+(i+1));group.setAttribute("tabindex","-1");
    const slice=document.createElementNS(svgNS,"path");
    slice.setAttribute("class","wheel-sector");
    slice.setAttribute("d",`M${point(a,161)}A161 161 0 0 1 ${point(b,161)}L${point(b,84)}A84 84 0 0 0 ${point(a,84)}Z`);
    const mark=document.createElementNS(svgNS,"path");
    mark.setAttribute("class","wheel-icon");
    const [x,y]=point(angle,124).split(" ").map(Number);
    mark.setAttribute("transform",`translate(${x-16} ${y-16}) scale(1.33)`);
    mark.setAttribute("d",iconPaths[i]);
    group.append(slice,mark);chart.append(group);parts.push(group);
    group.addEventListener("pointerenter",()=>select(i));
    group.addEventListener("click",()=>select(i));
  }
  function select(index:number) {
    if(active>=0)parts[active].classList.remove("is-active");
    active=index;
    if(active>=0)parts[active].classList.add("is-active");
    const item=items[active];
    title.textContent=item?.name??"Empty slot";
    ammo.textContent=item?.ammunition===undefined?"":`${item.ammunition} / ${item.reserve??0}`;
  }
  return {
    element:wheel,
    open(weapons:readonly WeaponItem[],slot:number){
      items=weapons;original=slot;wheel.hidden=false;
      for(let i=0;i<8;i++){
        parts[i].classList.toggle("is-empty",!items[i]?.available);
        parts[i].setAttribute("aria-label",items[i]?.name??"Empty slot");
      }
      select(slot>=0&&slot<8?slot:0);
    },
    stick(x:number,y:number){
      if(Math.hypot(x,y)<.38)return;
      const index=(Math.round((Math.atan2(-y,x)+Math.PI/2)/(Math.PI/4))+8)%8;
      if(index!==active)select(index);
    },
    close(commit:boolean){wheel.hidden=true;if(commit&&active!==original&&items[active]?.available)choose(active);},
  };
}

export function makeShop(host:HTMLElement, close:()=>void, transact:(action:"buy"|"equip",id:string)=>Promise<ShopState>|ShopState) {
  const panel=makePanel(host,"Shop",close,"kade-shop");
  let pending=false, epoch=0;
  function draw(state:ShopState) {
    panel.title.textContent=state.name;
    panel.body.replaceChildren();
    const summary=document.createElement("p");
    summary.className="kade-shop-summary";
    summary.textContent=`${state.kind} · Balance ${moneyLabel(state.money)}`;
    panel.body.append(summary);
    for(const item of state.items){
      const row=document.createElement("div"), label=document.createElement("strong"), detail=document.createElement("p");
      row.className="kade-store-row";label.textContent=item.name;detail.textContent=item.description??"";
      const button=document.createElement("button");
      button.textContent=item.equipped?"Equipped":item.owned?"Equip":"Buy";
      button.disabled=item.equipped===true || (!item.owned&&item.price>state.money);
      const note=document.createElement("span");
      note.textContent=item.owned?"Owned":moneyLabel(item.price);
      button.onclick=async()=>{
        if(pending)return;
        pending=true;button.disabled=true;
        const request=epoch;
        try{ const next=await transact(item.owned?"equip":"buy",item.id);if(request===epoch)draw(next); }
        catch(error){if(request===epoch){status.textContent=error instanceof Error?error.message:"Transaction failed";button.disabled=false;}}
        finally{pending=false;}
      };
      row.append(label,note,button,detail);panel.body.append(row);
    }
    const status=document.createElement("p");
    status.setAttribute("role","status");panel.body.append(status);
  }
  return {
    element:panel.node,
    open(state:ShopState){epoch++;draw(state);panel.node.hidden=false;panel.button.focus();},
    close(){epoch++;panel.node.hidden=true;},
  };
}

type App = "home" | "messages" | "contacts";
export function makePhone(host:HTMLElement, close:()=>void, action:(app:"map"|"camera"|"settings",id?:string)=>void, contact?:(id:string)=>void) {
  const panel=makePanel(host,"Phone",close,"kade-phone");
  let view:App="home",state:PhoneState={};
  function draw() {
    panel.body.replaceChildren();
    const apps=["Map","Messages","Contacts","Camera","Settings"] as const;
    if(view==="home"){
      const list=document.createElement("nav");
      list.setAttribute("aria-label","Phone apps");
      for(const app of apps){
        const button=document.createElement("button");
        button.textContent=app;
        button.onclick=()=>{
          if(app==="Messages"||app==="Contacts"){view=app==="Messages"?"messages":"contacts";draw();}
          else action(app==="Map"?"map":app==="Camera"?"camera":"settings");
        };
        list.append(button);
      }
      panel.body.append(list);return;
    }
    const back=document.createElement("button");
    back.textContent="Back to apps";back.onclick=()=>{view="home";draw();panel.body.querySelector("button")?.focus();};
    panel.body.append(back);
    const entries=state[view]??[];
    if(!entries.length){const empty=document.createElement("p");empty.textContent=view==="messages"?"No messages":"No contacts";panel.body.append(empty);}
    for(const entry of entries){
      const item=document.createElement("details"),name=document.createElement("summary"),detail=document.createElement("p");
      name.textContent=entry.name;detail.textContent=entry.detail;
      item.append(name,detail);
      if(view==="contacts"&&contact){const call=document.createElement("button");call.textContent="Call";call.onclick=()=>contact(entry.id);item.append(call);}
      panel.body.append(item);
    }
    back.focus();
  }
  return {element:panel.node,open(value:PhoneState){state=value;view="home";draw();panel.node.hidden=false;panel.body.querySelector("button")?.focus();},close(){panel.node.hidden=true;}};
}

export function makeSavePanel(host:HTMLElement, backend:SaveSystem, close:()=>void, loaded:()=>void) {
  const panel=makePanel(host,"Saved games",close,"kade-saves");
  let epoch=0, busy=false, overwrite:SaveSlot|undefined;
  async function update() {
    const request=++epoch, entries=await backend.list();
    if(request!==epoch)return;
    panel.body.replaceChildren();
    const status=document.createElement("p");status.setAttribute("role","status");
    const table=document.createElement("div");table.className="kade-save-list";
    panel.body.append(table,status);
    for(const entry of entries)row(entry,table,status);
  }
  function row(entry:SaveEntry,parent:HTMLElement,status:HTMLElement) {
    const {slot}=entry;
    const line=document.createElement("div");
    line.className="kade-save-row";
    const label=document.createElement("strong"), info=document.createElement("span");
    label.textContent=slot==="auto"?"Autosave":`Manual slot ${slot}`;
    info.textContent=entry.status==="ready"?new Date(entry.savedAt!).toLocaleString():entry.status==="empty"?"Empty":"Damaged · export available";
    line.append(label,info);parent.append(line);
    const buttons=document.createElement("div");line.append(buttons);
    function button(text:string,fn:()=>Promise<void>) {
      const control=document.createElement("button");control.textContent=text;
      control.onclick=async()=>{
        if(busy)return;
        busy=true;
        try{await fn();}
        catch(error){status.textContent=error instanceof Error?error.message:"Save operation failed";}
        finally{busy=false;}
      };
      buttons.append(control);
    }
    if(entry.status==="ready")button("Load",async()=>{await backend.load(slot);loaded();});
    if(entry.status!=="empty")button("Export",()=>backend.export(slot));
    if(slot==="auto"||entry.status==="damaged")return;
    button(entry.status==="empty"?"Save":"Overwrite…",async()=>{
      if(entry.status==="ready"&&overwrite!==slot){overwrite=slot;status.textContent=`Choose Overwrite again to replace slot ${slot}.`;return;}
      await backend.save(slot,overwrite===slot);overwrite=undefined;await update();
    });
    button("Import…",async()=>{
      const fileInput=document.createElement("input");fileInput.type="file";fileInput.accept=".json,application/json";
      if(entry.status==="ready"&&overwrite!==slot){overwrite=slot;status.textContent=`Choose Import again to replace slot ${slot}.`;return;}
      fileInput.onchange=async()=>{
        const file=fileInput.files?.[0];if(!file||busy)return;
        busy=true;
        try{await backend.import(slot,file,overwrite===slot);overwrite=undefined;await update();}
        catch(error){status.textContent=error instanceof Error?error.message:"Import failed";}
        finally{busy=false;}
      };
      fileInput.click();
    });
  }
  return {element:panel.node,open(){overwrite=undefined;panel.node.hidden=false;panel.button.focus();void update();},close(){epoch++;panel.node.hidden=true;}};
}
