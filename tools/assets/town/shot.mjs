// Still pictures and a played route. The local default is SwiftShader. Set KADE_ADAPTER=nvidia on the
// designated server, under its heavy-job and graphics locks. It builds kade.html alone, serves it, drives headless Chrome and saves a few views.
//   node tools/assets/town/shot.mjs <out-dir> [shot names]      KADE_SIZE=960x540  KADE_NOBUILD=1
// Run from the repository root. It stops if the adapter does not match, or if the processes pass the
// memory cap (KADE_MEMORY_MB). It proves nothing about speed.
import { execFileSync, spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";

const [out = ".cache/town/shots", ...only] = process.argv.slice(2);
const adapterKind = process.env.KADE_ADAPTER ?? "swiftshader";
if (!["swiftshader", "nvidia"].includes(adapterKind)) throw Error("Unknown capture adapter");
const DIST = path.resolve(".cache/town/dist"), PROFILE = path.resolve(".cache/town/chrome");
const [width, height] = (process.env.KADE_SIZE ?? "960x540").split("x").map(Number);
const CAP = Number(process.env.KADE_MEMORY_MB ?? 2000);
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

if (!process.env.KADE_NOBUILD) execFileSync(process.execPath, ["--input-type=module", "-e",
  `import { build } from "vite"; await build({ configFile: false, logLevel: "error", build: { target: "esnext", chunkSizeWarningLimit: 6000, outDir: ${JSON.stringify(DIST)}, emptyOutDir: true, copyPublicDir: false, rollupOptions: { input: "kade.html" } } });`,
], { stdio: "inherit" });

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const server = http.createServer((request, response) => {
  if (request.url === "/blank") return response.writeHead(200, { "content-type": "text/html" }).end("<!doctype html>");
  const file = path.join(DIST, path.normalize(new URL(request.url, "http://x").pathname));
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream", "content-length": statSync(file).size });
  createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

rmSync(PROFILE, { recursive: true, force: true });
mkdirSync(PROFILE, { recursive: true });
const chrome = spawn("nice", [CHROME, "--headless=new", `--user-data-dir=${PROFILE}`, "--remote-debugging-port=0", `--window-size=${width},${height}`,
  ...(adapterKind === "nvidia" ? [
    "--no-sandbox", "--disable-dev-shm-usage", "--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan",
    "--use-angle=vulkan", "--use-vulkan=native", "--ignore-gpu-blocklist", "--disable-vulkan-surface",
  ] : [
    "--use-angle=swiftshader", "--use-webgpu-adapter=swiftshader", "--enable-unsafe-swiftshader",
    "--disable-gpu-compositing", "--disable-gpu-rasterization", "--disable-accelerated-2d-canvas", "--in-process-gpu",
  ]),
  "--enable-unsafe-webgpu", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
  "--renderer-process-limit=2", "--disable-background-networking", "--disable-component-update", "--disable-sync", "--mute-audio", "--hide-scrollbars", "about:blank",
], { stdio: "ignore" });

let peak = 0;
const memory = () => {
  const rows = execFileSync("ps", ["-axo", "pid=,rss=,command="]).toString().split("\n");
  // On Linux, count shared Chrome pages once. The server scope also enforces its own hard cap.
  const sum = rows.filter((row) => row.includes(PROFILE)).reduce((total, row) => {
    const [pid, rss] = row.trim().split(/\s+/);
    if (process.platform === "linux") {
      try {
        const pss = /^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"));
        if (pss) return total + Number(pss[1]);
      } catch { /* Chrome may have exited, or the OS may restrict smaps. */ }
    }
    return total + Number(rss);
  }, 0) / 1024 + process.memoryUsage().rss / 1048576;
  peak = Math.max(peak, sum);
  return sum;
};
const stop = () => { chrome.kill("SIGKILL"); try { execFileSync("pkill", ["-9", "-f", PROFILE]); } catch { /* none left */ } server.close(); };
const watch = setInterval(() => { if (memory() > CAP) { console.error(`Stopped: ${memory().toFixed(0)} MB is over ${CAP} MB`); stop(); process.exit(2); } }, 500);
process.on("SIGINT", () => { stop(); process.exit(1); });

// A continuous run through normal movement commands, including a hero switch and the R camera.
function play(c, step) {
  const t = step / 60;
  c.walk = t < 9;
  if (t >= 1 && t < 8.4) c.moveY = 1;
  if (t >= 8.4 && t < 10.4) c.lookX = .009;
  if (t >= 10.4 && t < 12.65) c.moveY = 1;
  if (t >= 12.65 && t < 16.4) c.lookX = .014;
  if (t >= 16.4 && t < 18.6) c.moveY = 1;
  if (step === 1200 || step === 1620) c.cinema = true;
  if (step === 1668) c.switch = true;
  if (t >= 28.5) { c.moveY = 1; c.run = true; }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
try {
  const portFile = path.join(PROFILE, "DevToolsActivePort");
  for (let i = 0; !existsSync(portFile); i++) { if (i > 200) throw Error("Chrome did not start"); await sleep(100); }
  await sleep(300);
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.id) { const [resolve, reject] = waiting.get(message.id); waiting.delete(message.id); return message.error ? reject(Error(message.error.message)) : resolve(message.result); }
    if (message.method === "Runtime.exceptionThrown") console.error("page:", message.params.exceptionDetails.exception?.description?.slice(0, 600));
    if (message.method === "Runtime.consoleAPICalled" && ["error", "warning", "warn"].includes(message.params.type)) console.error("page:", message.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 600));
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { waiting.set(++id, [resolve, reject]); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  };
  await send("Runtime.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });

  // Verify the adapter before loading the game.
  await send("Page.navigate", { url: `${origin}/blank` });
  await sleep(500);
  let adapter = "none";
  for (let attempt = 0; attempt < 5 && adapter === "none"; attempt++) {
    adapter = await run(`navigator.gpu?.requestAdapter().then((a) => a ? [a.info.vendor, a.info.architecture, a.info.device, a.info.description, a.info.isFallbackAdapter].join(" | ") : "none") ?? "none"`);
    if (adapter === "none") await sleep(800);
  }
  console.log("adapter:", adapter);
  if (!adapter.toLowerCase().includes(adapterKind)) throw Error(`Expected ${adapterKind}; stopping before anything is drawn.`);

  async function ready() {
    for (let i = 0; ; i++) {
      if (await run(`!!globalThis.kade && !document.querySelector("#play").hidden`).catch(() => false)) return;
      if (i > 900) throw Error("the game did not start: " + await run(`document.querySelector("#progress")?.textContent`));
      await sleep(1000);
    }
  }
  await send("Page.navigate", { url: `${origin}/kade.html?capture&res=1` });
  await ready();
  await run(`localStorage.clear(); document.querySelector("#menu").hidden = true; document.querySelector("#notice").hidden = true; true`);

  const shots = JSON.parse(readFileSync(new URL("shots.json", import.meta.url), "utf8"));
  mkdirSync(out, { recursive: true });
  for (const shot of shots) {
    if (only.length && !only.includes(shot.name)) { if (shot.always) await run(shot.run); continue; }
    const info = await run(`(async () => { ${shot.run}; return JSON.stringify({...kade.view.stats({}), backend: kade.view.backend, bytes: performance.getEntriesByType("resource").reduce((n, e) => n + e.encodedBodySize, performance.getEntriesByType("navigation")[0].encodedBodySize)}); })()`);
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    const file = path.join(out, `${shot.name}.png`);
    writeFileSync(file, Buffer.from(data, "base64"));
    console.log(shot.name, info, path.resolve(file));
  }
  if (only.includes("route")) {
    await send("Emulation.setDeviceMetricsOverride", { width: 960, height: 540, deviceScaleFactor: 1, mobile: false });
    await run(`kade.put(-.55, 4, 1.65, Math.PI); kade.world.camera.pitch = -.24; true`);
    const frames = path.join(out, "frames");
    mkdirSync(frames, { recursive: true });
    let draws = 0, triangles = 0;
    for (let frame = 0; frame < 450; frame++) {
      const info = await run(`(async () => {
        await kade.sim(4, (c, i) => (${play})(c, ${frame} * 4 + i));
        const h = kade.active();
        return {...kade.view.stats({}), at: h.pos, hero: h.name, shot: kade.world.cinema.shot};
      })()`);
      if (frame % 75 === 0 || frame === 449) console.log("route", (frame / 15).toFixed(1), JSON.stringify(info));
      draws = Math.max(draws, info.draws);
      triangles = Math.max(triangles, info.triangles);
      const { data } = await send("Page.captureScreenshot", { format: "jpeg", quality: 82 });
      writeFileSync(path.join(frames, `${String(frame).padStart(4, "0")}.jpg`), Buffer.from(data, "base64"));
    }
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-threads", "4", "-framerate", "15",
      "-i", path.join(frames, "%04d.jpg"), "-c:v", "libx264", "-threads", "4", "-pix_fmt", "yuv420p",
      "-movflags", "+faststart", path.join(out, "route.mp4")], { stdio: "inherit" });
    for (const frame of [20, 95, 170, 245, 320, 395]) {
      const name = `${String(frame).padStart(4, "0")}.jpg`;
      writeFileSync(path.join(out, `route-${name}`), readFileSync(path.join(frames, name)));
    }
    rmSync(frames, { recursive: true });
    console.log("route peak", { draws, triangles });
  }
  if (only.includes("reload")) {
    const before = await run(`(async () => {
      document.querySelector("#play").click();
      kade.put(-.4, 4, 2.4, Math.PI);
      await kade.sim(16, (c, i) => { c.cinema = i === 0; });
      if (!kade.world.cinema.on) throw Error("The R camera did not start");
      dispatchEvent(new KeyboardEvent("keydown", { code: "Escape" }));
      if (kade.playing || kade.world.cinema.on) throw Error("Pause did not interrupt the R camera");
      return JSON.parse(localStorage.getItem("afterkade.save.auto")).heroes.kade.at;
    })()`);
    await send("Page.reload");
    await ready();
    const after = await run(`[kade.active().pos.x, kade.active().pos.y, kade.active().pos.z]`);
    if (Math.hypot(...after.map((v, i) => v - before[i])) > .02) throw Error("The terrace save did not restore the player");
    console.log("reload", JSON.stringify({ before, after }));
  }
  socket.close();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  clearInterval(watch);
  console.log(`peak memory of browser and this script: ${peak.toFixed(0)} MB`);
  stop();
  rmSync(PROFILE, { recursive: true, force: true });
}
