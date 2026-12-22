import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [root, output, chrome, mode] = process.argv.slice(2);
if (!root || !output || !chrome) throw new Error("Usage: run-fixture.mjs ROOT OUT CHROME [long|review]");
const profile = await mkdtemp(resolve(output, "../ui-profile-"));
await mkdir(output, { recursive:true });
const mime = {".html":"text/html", ".css":"text/css", ".js":"text/javascript", ".jpg":"image/jpeg"};
const server = createServer(async (req, res) => {
  try {
    const path = resolve(root, "." + new URL(req.url, "http://localhost").pathname);
    if (!path.startsWith(resolve(root) + "/")) throw Error();
    const data = await readFile(path);
    res.writeHead(200, {"Content-Type":mime[extname(path)] ?? "application/octet-stream"});
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = spawn(chrome, [
  "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
  "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
  "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "about:blank",
], {stdio:"ignore"});
let ws;
try {
  let port;
  for (let i=0; i<100 && !port; i++) {
    port = (await readFile(resolve(profile,"DevToolsActivePort"),"utf8").catch(()=>"")).split("\n")[0];
    if (!port) await sleep(100);
  }
  assert(port, "Chrome debugging port did not open");
  const tab = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`,{method:"PUT"}).then(r=>r.json());
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((done,fail) => { ws.onopen=done; ws.onerror=fail; });
  const pending = new Map();
  let id = 0;
  ws.onmessage = ({data}) => {
    const message = JSON.parse(data), request = pending.get(message.id);
    if (message.method === "Runtime.exceptionThrown") console.error(message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text);
    if (!request) return;
    pending.delete(message.id);
    if (message.error) request.reject(Error(message.error.message));
    else request.resolve(message.result);
  };
  const cdp = (method, params = {}) => new Promise((resolve,reject) => {
    pending.set(++id,{resolve,reject});
    ws.send(JSON.stringify({id,method,params}));
  });
  async function evaluate(expression) {
    const result = await cdp("Runtime.evaluate", { expression, returnByValue:true, awaitPromise:true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? expression);
    return result.result.value;
  }
  async function waitFor(expression) {
    for (let i=0; i<75; i++) {
      if (await evaluate(expression).catch(()=>false)) return;
      await sleep(70);
    }
    throw Error("Timed out: " + expression);
  }
  const size = (width,height) => cdp("Emulation.setDeviceMetricsOverride", {width,height,deviceScaleFactor:1,mobile:false});
  async function open(path, marker, done = "document.readyState==='complete'") {
    await cdp("Page.navigate", {url:`${origin}/${path}?${marker}`});
    await waitFor(`location.search === "?${marker}" && (${done})`);
  }
  async function shot(name) {
    const {data} = await cdp("Page.captureScreenshot", {format:"png",captureBeyondViewport:false});
    await writeFile(resolve(output,name+".png"), Buffer.from(data,"base64"));
  }
  async function key(key, code=key, windowsVirtualKeyCode=0) {
    await cdp("Input.dispatchKeyEvent", {type:"keyDown",key,code,windowsVirtualKeyCode});
    await cdp("Input.dispatchKeyEvent", {type:"keyUp",key,code,windowsVirtualKeyCode});
  }
  const phase = (name) => waitFor(`document.querySelector('#load').dataset.phase === "${name}"`);
  const focus = () => evaluate("document.activeElement.textContent.trim()");
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await size(1470,890);
  if(mode==="capabilities"){
    await open("kade-ui-fixture.html","minimal","Boolean(globalThis.ui)");
    await evaluate("ready(); undefined");
    await phase("ready");
    await key("Enter","Enter",13);
    await phase("playing");
    await key("Escape","Escape",27);
    await evaluate("document.querySelector('[data-page=settings]').click()");
    assert.equal(await evaluate("document.querySelector('[data-section=Picture]')"),null);
    await evaluate("document.querySelector('[data-section=Access]').click()");
    assert.equal(await evaluate("Boolean(document.querySelector('#kade-setting-hudMap'))"),true);
    assert.equal(await evaluate("document.querySelector('#kade-setting-vibration')"),null);
    console.log("Unsupported world settings are hidden while UI settings remain visible");
  } else if (mode?.startsWith("genre")) {
    const sizes=mode==="genre-smoke"?[[1470,890]]:[[1470,890],[3000,1950],[1280,720],[2560,1080]];
    for(const [width,height] of sizes){
      const tag=width+"x"+height;
      const shotOf=screen=>shot(tag+"-"+screen);
      await size(width,height);
      await open("kade-ui-fixture.html","genre&"+tag,"Boolean(globalThis.ui)");
      if(width===1470){
        await evaluate("ready(); undefined");
        await phase("ready");
        assert.equal(await evaluate("document.activeElement.textContent"),"New game");
        await shotOf("new-game");
        await open("kade-ui-fixture.html","genre&empty-reset","Boolean(globalThis.ui)");
        await evaluate(`globalThis.putDamaged=()=>new Promise((resolve,reject)=>{
          const req=indexedDB.open("kade-game-saves",1);
          req.onerror=()=>reject(req.error);
          req.onsuccess=()=>{const db=req.result,tx=db.transaction("slots","readwrite");tx.objectStore("slots").put("corrupted bytes","kade.save.v1.fixture.6");
            tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>reject(tx.error);};
        }); undefined`);
      }
      await evaluate("ui.save.save('auto')");
      if(width===1470) {
        await evaluate("putDamaged()");
        const race=await evaluate(`(async()=>{
          const fixture={place:{x:1,y:2,z:3},heading:0,car:null,money:0,weapons:[],health:100,armour:0,clothes:[],hour:13,wanted:0,statistics:{},settings:{}};
          const one=createSave("race"),two=createSave("race");
          one.collect(()=>fixture);two.collect(()=>fixture);
          return (await Promise.allSettled([one.save(1),two.save(1)])).map(result=>result.status).sort();
        })()`);
        assert.deepEqual(race,["fulfilled","rejected"]);
        assert.equal(await evaluate("ui.save.list().then(rows=>rows.at(-1).status)"),"damaged");
        assert.match(await evaluate("ui.save.save(6,true).catch(error=>error.message)"),/protected/);
        await cdp("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:resolve(output)});
        await evaluate("ui.save.export(6)");
        for(let i=0;i<35&&!(await readdir(output)).includes("kade-6.json");i++)await sleep(100);
        assert.equal(await readFile(resolve(output,"kade-6.json"),"utf8"),"corrupted bytes");
        await evaluate(`globalThis.fallback=(async()=>{
          const descriptor=Object.getOwnPropertyDescriptor(window,"indexedDB");
          Object.defineProperty(window,"indexedDB",{configurable:true,value:undefined});
          const db=createSave("fallback");
          Object.defineProperty(window,"indexedDB",descriptor);
          const fixture={place:{x:1,y:2,z:3},heading:0,car:null,money:23,weapons:[],health:100,armour:0,clothes:[],hour:13,wanted:0,statistics:{},settings:{}};
          db.collect(()=>fixture);
          await db.save(1); let restored=0;
          db.restore(save=>{restored=save.money;});await db.load(1);
          await db.import(2,new File([JSON.stringify({version:1,savedAt:Date.now(),game:fixture})],"valid.json"));
          return {restored,imported:(await db.list()).find(entry=>entry.slot===2).status};
        })(); fallback`);
        assert.deepEqual(await evaluate("fallback"),{restored:23,imported:"ready"});
      }
      await evaluate("ready(); undefined");
      await phase("ready");
      await waitFor("document.querySelector('body > .kade-save-sign').hidden");
      await shotOf("title");
      await key("Enter","Enter",13);
      await phase("playing");
      await sleep(1020);
      assert.equal(await evaluate("trace.includes('restored 380')"),true);
      await key("m","KeyM",77);
      await waitFor("document.querySelector('dialog').dataset.extra==='district'");
      await key("Enter","Enter",13);
      await waitFor("document.querySelector('.district-route').getAttribute('points')?.length>10");
      await key("ArrowRight","ArrowRight",39);
      await shotOf("map");
      await key("Escape","Escape",27);
      await shotOf("vitals");
      await cdp("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
      await waitFor("!document.querySelector('.kade-wheel').hidden");
      await shotOf("wheel");
      await evaluate("document.querySelectorAll('.kade-wheel g')[2].dispatchEvent(new Event('pointerenter'))");
      await cdp("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
      assert.equal(await evaluate("trace.includes('equip 2') && trace.includes('time 1')"),true);
      await key("ArrowUp","ArrowUp",38);
      await waitFor("document.querySelector('dialog').dataset.extra==='phone'");
      await shotOf("phone");
      await evaluate("[...document.querySelectorAll('.kade-phone nav button')].find(b=>b.textContent==='Messages').click()");
      await evaluate("document.querySelector('.kade-phone details').open=true");
      await shotOf("phone-message");
      await evaluate("[...document.querySelectorAll('.kade-phone button')].find(b=>b.textContent==='Back to apps').click()");
      await evaluate("[...document.querySelectorAll('.kade-phone nav button')].find(b=>b.textContent==='Contacts').click()");
      await evaluate("document.querySelector('.kade-phone details').open=true");
      await shotOf("phone-contact");
      await key("Escape","Escape",27);
      await evaluate("ui.shop(shop)");
      await shotOf("shop");
      await evaluate("document.querySelector('.kade-store-row button').click()");
      await waitFor("document.querySelector('.kade-store-row button').textContent==='Equip'");
      assert.equal(await evaluate("shop.money"),260);
      await key("Escape","Escape",27);
      await evaluate("ui.outcome('arrested',()=>trace.push('recovered'))");
      await shotOf("arrested");
      await key("Escape","Escape",27);
      await evaluate("ui.outcome('down',()=>trace.push('recovered'))");
      await shotOf("down");
      await key("Escape","Escape",27);
      await key("Escape","Escape",27);
      await evaluate("document.querySelector('[data-action=saves]').click()");
      await waitFor("document.querySelectorAll('.kade-save-row').length===7");
      await shotOf("saves");
      await evaluate("document.querySelector('.kade-save-row:nth-child(2) button').click()");
      await waitFor("document.querySelector('.kade-save-row:nth-child(2) button').textContent==='Load'");
      await key("Escape","Escape",27);
      await waitFor("!ui.paused");
      await key("Escape","Escape",27);
      await waitFor("document.querySelector('dialog').open");
      await evaluate("document.querySelector('[data-page=controls]').click()");
      await waitFor("document.querySelector('.kade-bind-list').getClientRects().length>0");
      await shotOf("controls");
      await evaluate("document.querySelectorAll('.kade-bind-list .kade-bind-row')[12].querySelector('button').click()");
      await key("w","KeyW",87);
      assert.match(await evaluate("document.querySelector('.kade-bind-message').textContent"),/Already used/);
      await key("g","KeyG",71);
      assert.equal(await evaluate("ui.keys.label('vehicle')"),"G");
      await evaluate("ui.hint('Get out','vehicle')");
      await shotOf("bindings");
      await evaluate("document.querySelector('[data-action=reset-bindings]').click()");
      assert.equal(await evaluate("ui.keys.label('vehicle')"),"F");
      await evaluate("document.querySelector('[data-page=settings]').click()");
      await waitFor("document.querySelector('.kade-fields').getClientRects().length>0");
      await shotOf("quality");
      for(const section of ["Display","City","Camera","Audio","Access"]){
        await evaluate(`document.querySelector('[data-section="${section}"]').click();document.querySelector('[data-section="${section}"]').focus()`);
        await shotOf(section.toLowerCase());
      }
      await evaluate("ui.save.import(2,new File(['broken'],'broken.json')).catch(()=>false)");
      assert.equal(await evaluate("ui.save.list().then(entries=>entries.find(entry=>entry.slot===2).status)"),"empty");
      if(width===1470){
        await evaluate("document.querySelector('[data-action=resume]').click()");
        await waitFor("!ui.paused");
        await evaluate(`globalThis.fixturePad={index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
          Object.defineProperty(navigator,"getGamepads",{value:()=>[fixturePad]}); undefined`);
        const pad=async (button,pressed)=>{await evaluate(`fixturePad.buttons[${button}].pressed=${pressed}`);await sleep(80);};
        await pad(4,true);
        await waitFor("!document.querySelector('.kade-wheel').hidden");
        await evaluate("fixturePad.axes[2]=1");
        await sleep(120);
        await pad(4,false);
        await waitFor("document.querySelector('.kade-wheel').hidden");
        await pad(9,true);
        await waitFor("ui.paused");
        await pad(9,false);
        await pad(9,true);
        await waitFor("!ui.paused");
        await pad(9,false);
      }
      console.log(tag+" map route, title restore, wheel, phone, shop, outcomes, saves and rebinding passed");
    }
  } else if (mode === "long") {
    await open("kade-ui-fixture.html","long","Boolean(globalThis.ui)");
    const initialTip = await evaluate("document.querySelector('#kade-tip').textContent");
    await sleep(180000);
    await phase("loading");
    assert.equal(await evaluate("document.querySelector('#kade-percent').textContent"), "63%");
    assert.notEqual(await evaluate("document.querySelector('#kade-tip').textContent"), initialTip);
    await shot("long-loading");
    console.log("180-second loading retained 63% measured progress and rotated tips");
  } else {
    const sizes = mode === "review" ? [[1470,890]] : [[1470,890],[3000,1950],[1280,720],[2560,1080]];
    for (const [width,height] of sizes) {
      const tag = width + "x" + height;
      await size(width,height);
      await open("first-paint.html",tag);
      assert.equal(await evaluate("document.querySelector('h1').textContent"), "Kade");
      const fcp = await evaluate("new Promise(resolve=>new PerformanceObserver((list, observer)=>{const entry=list.getEntries().find(e=>e.name==='first-contentful-paint');if(entry){observer.disconnect();resolve(entry.startTime)}}).observe({type:'paint',buffered:true}))");
      console.log(tag + " script-free FCP " + fcp + " ms");
      await shot(tag+"-first-paint");
      await open("kade-ui-fixture.html",tag+"-loading","Boolean(globalThis.ui)");
      await sleep(1050);
      await shot(tag+"-loading");
      assert.equal(await evaluate("ui.paused"), true);
      await evaluate("ready(); undefined");
      await phase("ready");
      await shot(tag+"-ready");
      await key("Enter","Enter",13);
      await phase("playing");
      assert.deepEqual(await evaluate("trace"), ["apply","sound","resume","ready"]);
      await sleep(1050);
      await shot(tag+"-hud");
      if (mode !== "review" && width === 1470) {
        await cdp("Browser.setDownloadBehavior", {behavior:"allow",downloadPath:resolve(output)});
        await key("p","KeyP",80);
        for (let i=0; i<50 && !(await readdir(output)).some(name=>/^waterfront-.*\.png$/.test(name)); i++) await sleep(100);
        assert((await readdir(output)).some(name=>/^waterfront-.*\.png$/.test(name)), "P must save the world canvas");
      }
      await key("F8","F8",119);
      assert.equal(await evaluate("document.querySelector('.kade-hud').hidden"), true);
      await shot(tag+"-clean");
      await key("F8","F8",119);
      await key("Escape","Escape",27);
      assert.equal(await evaluate("ui.paused"),true);
      assert.equal(await focus(),"Resume");
      await shot(tag+"-pause");
      await key("ArrowDown","ArrowDown",40);
      assert.equal(await focus(),"Settings");
      await key("Enter","Enter",13);
      await waitFor("document.querySelector('dialog').dataset.page === 'settings'");
      await shot(tag+"-settings");
      for (const section of ["City", "Camera", "Audio", "Access"]) {
        await evaluate(`document.querySelector('[data-section="${section}"]').click()`);
        await shot(tag+"-settings-"+section.toLowerCase());
      }
      await evaluate("document.querySelector('[data-section=Picture]').click()");
      await key("Tab","Tab",9);
      await key("Tab","Tab",9);
      await key("Tab","Tab",9);
      await key("Tab","Tab",9);
      await key("Tab","Tab",9);
      assert.equal(await evaluate("document.activeElement.id"),"kade-setting-quality");
      await key("ArrowUp","ArrowUp",38);
      await waitFor("ui.settings.quality === 'Ultra'");
      assert.equal(await evaluate("ui.settings.renderScale"),150);
      assert.equal(await evaluate("JSON.parse(localStorage.getItem('kade.settings.v1')).quality"),"Ultra");
      await evaluate("document.querySelector('[data-page=reset]').click()");
      await shot(tag+"-reset");
      await evaluate("document.querySelector('[data-action=reset]').click()");
      assert.equal(await evaluate("ui.settings.quality"),"Auto");
      for (const page of ["controls","credits","restart"]) {
        await evaluate(`document.querySelector('[data-page=${page}]').click()`);
        await shot(tag+"-"+page);
      }
      await evaluate("document.querySelector('[data-action=restart]').click()");
      assert.equal(await evaluate("trace.slice(-2).join(',')"), "restart,resume");
      if (mode !== "review" && width === 1470) {
        await evaluate(`globalThis.padState = Array.from({length:16},()=>({pressed:false}));
          Object.defineProperty(navigator,"getGamepads",{ value:()=>[{connected:true,buttons:padState,axes:[0,0]}] }); undefined`);
        async function pad(index) {
          await evaluate(`padState[${index}].pressed=true`);
          await sleep(90);
          await evaluate(`padState[${index}].pressed=false`);
          await sleep(90);
        }
        await pad(9);
        assert.equal(await evaluate("ui.paused"), true);
        await pad(13);
        assert.equal(await focus(), "Settings");
        await pad(0);
        assert.equal(await evaluate("document.querySelector('dialog').dataset.page"), "settings");
        await pad(1);
        assert.equal(await evaluate("document.querySelector('dialog').dataset.page"), "pause");
        await pad(9);
        assert.equal(await evaluate("ui.paused"), false);
      }
      for (const [page, message] of [["no-webgpu","WebGPU"],["failed-module","game file"]]) {
        await open(page+".html",tag+"-"+page);
        await phase("error");
        assert.equal(await evaluate(`document.querySelector('#doing').textContent.includes("${message}")`), true);
        await shot(tag+"-"+page);
      }
    }
    if (mode !== "review") {
      await size(1470,890);
      await open("first-paint.html","warm");
      await waitFor("performance.getEntriesByName('first-contentful-paint').length > 0");
      const warmed = await evaluate("performance.getEntriesByName('first-contentful-paint')[0].startTime");
      console.log("1470x890 warmed script-free FCP " + warmed + " ms");
    }
    console.log("Ready gesture, keyboard pause and settings, preset persistence and reset, F8, restart and loading errors passed" + (mode === "review" ? "" : "; PNG download and simulated gamepad passed"));
  }
} finally {
  ws?.close();
  browser.kill("SIGTERM");
  await sleep(300);
  await rm(profile, {recursive:true,force:true,maxRetries:4}).catch(()=>{});
  server.close();
}
