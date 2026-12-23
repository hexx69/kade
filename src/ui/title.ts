import type { Action, Keys } from "./keys.ts";
import "./title.css";

const shots = [
  ["/intro/tallow-day.webp", "Traffic on Tallow Street under a clear sky"],
  ["/intro/dock-evening.webp", "Vera outside the corner grocery at dusk"],
  ["/intro/tallow-dusk.webp", "Low evening sun on Tallow Street"],
] as const;

const controls: readonly [string, readonly Action[]][] = [
  ["Move", ["forward", "left", "backward", "right"]],
  ["Run", ["run"]],
  ["Jump and vault", ["jump"]],
  ["Interact", ["interact"]],
  ["Enter or leave vehicle", ["vehicle"]],
  ["Driving cinematic", ["driveCinema"]],
  ["Right overturned vehicle", ["rightCar"]],
  ["Free framing (Story)", ["framing"]],
  ["Take screenshot / hide display", ["photo", "clean"]],
  ["District map", ["map"]],
  ["Change time of day", ["time"]],
  ["Pause and remap controls", ["pause"]],
];

export function titleExtras(cover: HTMLElement, play: HTMLButtonElement, keys: Keys, motion: () => boolean) {
  const actions = cover.querySelector<HTMLElement>("#title-extras")!;
  const introButton = actions.querySelector<HTMLButtonElement>("[data-intro]")!;
  const controlsButton = actions.querySelector<HTMLButtonElement>("[data-controls]")!;
  const dialog = document.createElement("dialog");
  dialog.className = "kade-title-dialog";
  dialog.setAttribute("aria-labelledby", "kade-title-dialog-label");
  dialog.innerHTML = `
    <header><h2 id="kade-title-dialog-label"></h2><button type="button" data-back>Back</button></header>
    <section class="kade-title-intro" hidden>
      <img width="768" height="432" alt="">
      <footer><button type="button" data-next>Next shot</button><button type="button" data-skip>Skip to play</button></footer>
    </section>
    <section class="kade-title-controls" hidden></section>`;
  cover.append(dialog);
  const intro = dialog.querySelector<HTMLElement>(".kade-title-intro")!;
  const guide = dialog.querySelector<HTMLElement>(".kade-title-controls")!;
  const title = dialog.querySelector("h2")!;
  const frame = intro.querySelector("img")!;
  const skip = intro.querySelector<HTMLButtonElement>("[data-skip]")!;
  const back = dialog.querySelector<HTMLButtonElement>("[data-back]")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let shot = 0, timer = 0, opener: HTMLButtonElement | undefined;

  function showShot() {
    window.clearTimeout(timer);
    const [url, description] = shots[shot];
    frame.src = url;
    frame.alt = description;
    if (reduced.matches || !motion()) return;
    timer = window.setTimeout(nextShot, 3600);
  }
  function nextShot() {
    shot++;
    if (shot === shots.length) dialog.close();
    else showShot();
  }
  function open(button: HTMLButtonElement, isIntro: boolean) {
    opener = button;
    intro.hidden = !isIntro;
    guide.hidden = isIntro;
    title.textContent = isIntro ? "New York Harbor" : "Controls";
    dialog.showModal();
    if (isIntro) {
      shot = 0;
      skip.disabled = play.disabled;
      showShot();
      (skip.disabled ? back : skip).focus();
    } else {
      const list = document.createElement("dl");
      for (const [label, bindings] of controls) {
        const term = document.createElement("dt"), definition = document.createElement("dd");
        term.textContent = label;
        for (const binding of bindings) {
          const key = document.createElement("kbd");
          key.textContent = keys.label(binding);
          definition.append(key);
        }
        list.append(term, definition);
      }
      guide.replaceChildren(list);
      back.focus();
    }
  }

  introButton.onclick = () => open(introButton, true);
  controlsButton.onclick = () => open(controlsButton, false);
  back.onclick = () => dialog.close();
  intro.querySelector<HTMLButtonElement>("[data-next]")!.onclick = nextShot;
  skip.onclick = () => { dialog.close(); play.click(); };
  dialog.onclose = () => {
    window.clearTimeout(timer);
    opener?.focus({preventScroll:true});
  };
  actions.hidden = false;
  return () => { actions.hidden = true; window.clearTimeout(timer); dialog.remove(); };
}
