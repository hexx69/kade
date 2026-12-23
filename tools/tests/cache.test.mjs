import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {createHash} from 'node:crypto';

test('city cache keeps identical bytes, prunes removed revisions and bypasses mismatched responses', async()=>{
  const origin='https://example.org', events={}, data=new Map();
  const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
  const req=(file,s)=>new Request(origin+'/city/'+file+'?rev='+hash(s));
  const keep=req('a.glb','same'), changed=req('b.ktx2','new');
  for(const key of [keep,req('b.ktx2','old'),req('gone.glb','old')]) data.set(key.url,'same');
  const cache={keys:()=>[...data.keys()].map(x=>new Request(x)),delete:k=>data.delete(k.url),
    match:k=>data.has(k.url)?new Response(data.get(k.url)):undefined,put:async(k,v)=>data.set(k.url,await v.text())};
  let body='wrong', count=0;
  runInNewContext(readFileSync(new URL('../../src/city-worker.js',import.meta.url),'utf8'),{
    revisions:{'/city/a.glb':hash('same'),'/city/b.ktx2':hash('new')},
    self:{location:{origin},clients:{claim(){}},addEventListener:(key,fn)=>events[key]=fn},
    caches:{open:name=>{assert.equal(name,'kade-city-v1');return cache;}},URL,Response,Headers,crypto,
    fetch:async()=>{count++;return new Response(body);}
  });
  let pending,result;
  const event={waitUntil:p=>pending=p,respondWith:r=>result=r};
  events.activate(event); await pending;
  assert.deepEqual([...data.keys()],[keep.url]);
  async function get(request){
    result=null;
    events.fetch({...event,request});
    await pending;
    return result && (await result).text();
  }
  assert.equal(await get(keep),'same');
  assert.equal(await get(req('a.glb','old')),null);
  assert.equal(await get(new Request(origin+'/version.json')),null);
  assert.equal(count,0);
  await get(changed);
  assert.equal(data.has(changed.url),false);
  body='new';
  assert.equal(await get(changed),'new');
  assert.equal(await get(changed),'new');
  assert.equal(count,2);
  cache.match=()=>{throw Error('Storage disabled')};
  assert.equal(await get(keep),'new');
});
