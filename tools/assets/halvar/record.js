// Evaluated by the remote capture driver after the real terrace has loaded.
(async () => {
  const { sim, world, put, view, active } = kade;
  world.active = 1;
  document.querySelector("#menu").hidden = true;
  put(0, .09, -9.15, 0);
  const stream = view.canvas.captureStream(24);
  const video = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 3_000_000 });
  const chunks = [];
  video.ondataavailable = (event) => chunks.push(event.data);
  const done = new Promise((resolve) => { video.onstop = resolve; });
  const actions = new Set();
  const start = performance.now();
  let step = 0;
  video.start();
  while (performance.now() - start < 11000) {
    const next = Math.min(660, Math.floor((performance.now() - start) * .060));
    if (next <= step) { await new Promise(requestAnimationFrame); continue; }
    if (step < 126 && next >= 126) put(5, 4.03, 6.63, 0);
    if (step < 258 && next >= 258) put(-2, 4.03, 10, 0);
    const h = active(), { x, y, z } = h.pos;
    view.frame = { eye: [x - 2.58, y + 1.35, z - 2.22], at: [x, y + .90, z], fov: 42 };
    await sim(next - step, (input, n) => {
      const tick = step + n;
      input.moveY = tick < 530 ? 1 : 0;
      input.walk = tick < 126;
      input.run = tick >= 258 && tick < 530;
      input.jump = tick === 144;
    });
    actions.add(h.action);
    step = next;
    await new Promise(requestAnimationFrame);
  }
  video.stop();
  await done;
  stream.getTracks().forEach((track) => track.stop());
  const data = await new Promise((resolve) => {
    const file = new FileReader();
    file.onload = () => resolve(String(file.result).split(",")[1]);
    file.readAsDataURL(new Blob(chunks, { type: video.mimeType }));
  });
  return { audio: data, simulationSteps: step, actions: [...actions], backend: view.backend };
})()
