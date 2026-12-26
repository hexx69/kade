// node board/build.mjs   Turns board.json into one clean page the owner can read in ten seconds: PLAN.html
// The page answers, in this order: what works, what is being built, what comes next, what the owner has to do.
// Pictures appear only inside an opened line, small, one each. Never add a picture gallery.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
const here = new URL("./", import.meta.url), B = JSON.parse(readFileSync(new URL("board.json", here)));
const esc = (s = "") => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const file = (n) => new URL(`img/${n}.jpg`, here), used = new Set();
const STATE = { todo: "Open", doing: "In work", paused: "Paused", look: "Playable", done: "Done" }, ROAD = { done: "Live", now: "Being built", next: "Next", later: "Later" };
for (const i of B.items) {
  if (!STATE[i.status]) throw Error(`${i.id}: unknown status ${i.status}`);
  if (i.now < 0 || i.now > 10) throw Error(`${i.id}: score ${i.now}`);
  if (i.picture && !existsSync(file(i.picture))) throw Error(`${i.id}: no picture ${i.picture}`);
  if (["look", "done"].includes(i.status) && !i.picture) throw Error(`${i.id}: ${i.status} without a picture`);
}
for (const r of B.road) if (!ROAD[r.state]) throw Error(`road: unknown state ${r.state}`);

const small = (n) => {
  const cache = new URL("../.cache/board/", here), out = new URL(`${n}.jpg`, cache);
  mkdirSync(cache, { recursive: true });
  if (!existsSync(out) || statSync(out).mtimeMs < statSync(file(n)).mtimeMs) {
    try { execFileSync("sips", ["-Z", "560", "-s", "formatOptions", "60", fileURLToPath(file(n)), "--out", fileURLToPath(out)], { stdio: "ignore" }); } catch { return file(n); }
  }
  return out;
};
const groups = [["Good", (n) => n >= 7], ["Works, still rough", (n) => n >= 4 && n < 7], ["Started", (n) => n > 0 && n < 4], ["Not started", (n) => n === 0]]
  .map(([name, fits], k) => ({ name, k, count: B.items.filter((i) => fits(i.now)).length }));
const live = B.road.filter((r) => r.state === "done").length;

const road = B.road.map((r) => `<li class="${r.state}"><span class="dot" aria-hidden="true"></span><span><b>${esc(r.name)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ""}</span><em>${ROAD[r.state]}</em></li>`).join("");
const row = (i) => { if (i.picture) used.add(i.picture); return `<details class="row"><summary><span>${esc(i.name)}</span><span class="score"><i style="width:${i.now * 10}%"></i></span><b>${i.now}</b></summary><div>${i.note ? `<p>${esc(i.note)}</p>` : ""}<p class="dim">Finished when: ${esc(i.done)}.</p>${i.picture ? `<img data-p="${i.picture}" alt="${esc(i.name)}">` : ""}</div></details>`; };
const parts = B.stages.map((s) => { const l = B.items.filter((i) => i.stage === s.n).sort((a, b) => b.now - a.now); return `<details class="stage"><summary><b>${s.n}. ${esc(s.name)}</b><span class="dim">${l.filter((i) => i.now >= 4).length} of ${l.length} work</span></summary>${l.map(row).join("")}</details>`; }).join("");
const news = (B.news ?? []).slice(0, 6).map((n) => `<li><time>${esc(n.time)}</time>${esc(n.text)}</li>`).join("");

const body = `<header><h1>${esc(B.title)}</h1>${B.play ? `<a class="play" href="${esc(B.play)}">Play the live game</a>` : ""}</header>
<p class="lead"><b>${live} of ${B.road.length} steps are live.</b> Updated ${esc(B.updated)}, ${new Date().toTimeString().slice(0, 5)}.</p>
${B.ask?.length ? `<section class="ask"><h2>You are needed</h2><ul>${B.ask.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></section>` : ""}
<section><h2>Steps</h2><ol class="road">${road}</ol></section>
<section><h2>All ${B.items.length} parts of the game</h2><div class="mix" role="img" aria-label="${groups.map((g) => `${g.name}: ${g.count}`).join(", ")}">${groups.map((g) => `<i class="k${g.k}" style="flex:${g.count}"></i>`).join("")}</div>
<ul class="legend">${groups.map((g) => `<li><i class="k${g.k}"></i>${g.name} <b>${g.count}</b></li>`).join("")}</ul>${parts}</section>
<section><h2>Last changes</h2><ul class="news">${news}</ul></section>
${B.limit ? `<p class="dim">${esc(B.limit)}</p>` : ""}`;
const pics = Object.fromEntries([...used].map((n) => [n, "data:image/jpeg;base64," + readFileSync(small(n)).toString("base64")]));
const css = `:root{color-scheme:light dark;--fg:var(--foreground,light-dark(#17181c,#ececf0));--dim:var(--muted-foreground,light-dark(#5e626d,#a2a6b3));--line:var(--border,light-dark(#d9dbe2,#33363f));--fill:var(--muted,light-dark(#eceef3,#23262e));--ok:light-dark(#1f7a4d,#5fcf97);--wait:light-dark(#a86400,#f0b95a);--bad:light-dark(#b9bcc6,#4a4e5a)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}body{margin:0;color:var(--fg);font:15px/1.5 var(--font-sans,ui-sans-serif,system-ui,sans-serif)}#plan{max-width:680px;margin:auto;padding:24px 16px 48px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}h1{font-size:28px;line-height:1.15;margin:0}h2{font-size:17px;margin:32px 0 8px}p{margin:0 0 8px}.lead{margin-top:8px}.dim,small,time{color:var(--dim)}ul,ol{list-style:none;margin:0;padding:0}
a{color:inherit}.play{border:1px solid var(--fg);border-radius:8px;padding:8px 14px;text-decoration:none;font-weight:600}.play:hover{background:var(--fill)}
.ask{border:1px solid var(--wait);border-radius:8px;padding:12px 16px;margin-top:20px}.ask h2{margin:0 0 4px;color:var(--wait)}
.road li{display:grid;grid-template-columns:14px minmax(0,1fr) auto;gap:12px;padding:10px 0;border-top:1px solid var(--line)}.road small{display:block;font-size:13px}.road em{font-style:normal;font-size:13px;color:var(--dim)}.dot{width:12px;height:12px;border-radius:50%;margin-top:5px;border:2px solid var(--bad)}
.road .done .dot{background:var(--ok);border-color:var(--ok)}.road .done em{color:var(--ok)}.road .now .dot{background:var(--wait);border-color:var(--wait)}.road .now em{color:var(--wait);font-weight:600}.road .later b{font-weight:400;color:var(--dim)}
.mix{display:flex;gap:2px;height:14px;border-radius:7px;overflow:hidden}.k0{background:var(--ok)}.k1{background:var(--wait)}.k2{background:var(--dim)}.k3{background:var(--fill)}.legend{display:flex;flex-wrap:wrap;gap:4px 18px;margin:8px 0 16px;font-size:13px}.legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}summary:focus-visible,a:focus-visible{outline:2px solid var(--wait);outline-offset:2px;border-radius:4px}.stage{border-top:1px solid var(--line)}.stage>summary{display:flex;justify-content:space-between;gap:12px;padding:10px 0}
.row{margin-left:16px;border-top:1px solid var(--line)}.row>summary{display:grid;grid-template-columns:minmax(0,1fr) 72px 20px;gap:12px;align-items:center;padding:7px 0}.row>summary b{text-align:right;font-variant-numeric:tabular-nums}.score{height:6px;border-radius:3px;background:var(--fill);overflow:hidden}.score i{display:block;height:100%;background:var(--ok)}.row>div{padding:0 0 12px}.row img{display:block;width:min(100%,360px);border-radius:6px}
.news li{display:grid;grid-template-columns:104px minmax(0,1fr);gap:12px;padding:6px 0;border-top:1px solid var(--line)}`;
writeFileSync(new URL("../PLAN.html", here), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(B.title)}</title><style>${css}</style><body><div id="plan">${body}</div><script>const P=${JSON.stringify(pics)};for(const d of document.querySelectorAll(".row"))d.addEventListener("toggle",()=>{const i=d.querySelector("img[data-p]");if(i&&!i.src)i.src=P[i.dataset.p]})</script></body></html>`);
console.log(`PLAN.html: ${live} of ${B.road.length} steps live, ${B.items.length} parts, ${(statSync(new URL("../PLAN.html", here)).size / 1e6).toFixed(1)} MB`);
