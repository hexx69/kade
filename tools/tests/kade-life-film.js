(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 170; i++) await wait(200);
  const { world, view } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#play").click();
  const stream = view.canvas.captureStream(30), chunks = [];
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 3600000 });
  recorder.ondataavailable = e => chunks.push(e.data);
  const result = new Promise(resolve => recorder.onstop = () => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(new Blob(chunks, { type: "video/webm" }));
  });
  const jobs = [
    [0, () => {}],
    [7, () => { shotKey("KeyW", true); }],
    [10.7, () => { shotKey("KeyW", false); }],
    [11.5, () => { kade.put(3.7, .02, -11.4, 2.26); }],
    [20, () => { shotKey("KeyW", true); }],
    [21.5, () => { shotKey("KeyW", false); }],
    [22.5, () => { kade.put(-4, .02, -21.4, 3.44); }],
    [28, () => { kade.put(-1.9, .02, -9.7, Math.PI); }],
    [30, () => { shotKey("KeyE", true); }],
    [30.18, () => { shotKey("KeyE", false); }],
  ];
  let i = 0;
  const start = performance.now(), shots = [], sample = {};
  recorder.start(1000);
  while (performance.now() - start < 40000) {
    const age = (performance.now() - start) / 1000;
    if (i < jobs.length && age >= jobs[i][0]) {
      jobs[i++][1]();
      shots.push({ seconds: age, x: kade.active().pos.x, z: kade.active().pos.z, ...view.stats(sample) });
    }
    await wait(45);
  }
  recorder.stop();
  return { audio: await result, shots, backend: view.backend, fight: world.fight.mode };
})()
