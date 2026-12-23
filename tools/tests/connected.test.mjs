import {test} from "node:test";
import assert from "node:assert/strict";
import {Group,Mesh,BoxGeometry} from "three/webgpu";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {NightPickup} from "../../src/world/night-pickup.ts";
import {ShopRooms} from "../../src/world/shop-rooms.ts";
import {Room} from "../../src/network/room.ts";
import {roadsFor} from "../../src/world/roads.ts";
import {streetRoute} from "../../src/ui/district.ts";

test("the pickup needs a purchase, parking and an uninterrupted wait, paid once across reloads",()=>{
 const diner={shop:"diner",x:0,z:0}, stop={x:20,z:20}, car={pos:stop,v:0};
 const job=new NightPickup([diner],stop);
 assert.equal(job.target,diner);
 job.purchase("bread",diner);
 assert.equal(job.step(4,car,0,false),false);
 job.purchase("coffee",diner);
 assert.equal(job.target,stop);
 assert.equal(job.step(2,car,0,false),false);
 assert.equal(job.step(2,car,1,false),false);
 assert.equal(job.step(2,car,0,false),false);
 assert.equal(job.step(1,car,0,true),false);
 const restored=new NightPickup([diner],stop);
 restored.restore(job.stage);
 assert.equal(restored.step(1,car,0,false),false);
 assert.equal(restored.step(2,car,0,false),true);
 job.restore(restored.stage);
 assert.equal(job.step(5,car,0,false),false);
 assert.equal(job.target,undefined);
});
test("the first pickup receipt survives saves and changes the stop without repeating the reward",()=>{
 const diner={shop:"diner",x:0,z:0}, grocery={shop:"deli",counter:{},x:1,z:1};
 const stop={x:20,z:20}, car={pos:stop,v:0}, job=new NightPickup([diner,grocery],stop);
 assert.equal(job.purchase("coffee",grocery),true);
 assert.equal(job.purchase("coffee",diner),false);
 const restored=new NightPickup([diner,grocery],stop);
 restored.restore(job.stage,job.receipt);
 assert.equal(restored.receipt,"deli");
 assert.equal(restored.step(1.9,car,0,false),false);
 assert.equal(restored.step(1,car,1,false),false);
 assert.equal(restored.step(2,car,0,false),true);
 job.restore(restored.stage,restored.receipt);
 assert.equal(job.step(4,car,0,false),false);
});
test("district route goes around a closed road and returns after reopening",()=>{
 const grid={X:[0,10,20,30],Z:[0,10]},g=roadsFor(grid);
 const route=()=>streetRoute(grid,{x:1,z:0},{x:29,z:0});
 assert.ok(route().every(p=>p.z===0));
 g.close(1,2,true);
 assert.ok(route().some(p=>p.z===10));
 g.close(1,2,false);
 assert.ok(route().every(p=>p.z===0));
});
test("room geometry survives a move between shared shops, then disposes once",async()=>{
 const scene=new Group(), model=new Group(), geom=new BoxGeometry();
 let disposals=0;
 geom.addEventListener("dispose",()=>disposals++);
 for(const name of ["near","mid"]){const m=new Mesh(geom);m.name=name;model.add(m);}
 const rooms=new ShopRooms(scene,{loadAsync:async()=>({scene:model})},"",[{house:"one",file:"shop.glb"}],
 [0,120].map(x=>({house:"one",x,y:0,z:0,angle:0})),x=>x);
 const type=rooms.types.get("one");
 await rooms.load(type);
 for(const x of [0,120,0,120]){rooms.look({x,z:0});assert.equal(scene.children.length,1);}
 assert.equal(disposals,0);
 rooms.look({x:300,z:0});
 assert.equal(disposals,1);
 assert.equal(type.state,"idle");
 assert.equal(scene.children.length,0);
});
test("the streamed grocery removes the redundant case and keeps the rest of the room",async()=>{
 const scene=new Group(), model=new Group();
 const shelf=new BoxGeometry(1,2,.2).translate(-2,1,-2.9);
 const redundantCase=new BoxGeometry(1,1,.4).translate(.6,.5,-1.5);
 const ceilingLight=new BoxGeometry(.6,.04,.2).translate(.6,2.4,-1.5);
 for(const name of ["near","mid"]){
  const mesh=new Mesh(mergeGeometries([shelf,redundantCase,ceilingLight]));
  mesh.name=name;
  model.add(mesh);
 }
 const house="orchard-deli";
 const rooms=new ShopRooms(scene,{loadAsync:async()=>({scene:model})},"",[{house,file:"shop.glb"}],[],x=>x);
 await rooms.load(rooms.types.get(house));
 for(const mesh of model.children){
  const index=[...mesh.geometry.index.array];
  assert.equal(index.length,shelf.index.count+ceilingLight.index.count);
  assert.ok(index.every(i=>i<24 || i>=48));
 }
});
test("room authority bounds movement, rejects replay and releases stale slots",()=>{
 const room=new Room();
 assert.ok(room.join("a")&&room.join("b"));
 assert.ok(!room.join("a"));
 assert.ok(!room.input("a",1,NaN,0,false));
 assert.ok(room.input("a",1,99,99,true));
 assert.ok(!room.input("a",1,0,0,false));
 room.step(.1);
 const [a,b]=room.snapshot();
 assert.ok(Math.hypot(a.x,a.z)<=.701);
 assert.equal(b.x,0);
 room.step(.5);
 assert.equal(room.snapshot()[0].x,a.x);
 room.step(6);
 assert.equal(room.size,0);
 assert.ok(room.join("a"));
});

test("two independent clients share server snapshots and cannot impersonate each other",async t=>{
  const {createServer}=await import('node:http');
  const {session}=await import('../../src/network/session.mjs');
  const server=createServer(session());
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const send=body=>fetch('http://127.0.0.1:'+server.address().port+'/session',{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)
  });
  const a=await (await send({join:true})).json(), b=await (await send({join:true})).json();
  assert.notEqual(a.id,b.id);
  assert.equal((await send({token:a.id,seq:1,x:1,z:0})).status,401);
  assert.equal((await send({token:a.token,seq:1,x:1,z:0})).status,200);
  await new Promise(resolve=>setTimeout(resolve,130));
  const {players}=await (await send({token:b.token,seq:1,x:0,z:0})).json();
  assert.equal(players.length,2);
  assert.ok(players.find(p=>p.id===a.id).x>0);
  assert.ok(!JSON.stringify(players).includes(a.token));
  await send({token:a.token,leave:true});
  assert.equal((await send({token:a.token,seq:2,x:0,z:0})).status,401);
});
test('streamed instance buffers retire once, retain damage and rejoin the same scene',async()=>{
  const {Kit}=await import('../../src/world/kit.ts');
  const {InstancedMesh,Vector3,Matrix4}=await import('three/webgpu');
  const kit=new Kit(null,''), scene=new Group();
  kit.bake(scene);
  const im=new InstancedMesh(new BoxGeometry(),undefined,1);
  im.userData={levels:true,which:'near'};
  im.computeBoundingSphere();
  scene.add(im);
  kit.meshes.push(im);
  let disposed=0;
  im.addEventListener('dispose',()=>disposed++);
  const eye=new Vector3(110,0,0);
  kit.look(eye);kit.look(eye);
  assert.equal(disposed,1);
  assert.equal(scene.children.length,0);
  im.setMatrixAt(0,new Matrix4().makeScale(0,0,0));
  kit.look(eye.set(5,0,0));
  assert.equal(im.parent,scene);
  assert.equal(im.instanceMatrix.array[0],0);
  assert.equal(im.visible,true);
});
