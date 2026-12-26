import type { Loading } from "./loading.ts";

const loader = document.querySelector<HTMLElement>("#loader")!;
const progress = document.querySelector<HTMLElement>("#progress")!;
const bar = document.querySelector<HTMLProgressElement>("#bar")!;
const detail = document.querySelector<HTMLElement>("#load-detail")!;
const retry = document.querySelector<HTMLButtonElement>("#load-retry")!;
const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
let pending: number | undefined;
let settled = false;

function showStage(message: string) {
  if (pending !== undefined) cancelAnimationFrame(pending);
  pending = undefined;
  progress.textContent = message;
  detail.textContent = "";
  detail.hidden = true;
  bar.removeAttribute("value");
}

const loading: Loading = {
  assets(got, total) {
    if (settled) return;
    if (pending !== undefined) cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => {
      pending = undefined;
      if (progress.textContent !== "Downloading artwork") showStage("Downloading artwork");
      detail.hidden = false;
      if (total === null || total === 0) {
        bar.removeAttribute("value");
        detail.textContent = `${mb(got)} MB received`;
      } else {
        bar.value = got / total;
        detail.textContent = `${mb(got)} of ${mb(total)} MB received`;
      }
    });
  },
  stage(stage) {
    if (!settled) showStage(stage === "scene" ? "Building the harbour" : "Preparing the first frame");
  },
};

retry.addEventListener("click", () => location.reload());
showStage("Starting the engine");

try {
  const { start } = await import("./main.ts");
  await start(loading);
  settled = true;
  loader.hidden = true;
  loader.closest("#menu")?.classList.remove("loading");
} catch (error) {
  settled = true;
  console.error(error);
  showStage("The game could not start.");
  bar.hidden = true;
  retry.hidden = false;
  retry.focus();
}
