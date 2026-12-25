// The first, tiny script: fetch the game with a megabyte counter, then start it.
// The build writes the list of files and their sizes into the page (vite.config.ts).
const progress = document.querySelector<HTMLElement>("#progress")!, bar = document.querySelector<HTMLProgressElement>("#bar")!;
const files: [string, number][] = JSON.parse(document.querySelector("#kade-files")?.textContent ?? "[]");
const total = files.reduce((sum, [, size]) => sum + size, 0), mb = (bytes: number) => (bytes / 1e6).toFixed(1);
let got = 0;
const show = () => { progress.textContent = `Loading ${mb(got)} of ${mb(total)} MB`; bar.value = got / total; };

async function fetchAll() {
  if (!total) return;
  show();
  await Promise.all(files.map(async ([url]) => {
    const response = await fetch(url);
    if (!response.ok || !response.body) throw Error(`${response.status} for ${url}`);
    for (const reader = response.body.getReader();;) {
      const { done, value } = await reader.read();
      if (done) return;
      got += value.length; show();
    }
  }));
}
try {
  await fetchAll();
  progress.textContent = `${total ? mb(total) + " MB loaded. " : ""}Building the terrace…`;
  const { start } = await import("./main.ts");
  await start();
  progress.textContent = total ? `${mb(total)} MB loaded` : "Ready";
  bar.hidden = true;
} catch (error) {
  console.error(error);
  progress.textContent = `The game could not start: ${error instanceof Error ? error.message : error}`;
}
export {};
