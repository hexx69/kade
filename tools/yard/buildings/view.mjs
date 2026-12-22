const canvas = document.querySelector('canvas');
const building = document.querySelector('#building');
const mode = document.querySelector('#mode');
const light = document.querySelector('#light');
const status = document.querySelector('#status');
const worker = new Worker(new URL('./view-worker.mjs', import.meta.url), { type: 'module' });
const waiting = new Map();
let request = 0;
function dimensions() { return { width: innerWidth, height: innerHeight }; }
function paint() {
  const id = ++request;
  const value = { ...dimensions(), id, name: building.value, mode: mode.value, light: light.value };
  return new Promise((resolve) => {
    waiting.set(id, resolve);
    worker.postMessage(value);
  });
}
worker.onmessage = ({ data }) => {
  if (data.buildings) {
    for (const item of data.buildings) building.add(new Option(item.name, item.name));
    const query = new URLSearchParams(location.search);
    globalThis.yard = (view = mode.value, name = building.value, lighting = light.value) => {
      mode.value = view;
      building.value = name;
      light.value = lighting;
      return paint();
    };
    void globalThis.yard(query.get('view') ?? 'row', query.get('name') ?? building.value);
    return;
  }
  status.textContent = data.error ?? data.label;
  globalThis.yardResult = data;
  waiting.get(data.id)?.(data);
  waiting.delete(data.id);
  if (data.error) console.error(data.error);
};
worker.onerror = (event) => { status.textContent = event.message; };
for (const field of [building,mode,light]) field.addEventListener('change', () => paint());
window.addEventListener('resize', () => globalThis.yard && paint());
for (const [id, offset] of [['previous', -1], ['next', 1]]) {
  document.querySelector('#'+id).onclick = () => {
    building.selectedIndex = (building.selectedIndex+offset+building.length)%building.length;
    void paint();
  };
}
const surface = canvas.transferControlToOffscreen();
worker.postMessage({ canvas: surface, ...dimensions() }, [surface]);
