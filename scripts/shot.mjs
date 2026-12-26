// Opens a page in a throwaway headless Chrome (real GPU), prints its console and errors, and saves screenshots.
//   node scripts/shot.mjs <url> <out.png> [--wait ms] [--size 1920x1080] [--click x,y --after ms] [--do "js;;js"] [--eval js]
// --do runs each snippet (separated by ;;) after the wait, 600 ms apart. --eval prints a value just before the screenshot.
// --keys exposes shotKey("KeyW", true/false) to scenario snippets and sends Chrome keyboard input.
// --keys also exposes shotMouse({type, x, y, ...}) for native mouse input.
// --startup measures a fresh profile and a normal reload at the title, with no click.
// --game-shot captures the game's P output. --no-shot skips the final image.
// --reload-strip reloads after each --strip snippet and waits for the After Kade title.
// --hero kade selects Kade for a fresh profile. --audio-data saves the eval result's base64 audio as WebM.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, out, ...rest] = process.argv.slice(2);
const opt = (name, fallback) => { const i = rest.indexOf(`--${name}`); return i < 0 ? fallback : rest[i + 1]; };
const [w, h] = opt("size", "1920x1080").split("x").map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "kade-chrome-"));
// On the test server CHROME names the browser and CHROME_FLAGS adds what its graphics card needs.
const chrome = spawn(process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", [...(process.env.CHROME_FLAGS ?? "").split(" ").filter(Boolean),
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, `--window-size=${w},${h}`,
  "--enable-unsafe-webgpu", "--no-first-run", "--no-default-browser-check", "--mute-audio", "--disable-extensions", "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });

let failed = false;
try {
  const browserWs = await new Promise((resolve, reject) => {
    let text = "";
    chrome.stderr.on("data", (d) => { text += d; const m = text.match(/DevTools listening on (ws:\S+)/); if (m) resolve(m[1]); });
    chrome.on("exit", () => reject(new Error("Chrome exited early:\n" + text)));
    setTimeout(() => reject(new Error("Chrome did not start")), 20000);
  });
  const ws = new WebSocket(browserWs);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    pending.set(++id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
  ws.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); return; }
    if (m.method === "Runtime.consoleAPICalled") console.log(`[${m.params.type}]`, ...m.params.args.map((a) => a.value ?? a.description ?? a.type));
    if (m.method === "Runtime.bindingCalled" && m.params.name === "__kadeShotKey") {
      const [code, down] = JSON.parse(m.params.payload);
      const letter = /^Key[A-Z]$/.test(code), special = {
        Space: [" ", 32], Escape: ["Escape", 27], ShiftLeft: ["Shift", 16],
        Enter: ["Enter", 13], Tab: ["Tab", 9], ArrowLeft: ["ArrowLeft", 37],
        ArrowUp: ["ArrowUp", 38], ArrowRight: ["ArrowRight", 39], ArrowDown: ["ArrowDown", 40],
      };
      const [key, windowsVirtualKeyCode] = letter ? [code[3].toLowerCase(), code.charCodeAt(3)] : special[code] ?? [code, 0];
      send("Input.dispatchKeyEvent", {type: down ? "rawKeyDown" : "keyUp", code, key, windowsVirtualKeyCode}, m.sessionId)
        .catch(error => { failed = true; console.error(error.message); });
    }
    if (m.method === "Runtime.bindingCalled" && m.params.name === "__kadeShotMouse") {
      send("Input.dispatchMouseEvent", JSON.parse(m.params.payload), m.sessionId)
        .catch(error => { failed = true; console.error(error.message); });
    }
    if (m.method === "Runtime.exceptionThrown") { failed = true; const e = m.params.exceptionDetails; console.log("[EXCEPTION]", e.exception?.description ?? e.text); }
    if (m.method === "Log.entryAdded" && m.params.entry.level !== "verbose") console.log(`[${m.params.entry.level}]`, m.params.entry.text, m.params.entry.url ?? "");
    // workers attach as their own sessions, so their consoles are covered too
    if (m.method === "Target.attachedToTarget") {
      const s = m.params.sessionId;
      for (const d of ["Runtime.enable", "Log.enable"]) send(d, {}, s).catch(() => {});
      send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, s).catch(() => {});
    }
  };
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sessionId);
  if (opt("hero") === "kade") {
    const origin = new URL(url).origin;
    await send("Page.navigate", { url: new URL("/version.json", origin).href }, sessionId);
    let selected = false;
    for (let attempt = 0; attempt < 30 && !selected; attempt++) {
      const result = await send("Runtime.evaluate", {
        expression: `location.origin === ${JSON.stringify(origin)} && (localStorage.setItem("kade.hero", "kade"), true)`,
        returnByValue: true,
      }, sessionId);
      selected = result.result?.value === true;
      if (!selected) await sleep(100);
    }
    if (!selected) throw Error("Could not set the saved hero");
  }
  await send("Page.navigate", { url }, sessionId);
  let pageInput = "";
  const run = async (expression) => {
    const r = await send("Runtime.evaluate", { expression: pageInput + expression, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId);
    if (r.exceptionDetails) { failed = true; return "threw: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); }
    return r.result.value;
  };
  if (rest.includes("--startup")) {
    async function startup() {
      const started = Date.now();
      for (;;) {
        const report = await run(`(() => {
          const world = globalThis.world;
          if (!world?.loaded || document.querySelector("#load")?.dataset.phase !== "ready") return null;
          const requests = performance.getEntriesByType("resource");
          const hero = requests.find(request => request.name.includes("/city/hero/") &&
            new URL(request.name).pathname.endsWith(".glb"));
          return { readyMs: world.loaded, titleObservedMs: performance.now(), navigationStart: performance.timeOrigin,
            resources: requests.length, transferredBytes: requests.reduce((bytes, request) => bytes + request.transferSize, 0),
            heroTransferBytes: hero?.transferSize, heroDecodedBytes: hero?.decodedBodySize, heroWorkerStart: hero?.workerStart,
            geometry: world.renderer.info.memory.geometries, viewport: [innerWidth, innerHeight],
            ratio: world.renderer.getPixelRatio(), adapter: world.renderer.backend.device?.adapterInfo?.architecture,
            device: world.renderer.backend.device?.adapterInfo?.vendor };
        })()`);
        if (report) return report;
        if (Date.now() - started > 90000) throw Error("Game did not reach its title");
        await sleep(100);
      }
    }
    const cold = await startup();
    await run("window.__kadeStartup = true");
    await send("Page.reload", {}, sessionId);
    while (await run("window.__kadeStartup === true")) await sleep(60);
    console.log("startup:", JSON.stringify({ cold, warm: await startup() }));
  } else {
    await sleep(Number(opt("wait", "8000")));
  }
  if (rest.includes("--ready")) {
    const started = Date.now();
    while (!(await run("!!globalThis.world?.ui.started && world.fps > 0"))) {
      if (Date.now() - started > 90000) throw Error("Story did not reach its first playable frames");
      await sleep(600);
    }
  }
  if (rest.includes("--keys")) {
    await send("Runtime.enable", {}, sessionId);
    await send("Runtime.addBinding", { name: "__kadeShotKey" }, sessionId);
    await send("Runtime.addBinding", { name: "__kadeShotMouse" }, sessionId);
    pageInput = "window.shotKey = (code, down) => __kadeShotKey(JSON.stringify([code, down])); window.shotMouse = args => __kadeShotMouse(JSON.stringify(args));\n";
  }
  // Real mouse input: element.click() does not grant pointer lock, audio or drag handlers.
  if (opt("click")) {
    const [x, y] = opt("click").split(",").map(Number);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, sessionId);
    await sleep(Number(opt("after", "1500")));
  }
  for (const step of (opt("do", "") || "").split(";;").filter(Boolean)) {
    const result = await run(step);
    if (failed) throw Error(String(result));
    await sleep(600);
  }
  const capture = async file => {
    if (!rest.includes("--game-shot")) {
      const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
      writeFileSync(file, Buffer.from(data, "base64"));
      return;
    }
    await run(`window.__kadePhoto = new Promise(resolve => {
      const click = HTMLAnchorElement.prototype.click;
      const timer = setTimeout(() => { HTMLAnchorElement.prototype.click = click; resolve(null); }, 12000);
      HTMLAnchorElement.prototype.click = function () {
        if (!this.download?.endsWith(".png") || !this.href.startsWith("blob:")) return click.call(this);
        HTMLAnchorElement.prototype.click = click;
        clearTimeout(timer);
        fetch(this.href).then(response => response.blob()).then(blob => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        }).catch(() => resolve(null));
      };
    }); null`);
    for (const type of ["rawKeyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", { type, code: "KeyP", key: "p", windowsVirtualKeyCode: 80 }, sessionId);
    }
    const data = await run("window.__kadePhoto");
    if (!data || typeof data !== "string") throw Error("Game photo unavailable");
    writeFileSync(file, Buffer.from(data, "base64"));
  };
  // --strip "js;;js": runs each snippet, waits, and saves <out>-1.png, -2.png ... from the same session
  let n = 0;
  for (const step of (opt("strip", "") || "").split(";;").filter(Boolean)) {
    const value = await run(step);
    if (failed) throw Error(String(value));
    if (rest.includes("--reload-strip")) {
      await send("Page.reload", {}, sessionId);
      const started = Date.now();
      while (!(await run('!!globalThis.kade && document.querySelector("#loader")?.hidden').catch(() => false))) {
        if (Date.now() - started > 45000) throw Error("After Kade did not reach its title after reloading");
        await sleep(150);
      }
    }
    await sleep(Number(opt("gap", "900")));
    await capture(out.replace(/\.png$/, `-${++n}.png`));
    if (value !== undefined && value !== null) console.log(n, JSON.stringify(value).slice(0, 200));
  }
  if (opt("eval")) {
    const result = await run(opt("eval"));
    if (rest.includes("--audio-data") && result?.audio) {
      writeFileSync(out.replace(/\.png$/, ".webm"), Buffer.from(result.audio, "base64"));
      delete result.audio;
    }
    console.log("eval:", JSON.stringify(result));
  }
  if (!rest.includes("--no-shot")) {
    await capture(out);
    console.log("saved", out);
  }
  await send("Browser.close").catch(() => {});
} catch (e) { failed = true; console.error(String(e)); } finally {
  // Wait for Chrome to finish its service worker and cache writes before removing the profile.
  if (chrome.exitCode === null && chrome.signalCode === null) {
    const exited = new Promise(resolve => chrome.once("exit", resolve));
    chrome.kill();
    await Promise.race([exited,sleep(6000)]);
    if (chrome.exitCode === null && chrome.signalCode === null) chrome.kill("SIGKILL");
  }
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.warn("Chrome profile cleanup:", error.message);
  }
}
process.exit(failed ? 1 : 0);
