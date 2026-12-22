// The game owns the whole screen while it runs: full screen from the first key press, no browser menu on right-click,
// and Escape goes to our pause menu instead of throwing the player out of full screen.
const KEEP = "kade.window";
const wantsWindow = () => { try { return localStorage.getItem(KEEP) === "1"; } catch { return false; } };

type EscapeLock = { lock?(keys: string[]): Promise<void>; unlock?(): void };
const keyboard = () => (navigator as Navigator & { keyboard?: EscapeLock }).keyboard;

/** The player chose; remembered for the next visit. */
export function setFull(on: boolean): Promise<void> | undefined {
  try { localStorage.setItem(KEEP, on ? "0" : "1"); } catch { /* private window */ }
  return on ? enterFull() : document.fullscreenElement ? document.exitFullscreen() : undefined;
}
async function enterFull() {
  if (document.fullscreenElement || !document.fullscreenEnabled) return;
  await document.documentElement.requestFullscreen({ navigationUI: "hide" });
  await keyboard()?.lock?.(["Escape"]).catch(() => {});
}
/** Call inside the key press or click that starts the game. */
export const startFull = () => { if (!wantsWindow()) enterFull().catch(() => {}); };

/** Adds the full-screen buttons and takes the right mouse button away from the browser. */
export function immerse() {
  addEventListener("contextmenu", (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); }, { capture: true });
  addEventListener("dragstart", (e) => e.preventDefault());
  if (!document.fullscreenEnabled) return;
  const buttons = [document.querySelector("#load .kade-mast"), document.querySelector(".kade-menu-mast")].flatMap((place) => {
    if (!place) return [];
    const b = document.createElement("button"); b.type = "button"; b.className = "kade-full";
    b.addEventListener("click", (e) => { e.stopPropagation(); setFull(!document.fullscreenElement)?.catch(() => {}); });
    b.addEventListener("keydown", (e) => e.stopPropagation());
    const resume = place.querySelector("[data-action=resume]"); if (resume) resume.before(b); else place.append(b);
    return [b];
  });
  const say = () => { for (const b of buttons) b.textContent = document.fullscreenElement ? "Leave full screen" : "Full screen"; };
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) keyboard()?.unlock?.(); say(); }); say();
}
