// This runs before GPU detection so unsupported mobile devices can still
// read release notes and refresh an old tab when a new build is available.
const current = document.querySelector<HTMLMetaElement>('meta[name="kade-build"]')?.content;
const banner = document.querySelector<HTMLElement>("#update")!;
let checking = false, dismissed = "", offered = "";
async function checkRelease() {
  if (!current || document.hidden || checking || !navigator.onLine) return;
  checking = true;
  try {
    const response = await fetch("/version.json", {cache:"no-store",signal:AbortSignal.timeout(10000)});
    if (!response.ok) return;
    const {build, version} = await response.json();
    if (typeof build !== "string" || !build || typeof version !== "string") return;
    if (build === current || build === dismissed) { banner.hidden = true; return; }
    offered = build;
    banner.querySelector("strong")!.textContent = "KADE " + version + " update available";
    banner.hidden = false;
  } catch { /* Offline, or the new release is still being published. */ }
  finally { checking = false; }
}
if (current && banner) {
  banner.querySelector("[data-reload]")!.addEventListener("click",()=>location.reload());
  banner.querySelector("[data-later]")!.addEventListener("click",()=>{
    dismissed = offered;
    banner.hidden = true;
  });
  document.addEventListener("visibilitychange", checkRelease);
  window.addEventListener("online", checkRelease);
  window.addEventListener("kade:pause", checkRelease);
  window.addEventListener("pageshow", checkRelease);
  window.setInterval(checkRelease, 300000);
  void checkRelease();
}
