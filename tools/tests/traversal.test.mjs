import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Object3D, PerspectiveCamera, Vector3} from 'three/webgpu';
import {Physics,RAPIER,STEP} from '../../src/world/physics.ts';
import {Player} from '../../src/world/player.ts';
import {Hero,HERO_ACTIONS,Stride} from '../../src/world/hero.ts';
import {HeroSurface} from '../../src/world/hero-surface.ts';
import {footSurface,lay,plan,QUAY} from '../../src/world/city.ts';
import {shoreGain} from '../../src/world/harbor-audio.ts';
import {createKeys} from '../../src/ui/keys.ts';
import {Crowd} from '../../src/world/people.ts';
import {shutterBlocked} from '../../src/world/shutter.ts';
import {loadSettings,saveSettings,presets} from '../../src/ui/settings.ts';
await RAPIER.init();

function walker(physics, x=0, y=.04, z=0) {
  const world=physics.world;
  const body=world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(x,y+.9,z));
  const shape=world.createCollider(RAPIER.ColliderDesc.capsule(.6,.3),body);
  const walk=world.createCharacterController(.02);
  walk.enableSnapToGround(.3);
  const controls={x:0,y:0,lookX:0,lookY:0,run:false,jump:false};
  const player=Object.assign(Object.create(Player.prototype),{
    physics,body,shape,walk,track:physics.track(body),at:new Vector3(x,y,z),vel:new Vector3(),look:new Vector3(),yaw:0,pitch:0,face:Math.PI,
    clock:0,fall:0,sink:0,health:100,hurtAt:-99,blow:0,opt:{sense:1,invert:1,far:1},
    keys:{axis:()=>controls,pressed(action){
      if(action!=='jump' || !controls.jump)return false;
      controls.jump=false;
      return true;
    }},
    on:(action)=>action==='run' && controls.run || action==='forward' && controls.y>0,
  });
  physics.before.push(dt=>player.step(dt));
  const step=(frames)=>{for(let i=0;i<frames;i++)physics.step(STEP);};
  return {player,controls,step,close(){walk.free();world.free();}};
}

test('walking clears a sensor in the entrance, stops cycling at a solid fixture and reverses',()=>{
  const physics=new Physics(), world=physics.world;
  physics.box(0,-.5,0,3,.5,5);
  physics.box(0,.7,-1.5,1,.7,.1);
  world.createCollider(RAPIER.ColliderDesc.capsule(.55,.28).setTranslation(0,.85,.25).setSensor(true));
  const {player,controls,step,close}=walker(physics,0,.18,1.2);
  controls.y=1;
  step(150);
  assert.ok(player.at.z > -1.13 && player.at.z < -1.02, "expected the player to reach the fixture, got " + player.at.toArray());
  assert.ok(Math.abs(player.travelZ) < .03);
  controls.y=-1;
  step(55);
  assert.ok(player.at.z > 0 && player.travelZ > 1.4);
  controls.y=0;
  step(55);
  assert.ok(Math.abs(player.travelZ) < .003);
  close();
});

test('partial stick travel, running and moving aim survive neutral stick and mouse handoff',()=>{
  const physics=new Physics();
  physics.box(0,-.5,0,12,.5,12);
  const {player,controls,step,close}=walker(physics);
  controls.y=.4;
  step(45);
  const start=player.at.z;
  step(30);
  const pace=(start-player.at.z)/(30*STEP);
  assert.ok(pace>.48 && pace<.64, `partial stick moved ${pace} m/s`);
  controls.y=0;
  controls.x=.5;
  controls.lookX=.6;
  player.weaponAim=true;
  player.zoom=2;
  step(30);
  assert.ok(Math.abs(player.yaw+.3)<1e-8);
  assert.ok(Math.abs(player.face-player.yaw-Math.PI)<1e-8);
  assert.ok(Math.hypot(player.travelX,player.travelZ)>.62);
  controls.lookX=0;
  player.lookBy(.2,-.2);
  step(3);
  assert.ok(Math.abs(player.yaw+.4)<1e-8);
  assert.ok(Math.abs(player.pitch-.1)<1e-8);
  player.weaponAim=false;
  player.yaw=0;
  controls.run=true;
  controls.x=0;
  controls.y=1;
  step(55);
  const before=player.at.clone();
  step(30);
  const run=before.distanceTo(player.at)/(30*STEP);
  assert.ok(run>3.5 && run<5, `running moved ${run} m/s at ${player.at.toArray()}`);
  close();
});

test('cadence advances with distance, and a planted turn can advance without translation',()=>{
  for(const hz of [30,60,120]){
    const stride=new Stride();
    for(let i=0;i<hz;i++)stride.update(1.5,1/hz,2,0);
    assert.ok(Math.abs(stride.phase-.75)<1e-8);
    stride.update(0,1/hz,2,0);
    assert.ok(Math.abs(stride.phase-.75)<1e-8);
    stride.update(0,1/hz,2,.2);
    assert.ok(Math.abs(stride.phase-.846)<1e-8);
  }
});

// Use the shipped bind transforms and pose libraries without loading GPU textures.
function heroRig(vera, ground) {
  const file = name => new URL('../../public/city/hero/' + name, import.meta.url);
  const bytes = readFileSync(file(vera ? 'vera.glb' : 'player.glb'));
  const gltf = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const nodes = gltf.nodes.map(data => {
    const node = new Object3D();
    node.name = data.name;
    if (data.translation) node.position.fromArray(data.translation);
    if (data.rotation) node.quaternion.fromArray(data.rotation);
    if (data.scale) node.scale.fromArray(data.scale);
    if (data.matrix) node.matrix.fromArray(data.matrix).decompose(node.position,node.quaternion,node.scale);
    return node;
  });
  gltf.nodes.forEach(({children}, index) => { for (const child of children ?? []) nodes[index].add(nodes[child]); });
  const model = new Object3D();
  model.add(...gltf.scenes[gltf.scene ?? 0].nodes.map(index => nodes[index]));
  const library = JSON.parse(readFileSync(file(vera ? 'vera.json' : 'motion.json')));
  return new Hero(model, library, new HeroSurface(), ground, vera);
}

for (const vera of [false, true]) test(`${vera ? 'Vera' : 'Kade'} plants the same walking cadence at 30, 60 and 120 Hz`, t => {
  for (const hz of [30,60,120]) {
    const dt = 1 / hz, seen = new Vector3(0,.9,0);
    const hero = heroRig(vera, () => 0);
    const player = Object.assign(Object.create(Player.prototype), {
      hero, me:{}, camera:new PerspectiveCamera(), health:100, hurtAt:-99,
      fall:0, sink:0, clock:0, pitch:0, face:Math.PI,
    });
    const steps = [];
    let frame = 0, drift = 0, speed = 0;
    player.snd = {step(surface,damp,foot,pace) { steps.push({frame,foot,surface,speed: pace}); }};
    // Rapier input and blocked movement are exercised above. Feed the same
    // interpolated path to each rig here to isolate differences in render cadence.
    const draw = (seconds, target = 0) => {
      for (const end = frame + Math.round(seconds * hz); frame < end; frame++) {
        speed += (target - speed) * (1 - Math.exp(-7 * dt));
        seen.z -= speed * dt;
        player.clock += dt;
        player.travelZ = -speed;
        player.pose(dt,seen,Math.abs(speed));
        for (const foot of hero.feet) {
          if (foot.active && !foot.settling) drift = Math.max(drift, Math.hypot(foot.anchor.x-foot.last.x,foot.anchor.z-foot.last.z));
        }
      }
    };
    draw(.4);
    draw(.1,1.5);
    assert.ok(hero.stride.motion < .5, `start weight at ${hz} Hz`);
    draw(.8,1.5);
    const start = seen.z, first = steps.length;
    draw(4,1.5);
    assert.ok(Math.abs(start - seen.z - 6) < .01);
    assert.equal(hero.stride.low,0);
    assert.equal(hero.stride.high,0);
    const walking = steps.slice(first);
    assert.ok(walking.length >= 7 && walking.length <= 8, `walk steps at ${hz} Hz: ${walking.length}`);
    for (let i = 1; i < walking.length; i++) {
      assert.notEqual(walking[i].foot,walking[i-1].foot);
      assert.ok(Math.abs((walking[i].frame-walking[i-1].frame)/hz - 1.57/3) <= 1/hz + .01);
    }
    t.diagnostic(`${hz} Hz: ${(start-seen.z).toFixed(3)} m / 4 s, ${walking.length} contacts, max anchor error ${drift.toFixed(3)} m`);
    assert.ok(drift < .04, `foot anchor error at ${hz} Hz: ${drift.toFixed(3)} m`);
    draw(1.6,4.9);
    assert.ok(hero.stride.low >= 2);
    draw(.8,1.5);
    assert.ok(hero.stride.blend < .05);
    player.weaponAim = true;
    draw(.8,-1.5);
    assert.ok(hero.aimWeight > .9);
    draw(.6);
    const stopped = steps.length;
    draw(.8);
    assert.equal(steps.length,stopped);
    assert.ok(hero.stride.motion < .01);
    player.fall = 2;
    draw(.7,1.5);
    assert.equal(steps.length,stopped,'no gait contacts on takeoff or in flight');
    player.fall = 0;
    player.frozen = true;
    draw(1.2,1.5);
    assert.equal(steps.length,stopped,'no footfall audio during pause');
    player.frozen = false;
    player.car = {};
    draw(1.2,1.5);
    assert.equal(steps.length,stopped,'no footfall audio while seated');
  }
});

test('Harbor footsteps classify the park, lake, street and quay and the surf falls away with distance', () => {
  const park = lay.blocks.find(block => block.kind === 'P');
  const x = (park.x0+park.x1)/2+4, z = (park.z0+park.z1)/2+1;
  assert.equal(footSurface(x,plan.kerb,z),'wet');
  assert.equal(footSurface(park.x0+6,plan.kerb,park.z0+6),'grass');
  assert.equal(footSurface(lay.X[0],0,lay.Z[0]),'asphalt');
  assert.equal(footSurface(x,plan.kerb,QUAY-1),'pavement');
  assert.ok(shoreGain(2,false)>shoreGain(50,false));
  assert.ok(shoreGain(2,true)<shoreGain(20,false));
  assert.equal(shoreGain(120,false),0);
});

test('the live gamepad dead zone cannot start locomotion', () => {
  const physics = new Physics();
  physics.box(0,-.5,0,5,.5,5);
  const {player,step,close} = walker(physics);
  const signal = new AbortController();
  globalThis.window = new EventTarget();
  try {
    const keys = createKeys(signal.signal, () => true, () => 'foot');
    player.keys = keys;
    player.on = action => Number(keys.bind(action));
    keys.pollPad({index:0,axes:[0,-.15],buttons:[]});
    step(60);
    assert.ok(Math.abs(player.at.z) < .001);
    keys.pollPad({index:0,axes:[0,-.4],buttons:[]});
    step(60);
    assert.ok(player.travelZ < -.5 && player.travelZ > -.62);
  } finally {
    signal.abort();
    delete globalThis.window;
    close();
  }
});

test('grounded travel follows a sloped surface and reports horizontal pace',()=>{
  const physics=new Physics();
  physics.world.createCollider(RAPIER.ColliderDesc.cuboid(4,.5,8)
    .setTranslation(0,-.5,0).setRotation({x:Math.sin(.1),y:0,z:0,w:Math.cos(.1)}));
  const {player,controls,step,close}=walker(physics,0,.1,1);
  step(20);
  const height=player.at.y,start=player.at.z;
  controls.y=1;
  let travel=0;
  for(let i=0;i<100;i++){
    step(1);
    travel+=player.travelZ*STEP;
  }
  assert.ok(player.at.y>height+.2 && !player.air, `slope rose from ${height} to ${player.at.y} at z=${player.at.z}, air=${player.air}`);
  assert.ok(travel < -1 && Math.abs(player.at.z-start-travel)<.005);
  close();
});

test('sidewalk cadence includes lateral travel and stops in a queue',()=>{
  const crowd=Object.create(Crowd.prototype);
  const p={walk:'walk_f',kind:{clips:{walk_f:{speed:1.1}}},play(...args){this.pose=args;}};
  const b={x0:0,x1:32,z0:0,z1:32};
  const w={p,b,e:0,dir:1,lane:3.1,inset:2.1,u:10,v:1.1,ox:0,oz:0,pain:0,next_:10,think:0,seen:0,brake:1};
  Object.assign(crowd,{list:[w],limit:1,garage:{cars:[]},hazards:[],traffic:{t:0},push(){},tick:0});
  crowd.set(w);
  for(let i=0;i<18;i++)crowd.step(STEP);
  const x=p.x,z=p.z;
  crowd.step(STEP);
  const measured=Math.hypot(p.x-x,p.z-z)/STEP;
  assert.ok(measured>1.18);
  assert.equal(p.pose[0],p.walk);
  assert.ok(Math.abs(p.pose[1]-measured/1.1)<1e-8);
  w.lane=w.inset; w.laneSpeed=w.v=0;
  crowd.step(STEP);
  assert.deepEqual(p.pose,['idle_1']);
});

test('car exit waits for a clear side and keeps the driving orbit as the shoulder heading',()=>{
  const physics=new Physics(), world=physics.world;
  physics.box(0,-.5,0,6,.5,6);
  const {player,step,close}=walker(physics);
  physics.box(1.2,1,0,.1,1,2);
  const left=physics.box(-1.2,1,0,.1,1,2);
  player.shape.setEnabled(false);
  world.step();
  player.car={pos:new Vector3(),yaw:0,width:2,driven:true,roadSpeed:0};
  player.swing=.65;
  player.use();
  assert.ok(player.car?.driven);
  assert.ok(!player.script);
  assert.ok(player.exitBlockedUntil>player.clock);
  world.removeCollider(left,true);
  world.step();
  player.use();
  assert.equal(player.car,null);
  assert.equal(player.target.doorSide,-1);
  assert.ok(Math.abs(player.yaw-Math.PI-.65)<1e-8);
  step(90);
  assert.ok(player.at.x < -1.35 && player.shape.isEnabled());
  close();
});

test('jump input vaults a low wall but respects overhead cover and unsafe drops',()=>{
  for(const variant of ['clear','roof','drop','tall']){
    const physics=new Physics(), world=physics.world;
    const box=(y,z,h,d)=>world.createCollider(RAPIER.ColliderDesc.cuboid(3,h,d).setTranslation(0,y,z));
    if(variant!=='drop') box(-.5,0,.5,5);
    box(.45,.75,variant==='tall'?4:.45,.1);
    if(variant==='roof') box(2.5,1.3,.12,.25);
    world.step();
    const p=Object.assign(Object.create(Player.prototype),{physics,face:0,sink:0,at:{x:0,y:0,z:0,clone(){return {...this}}},on:()=>false,act(name){this.clip=name},play(){}});
    p.leap();
    assert.equal(p.clip,variant==='clear'?'vault_low':'jump',variant);
    world.free();
  }
});

test('both fence heights reach hand contact before the crest and land at ground level',()=>{
  for (const [height,name] of [[.9,'vault_low'],[1.75,'climb_high']]) {
    const physics=new Physics();
    physics.box(0,-.5,0,4,.5,5);
    physics.box(0,height/2,-.75,2,height/2,.08);
    const {player,controls,step,close}=walker(physics);
    step(3);
    controls.y=1;
    controls.jump=true;
    step(1);
    assert.equal(player.action?.name,name);
    controls.y=0;
    let contact, peak=0, descent=false;
    for (let i=0;i<150 && player.script;i++) {
      const previous=player.at.y;
      step(1);
      const action=player.action;
      if (action?.elapsed===HERO_ACTIONS[name].contact) contact=player.at.clone();
      peak=Math.max(peak,player.at.y);
      if (player.at.z < -.96 && player.at.y < previous) descent=true;
    }
    assert.ok(contact?.z > -.45 && contact.y < height-.4);
    assert.ok(Math.abs(peak-height-.12)<.04);
    assert.ok(descent);
    assert.ok(player.at.y<.06 && player.at.z < -1.1);
    assert.equal(player.script,null);
    assert.equal(player.action,null);
    assert.equal(player.shape.isEnabled(),true);
    close();
  }
});
test('garage shutter checks the doorway against a person and a long vehicle',()=>{
  const door={x:0,y:0,z:0}, far={x:7,y:0,z:7};
  const bus={pos:{x:0,y:0,z:4},length:10,width:2,yaw:0};
  assert.equal(shutterBlocked(door,door,[]),true);
  assert.equal(shutterBlocked(door,far,[bus]),true);
  bus.yaw=Math.PI/2;
  assert.equal(shutterBlocked(door,far,[bus]),false);
});
test('explicit picture choices survive a reload with scaling disabled',()=>{
  const storage=new Map();
  globalThis.localStorage={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
  try {
    for(const quality of ['High','Ultra','Medium']){
      saveSettings({...loadSettings(),...presets[quality],quality});
      const saved=loadSettings();
      assert.equal(saved.quality,quality);
      assert.equal(saved.autoSharpness,false);
      assert.equal(saved.renderScale,presets[quality].renderScale);
    }
  } finally { delete globalThis.localStorage; }
});
