// Software-browser fixture. The full game and its GPU are not initialized here.
import { createSave } from "../../../src/ui/save.ts";
import { createUI } from "../../../src/ui/ui.ts";
import type { Settings, UIFrame } from "../../../src/ui/ui.ts";

const road = 11.4, columns = [92, 104, 92], rows = [66, 66];
const W = 333.6, D = 166.2, X = [-161.1, -57.7, 57.7, 161.1], Z = [-77.4, 0, 77.4];
const blocks = rows.flatMap((_, j) => columns.map((_, i) => ({
  kind: ["SPD", "GSS"][j][i],
  x0: X[i] + road / 2, x1: X[i + 1] - road / 2,
  z0: Z[j] + road / 2, z1: Z[j + 1] - road / 2,
})));
const trace: string[] = [];
const canvas = document.createElement("canvas");
canvas.id = "fixture-city";
canvas.width = innerWidth;
canvas.height = innerHeight;
canvas.style.cssText = "width:100%;height:100%;object-fit:cover";
document.body.prepend(canvas);
const picture = new Image();
picture.src = "./fixture-city.jpg";
picture.onload = () => {
  const scale = Math.max(canvas.width / picture.width, canvas.height / picture.height);
  const w = picture.width * scale, h = picture.height * scale;
  canvas.getContext("2d")?.drawImage(picture, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
};
const genre = new URLSearchParams(location.search).has("genre");
const supportedSettings: (keyof Settings)[] = ["quality","aspect","textures","shadowSoftness","water","grass","particles","postEffects","antialiasing","renderScale","autoSharpness","targetFps","shadows","reflections","ambientShade","brightness","viewDistance","people","traffic","variety","timeOfDay","timeSpeed","fov","footFov","drivingFov","cameraDistance","drivingCameraDistance","sensitivity","invert","motion","master","voices","engine","city","music","vibration","hudVitals","hudWanted","hudMoney","hudAmmo"];
let equipped = 0;
const shop = {name:"Rivet Counter",kind:"Equipment" as const,money:380,items:[
  {id:"vest",name:"Work vest",description:"Reinforced lining",price:120,owned:false,equipped:false},
  {id:"light",name:"Pocket torch",description:"Everything becomes a night job eventually.",price:25,owned:true,equipped:false},
  {id:"kit",name:"Field kit",description:"Pouches and weatherproof sleeves",price:520,owned:false,equipped:false},
]};
const ui = createUI({
  plan: { road, walk: 4.4 }, lay: { W, D, X, Z, blocks },
  onResume: () => trace.push("resume"), onPause: () => trace.push("pause"),
  onRestart: () => trace.push("restart"), sound: { start: () => { trace.push("sound"); } },
  apply: (_, changed) => trace.push(changed ?? "apply"), supportedSettings:new URLSearchParams(location.search).has("minimal")?[]:supportedSettings,
  ...(genre?{
    measureQuality: async()=>({fps:71,sampleCount:42}),
    district:{
      streets:{eastWest:["Foundry Street","Pike Street","Dock Road"],northSouth:["West Slip","Anchor Avenue","Orchard Avenue","East Slip"]},
      buildings:blocks.filter(block=>block.kind!=="P").flatMap(block=>Array.from({length:10},(_,i)=>{
        const x=block.x0+6+(i%5)*16,z=block.z0+7+(i>=5?39:0);
        return{x0:x,x1:x+12,z0:z,z1:z+13};
      })),
      points:[
        {id:"garage",kind:"garage" as const,label:"Garage",x:-140,z:57},
        {id:"rivet",kind:"shop" as const,label:"Rivet Counter",x:-72,z:-68},
        {id:"signal",kind:"mission" as const,label:"Meet the courier",x:137,z:11},
        {id:"park",kind:"landmark" as const,label:"Park",x:10,z:-34},
      ],
      ownCar:{id:"car",kind:"car" as const,label:"Your car",x:-81,z:74},
    },
    weapons:{
      items:()=>["Hands","Utility blade","Sidearm","Compact","Pump gun","Long gun","Thrown","Tool"].map((name,i)=>({name,ammunition:i>1&&i<7?12-i:undefined,reserve:24,available:i!==6})),
      active:()=>equipped,equip:(slot:number)=>{equipped=slot;trace.push("equip "+slot);},
      timeScale:(scale:number)=>trace.push("time "+scale),
    },
    shop:(action:"buy"|"equip",id:string)=>{
      const item=shop.items.find(item=>item.id===id)!;
      if(action==="buy"){shop.money-=item.price;item.owned=true;}
      else item.equipped=true;
      return shop;
    },
    phone:{read:()=>({messages:[{id:"m1",name:"Mara",detail:"Follow the water. Stop at the first light."}],contacts:[{id:"mara",name:"Mara",detail:"Dispatch"}]}),contact:(id:string)=>trace.push("call "+id)},
    saving:{player:innerWidth===1470?"fixture":`fixture-${innerWidth}`,newGame:()=>trace.push("new game")},
  }:{}),
});
const state: UIFrame = {
  x: -80, z: 77, heading: -Math.PI / 2,
  traffic: [{ x: -57, z: 25 }, { x: 0, z: 0 }, { x: 140, z: 77 }, { x: 58, z: -65 }],
  street: "Waterfront Drive", speedKmh: 47, gear: 3, fps: 60,
  subtitle: "Tell him the garage is closed.",
  ...(genre?{health:78,armour:60,stamina:48,money:380,wanted:2,ammunition:9,reserve:24}:{}),
};
const ready = () => void ui.ready().then(() => trace.push("ready"));
ui.save?.collect(()=>({place:{x:state.x,y:0,z:state.z},heading:state.heading,car:null,money:380,weapons:[],health:78,armour:60,clothes:[],hour:18,wanted:0,statistics:{},settings:ui.settings}));
ui.save?.restore(game=>{trace.push("restored "+game.money);});
Object.assign(globalThis, { ui, state, trace, ready, shop, createSave });
ui.progress(.63, "Waking people up");
ui.hint("Get out","vehicle");
requestAnimationFrame(function animate() {
  ui.frame(state);
  requestAnimationFrame(animate);
});
