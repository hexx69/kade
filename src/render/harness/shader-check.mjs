// From the project root: scripts/gpu.sh renderer node src/render/harness/shader-check.mjs
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "vite";

const server = await createServer({server:{host:"127.0.0.1",port:0},logLevel:"error"});
let chrome, socket, profile;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
try {
  await server.listen();
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") throw Error("No shader-check server address");
  const url = `http://127.0.0.1:${address.port}/render-test.html?shader-check`;
  profile = await mkdtemp(join(tmpdir(),"kade-profile-"));
  const executable = process.env.KADE_CHROME ?? (process.platform === "darwin"
    ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
  chrome = spawn(executable, ["--headless=new","--enable-unsafe-webgpu","--no-first-run",
    "--remote-debugging-port=0",`--user-data-dir=${profile}`,"about:blank"],
  {stdio:["ignore","ignore","pipe"]});
  const endpoint = await new Promise((resolve,reject) => {
    let stderr="";
    const timeout=setTimeout(()=>reject(Error("Chrome did not expose a debugger endpoint")),10000);
    chrome.stderr.on("data",chunk=>{
      stderr+=chunk;
      const match=stderr.match(/DevTools listening on (ws:\S+)/);
      if(match){clearTimeout(timeout);resolve(match[1]);}
    });
    chrome.once("error",error=>{clearTimeout(timeout);reject(error);});
    chrome.once("exit",()=>{clearTimeout(timeout);reject(Error(stderr||"Chrome exited during startup"));});
  });
  socket=new WebSocket(endpoint);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map(), shaders=new Set(), errors=new Set();
  let id=0;
  const send=(method, params={}, sessionId)=>new Promise((resolve,reject)=>{
    const request=++id;
    const timeout=setTimeout(()=>{
      pending.delete(request);
      reject(Error(`Debugger timed out on ${method}`));
    },10000);
    pending.set(request,{resolve,reject,timeout});
    socket.send(JSON.stringify({id:request,method,params,sessionId}));
  });
  socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.id){
      const request=pending.get(message.id);
      if(!request)return;
      pending.delete(message.id);
      clearTimeout(request.timeout);
      if(message.error)request.reject(Error(message.error.message));
      else request.resolve(message.result);
      return;
    }
    if(message.method==="Target.attachedToTarget"){
      const child=message.params.sessionId;
      void send("Runtime.enable",{},child)
        .then(()=>send("Runtime.runIfWaitingForDebugger",{},child))
        .catch(error=>errors.add(String(error)));
    }
    if(message.method==="Runtime.consoleAPICalled"){
      const args=message.params.args.map(a=>a.value??a.description??"");
      if(args[0]==="Compiled shader")shaders.add(args[1]);
      else if(message.params.type==="error")errors.add(args.join(" "));
    }
    if(message.method==="Runtime.exceptionThrown"){
      const e=message.params.exceptionDetails;
      errors.add(e.exception?.description??e.text);
    }
  };
  const {targetId}=await send("Target.createTarget",{url:"about:blank"});
  const {sessionId}=await send("Target.attachToTarget",{targetId,flatten:true});
  await send("Runtime.enable",{},sessionId);
  await send("Target.setAutoAttach",{autoAttach:true,waitForDebuggerOnStart:true,flatten:true},sessionId);
  await send("Page.navigate",{url},sessionId);
  const until=performance.now()+20000;
  let ready=false;
  while(performance.now()<until && !ready && errors.size===0){
    const {result}=await send("Runtime.evaluate",{
      expression:"typeof shaderCheckStatus==='function'?shaderCheckStatus():null",returnByValue:true,
    },sessionId);
    ready=result.value?.ready===true;
    for(const error of result.value?.errors??[])errors.add(error);
    if(!ready && !errors.size)await sleep(30);
  }
  for(const name of shaders) console.log(`Compiled ${name}`);
  for(const error of errors) console.error(error);
  if(!ready || errors.size || !shaders.size) throw Error("Renderer shader check failed");
  console.log(`Passed GPU compilation and pipeline creation for ${shaders.size} shader modules.`);
} catch(error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode=1;
} finally {
  socket?.close();
  chrome?.kill();
  await server.close();
  if(profile){
    await sleep(500);
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
  }
}
