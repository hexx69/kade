const canvas = document.querySelector('canvas');
const clip = document.querySelector('#clip');
const angle = document.querySelector('#angle');
const lod = document.querySelector('#lod');
const person = document.querySelector('#person');
const status = document.querySelector('#status');
const worker = new Worker(new URL('./view-worker.mjs', import.meta.url), { type: 'module' });
const offscreen = canvas.transferControlToOffscreen();
let state = { clip: 'idle_1', angle: 'front', lod: 'near', time: null, person: '' };
globalThis.peopleReview = {
  ready: false,
  set(update) {
    state = { ...state, ...update };
    clip.value = state.clip;
    angle.value = state.angle;
    lod.value = state.lod;
    person.value = state.person;
    worker.postMessage({ type: 'pose', ...state });
    status.value = state.clip + ' · ' + state.angle + (state.time === null ? '' : ' · ' + state.time + ' s');
  },
};
worker.onmessage = ({ data }) => {
  if (data.error) {
    status.value = data.error;
    console.error(data.error);
    return;
  }
  clip.replaceChildren(...data.clips.map(name => new Option(name, name)));
  person.append(...data.people.map(name => new Option(name, name)));
  globalThis.peopleReview.ready = true;
  globalThis.peopleReview.backend = data.backend;
  globalThis.peopleReview.set(state);
};
worker.onerror = event => {
  status.value = event.message;
  console.error(event.message);
};
for (const control of [clip, angle, lod, person]) {
  control.addEventListener('change', () => globalThis.peopleReview.set({
    clip: clip.value, angle: angle.value, lod: lod.value, time: null, person: person.value,
  }));
}
worker.postMessage({ type: 'start', canvas: offscreen, width: canvas.clientWidth, height: canvas.clientHeight }, [offscreen]);
new ResizeObserver(() => worker.postMessage({
  type: 'resize', width: canvas.clientWidth, height: canvas.clientHeight,
})).observe(canvas);
