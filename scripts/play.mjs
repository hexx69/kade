// Tiny static server for the playable build. Survives folder updates and the shell that started it.
//   node scripts/play.mjs [folder] [port]          (serves this Mac only)
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join, normalize, sep } from "node:path";
const root = process.argv[2] ?? join(homedir(), "Games/the-late-kade"), port = Number(process.argv[3] ?? 5200);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".wasm": "application/wasm", ".svg": "image/svg+xml",
  ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".webm": "audio/webm", ".ogg": "audio/ogg", ".m4a": "audio/mp4", ".mp3": "audio/mpeg" };
const session=process.env.KADE_ROOM==="1" ? (await import("../src/network/session.mjs")).session() : null;
const access = process.env.KADE_ACCESS_LOG === "1";
createServer((req, res) => {
  if(session && req.url==="/session")return session(req,res);
  let path; try { path = normalize(join(root, decodeURIComponent(new URL(req.url, "http://x").pathname))); } catch { res.writeHead(400).end(); return; }
  if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  if (path === root || path.endsWith(sep)) path = join(path, "index.html");
  let size; try { const s = statSync(path); if (!s.isFile()) throw 0; size = s.size; } catch { res.writeHead(404).end("not found"); return; }
  res.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream", "Content-Length": size, "Cache-Control": path.endsWith(".kpk") ? "public, max-age=31536000, immutable" : "no-cache",
    "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Embedder-Policy": "require-corp" });
  if (req.method === "HEAD") { res.end(); return; }
  if (access) res.on("finish", () => console.log(Date.now(), size, req.url));
  createReadStream(path).on("error", () => res.destroy()).pipe(res);
}).listen(port, "localhost", () => console.log(`http://localhost:${port}  <-  ${root}`));
