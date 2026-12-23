import {test} from "node:test";
import assert from "node:assert/strict";
import {Play} from "../../src/world/play.ts";
import {Arms} from "../../src/world/arms.ts";
import {PerspectiveCamera} from "three/webgpu";

test("hip-fire points from the shoulder to the screen center, only the rifle scopes",()=>{
  const arms = new Arms(null, {});
  arms.give("rifle",40);
  arms.give("pistol",36);
  const camera=new PerspectiveCamera();
  camera.position.set(.5,1.8,3);
  camera.updateMatrixWorld();
  const player={health:100,yaw:0,pitch:0,at:{x:0,y:0,z:0}};
  let held=false, trigger=false;
  const keys={pressed:()=>false,bind:key=>key==="aim"?held:key==="attack"&&trigger};
  const game=Object.assign(Object.create(Play.prototype),{player,arms,camera,ui:{keys},input:{},
    police:{state:{}},economy:{state:{}},physics:{ray:()=>10},refreshWheel(){}});
  function step(){
    game.attack(.01);
    const frame={};
    game.hud(frame);
    return frame.sight;
  }
  arms.equip("pistol");
  trigger=true;
  assert.equal(step(),"dot");
  assert.equal(game.input.x+game.input.dx,.5);
  assert.equal(game.input.y+game.input.dy,1.8);
  assert.equal(game.input.z+game.input.dz,-7);
  trigger=false;held=true;
  assert.equal(step(),"aim");
  assert.equal(player.zoom,1);
  arms.equip("rifle");
  assert.equal(step(),"scope");
  assert.equal(player.zoom,3);
  arms.state.reload=.2;
  assert.equal(step(),"aim");
  assert.equal(player.zoom,1);
  held=false;
  assert.equal(step(),"dot");
  player.car={};
  assert.equal(step(),"");
});

test("the HUD gives pistol, SMG and shotgun distinct spread and contracts on aim", () => {
  const arms = new Arms(null, {});
  const camera = new PerspectiveCamera(62);
  const game = Object.assign(Object.create(Play.prototype), {
    player: {health: 100, zoom: 1}, arms, camera, police: {state: {}}, economy: {state: {}},
  });
  function gap(weapon, aim) {
    arms.give(weapon, 12);
    arms.equip(weapon);
    arms.state.aim = aim;
    const frame = {};
    game.hud(frame);
    return frame.sightGap;
  }
  const pistol = gap("pistol", false), smg = gap("smg", false), shotgun = gap("shotgun", false);
  assert.ok(pistol < smg && smg < shotgun);
  for (const key of ["pistol", "smg", "shotgun"]) assert.ok(gap(key, true) < gap(key, false));
});
