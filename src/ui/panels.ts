import type { SaveEntry, SaveSlot, SaveSystem } from "./save.ts";

export interface WeaponItem { name: string; ammunition?: number; reserve?: number; available: boolean }
export type ShopKind = "Gun shop" | "Equipment" | "Clothing" | "Food" | "Garage";
export interface ShopItem { supply?:boolean; slot?:number; unavailable?:boolean; id: string; name: string; description?: string; price: number; owned?: boolean; equipped?: boolean }
export interface ShopState { name: string; kind: ShopKind; money: number; items: readonly ShopItem[]; notice?: string }
export interface PhoneEntry { id: string; name: string; detail: string }
export interface PhoneState { messages?: readonly PhoneEntry[]; contacts?: readonly PhoneEntry[] }

// Horizontal profiles in inventory order, with cutouts for the guards and stocks.
const iconPaths = [
  "M35 9Q35 5 40 5H44V19H46V3H54V19H56V5H63V19H65V9H70Q74 9 74 14V26L64 37V44H39V36L29 27V16Q29 12 34 14L43 21H57V24H42L35 20Z",
  "M4 25L9 20H36V14H40V19H96Q89 29 72 30H41V35H36V30H9Z M11 24V26H14V24ZM29 24V26H32V24Z",
  "M9 32L47 20Q57 16 85 11Q91 10 93 16Q95 22 88 23L51 27L11 36L12 39L7 40L4 32Z",
  "M21 8H26V5H30V8H74V5H78V8H83V18H78V21H54L51 28H39L35 41H21L26 24L21 21H17V17H20ZM41 21L40 26H49L51 21H46L45 25L43 21ZM25 11V16H27V11ZM29 11V16H31V11Z",
  "M4 14H27V10H34V6H41V10H68V7H72V11H80V14H94V18H81V22H65V26L68 39H58L55 24H50L48 29H39L36 38H26L31 22H21L5 29ZM8 17V24L22 18V17ZM40 23L39 27H46L48 23Z",
  "M3 27L26 17H32V14H91V11H94V18H75V23H69V26H49V23H43L39 29H31L27 26L6 37ZM32 23V27H38L40 23Z",
  "M1 18L24 14H31L34 10H38V6H51V11H55V14H73V11H76V16H93V14H99V20H75V23H57L53 25Q53 31 60 36L53 41Q46 36 45 26H42L40 30H34L30 39L23 37L27 25L23 22L2 29ZM33 24V28H39L41 24ZM38 12V14H48V12Z",
  "M45 3H55V7H54V14Q54 18 60 22V41Q60 44 56 44H44Q40 44 40 41V22Q46 18 46 14V7H45ZM43 25V36H57V25Z",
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
  const route=document.createElement("small");route.textContent="G  /  Route to gun shop";
  name.append(title,ammo,route);wheel.append(name);host.append(wheel);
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
    mark.setAttribute("transform",`translate(${x-31} ${y-14.25}) scale(.62)`);
    mark.setAttribute("d",iconPaths[i]);
    const accent=document.createElementNS(svgNS,"path");
    accent.setAttribute("class","wheel-rim");
    accent.setAttribute("d",`M${point(a,162)}A162 162 0 0 1 ${point(b,162)}`);
    const label=document.createElementNS(svgNS,"text");
    label.setAttribute("class","wheel-key");
    label.setAttribute("x",String(x));label.setAttribute("y",String(y+22));
    label.textContent=String(i+1);
    group.append(slice,accent,mark,label);chart.append(group);parts.push(group);
    group.addEventListener("pointerenter",()=>{if(!document.pointerLockElement)select(i)});
    group.addEventListener("click",()=>{if(!document.pointerLockElement)select(i)});
  }
  function select(index:number) {
    if(active>=0)parts[active].classList.remove("is-active");
    active=index;
    if(active>=0)parts[active].classList.add("is-active");
    const item=items[active];
    title.textContent=item?.name??"Empty slot";
    ammo.textContent=!item?.available?"Not acquired":item.ammunition===undefined?"":`${item.ammunition} / ${item.reserve??0}`;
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
    close(commit:boolean){wheel.hidden=true;if(commit&&active!==original&&items[active])choose(active);},
  };
}

export function makeShop(host:HTMLElement, close:()=>void, transact:(action:"buy"|"equip",id:string)=>Promise<ShopState>|ShopState) {
  const panel=makePanel(host,"Shop",close,"kade-shop");
  let pending=false, epoch=0, supplies=true;
  function draw(state:ShopState) {
    panel.title.textContent=state.name;
    panel.body.replaceChildren();
    const summary=document.createElement("p");
    summary.className="kade-shop-summary";
    summary.textContent=`${state.kind} · Balance ${moneyLabel(state.money)}`;
    panel.body.append(summary);
    const arms=state.kind==="Gun shop" && state.items.some(i=>i.supply);
    if(arms){
      const tabs=document.createElement("div");
      tabs.className="kade-stock";
      for(const category of [true,false]){
        const tab=document.createElement("button");
        tab.textContent=category?"Ammo & armour":"Weapons";
        tab.setAttribute("aria-pressed",String(category===supplies));
        tab.onclick=()=>{
          supplies=category;draw(state);panel.node.scrollTop=0;
          panel.body.querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus();
        };
        tabs.append(tab);
      }
      summary.prepend(tabs);
    }
    for(const item of state.items){
      if(arms && !!item.supply!==supplies)continue;
      const row=document.createElement("div"), label=document.createElement("strong"), detail=document.createElement("p");
      row.className="kade-store-row";label.textContent=item.name;detail.textContent=item.description??"";
      const button=document.createElement("button");
      button.dataset.item=item.id;
      button.textContent=item.unavailable?(item.id==="armour"?"Full":"Unavailable"):item.equipped?"Equipped":item.owned?"Equip":"Buy";
      button.disabled=!!item.unavailable || item.equipped===true || (!item.owned&&item.price>state.money);
      const note=document.createElement("span");
      note.textContent=item.owned?"Owned":moneyLabel(item.price);
      button.onclick=async()=>{
        if(pending || !button.isConnected || panel.node.hidden)return;
        pending=true;button.disabled=true;
        const request=epoch;
        try{ const next=await transact(item.owned?"equip":"buy",item.id);if(request===epoch){
          draw(next);
          const receipt=panel.body.querySelector<HTMLElement>("[role=status]")!;
          receipt.textContent=next.notice ?? (next.money<state.money?"Purchased · "+item.name:item.owned?"Equipped · "+item.name:"Purchase declined");
          const current=Array.from(panel.body.querySelectorAll<HTMLButtonElement>("[data-item]")).find(b=>b.dataset.item===item.id);
          (current&&!current.disabled?current:panel.button).focus({preventScroll:true});
        } }
        catch(error){if(request===epoch){status.textContent=error instanceof Error?error.message:"Transaction failed";button.disabled=false;}}
        finally{pending=false;}
      };
      if(item.slot!==undefined){
        const svg=document.createElementNS(svgNS,"svg"),icon=document.createElementNS(svgNS,"path");
        svg.setAttribute("viewBox","0 0 100 46");icon.setAttribute("d",iconPaths[item.slot]);
        svg.append(icon);label.prepend(svg);
      }
      row.append(label,note,button,detail);panel.body.append(row);
    }
    const status=document.createElement("p");
    status.setAttribute("role","status");summary.after(status);
  }
  return {
    element:panel.node,
    open(state:ShopState){epoch++;supplies=true;draw(state);panel.node.hidden=false;panel.node.scrollTop=0;panel.button.focus();},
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
