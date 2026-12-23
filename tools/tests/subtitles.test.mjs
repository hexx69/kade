import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Voices} from '../../src/world/voices.ts';
import lines from '../../story/barks.json' with {type:'json'};

const camera = {position:{x:0,z:0},matrixWorld:{elements:[1,0,0]}};
const index = JSON.parse(readFileSync(new URL('../../public/city/audio/voice-index.json',import.meta.url)));
test('each street line matches an entry in both voice banks',()=>{
  for (const [kind,group] of Object.entries(lines)) for (const [nature,texts] of Object.entries(group)) {
    for (const [n,text] of texts.entries()) {
      const key = [kind,nature,n].join('.');
      assert.ok(text.trim() && index[key]?.webm && index[key]?.aac,key);
    }
  }
});
test('subtitle and audio use the same random take and clear after playback',async()=>{
  const v=new Voices(camera);
  let slice,started=false;
  const node={connect:()=>node,pan:{},gain:{},playbackRate:{},start(){started=true;}};
  v.index=index;
  v.codec='webm';
  v.bank={slice:(a,b)=>{slice=[a,b-a]}};
  v.ctx={state:'running',decodeAudioData:async()=>({duration:3}),createBufferSource:()=>node,
    createGain:()=>node,createStereoPanner:()=>node};
  await v.say('CHAT',{nature:'wary'},1,1);
  const take=lines.CHAT.wary.findIndex((_,i)=>index['CHAT.wary.'+i].webm[0]===slice[0]);
  assert.ok(started && take>=0);
  assert.equal(v.subtitle,lines.CHAT.wary[take]);
  assert.ok(v.until>performance.now()+3000);
  v.until=0;
  assert.equal(v.subtitle,'');
});
test('captions work silently, respect distance and keep nearby reactions readable',async()=>{
  const v=new Voices(camera);
  v.volume=0;
  await v.say('CHAT',{nature:'weary'},26,0);
  assert.equal(v.subtitle,'');
  await v.say('GREET',{nature:'weary'},1,0);
  const greeting=v.subtitle;
  assert.ok(lines.GREET.weary.includes(greeting));
  await v.say('CHAT',{nature:'wary'},9,0);
  assert.equal(v.subtitle,greeting);
});

test('an impact reaction can replace the same speaker’s greeting immediately',async()=>{
  const v=new Voices(camera), who={nature:'weary'};
  v.volume=0;
  await v.say('GREET',who,1,0);
  await v.say('HURT',who,1,0);
  assert.ok(lines.HURT.weary.includes(v.subtitle));
  const until=v.until;
  await v.say('HURT',who,1,0);
  assert.equal(v.until,until);
});

test('voice gain leaves horns independent and pause drops an in-flight decode',async()=>{
  const v = new Voices(camera);
  let finish;
  v.ctx = {
    state:'running',
    decodeAudioData:() => new Promise(resolve => { finish = resolve; }),
    createBufferSource:() => assert.fail('a take decoded before pause must not play after resume'),
  };
  v.index = index;
  v.codec = 'webm';
  v.bank = {slice:() => new ArrayBuffer(0)};
  v.out = {gain:{value:1}};
  v.speech = {gain:{value:1}};
  v.horns = {gain:{value:1}};
  v.mix(.8,.3,.65);
  assert.deepEqual([v.out.gain.value,v.speech.gain.value,v.horns.gain.value],[.8,.3,.65]);
  const line = v.say('GREET',{nature:'weary'},1,0);
  v.pause();
  v.mix(.8,.6,.65);
  assert.equal(v.out.gain.value,0);
  v.resume();
  finish({duration:2});
  await line;
  assert.equal(v.busy,0);
  assert.equal(v.subtitle,'');
  assert.deepEqual([v.out.gain.value,v.speech.gain.value,v.horns.gain.value],[.8,.6,.65]);
  v.mix(.8,0,.65);
  await v.say('GREET',{nature:'weary'},1,0);
  assert.ok(lines.GREET.weary.includes(v.subtitle));
});
