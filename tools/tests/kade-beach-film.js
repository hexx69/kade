(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 220; i++) await wait(200);
  const { view, world, active } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#play").click();
  const chunks = [];
  const stream = view.canvas.captureStream(30), audio = kade.captureAudio?.();
  if (audio) stream.addTrack(audio);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 3200000 });
  recorder.ondataavailable = e => chunks.push(e.data);
  const encoded = new Promise(resolve => recorder.onstop = () => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(new Blob(chunks, { type: "video/webm" }));
  });
  const held = new Set();
  const keys = (...next) => {
    for (const k of held) if (!next.includes(k)) { shotKey(k, false); held.delete(k); }
    for (const k of next) if (!held.has(k)) { shotKey(k, true); held.add(k); }
  };
  const route = [
    { label: "quay", x: -.25, z: -23.4 },
    { label: "bay approach", x: 8.4, z: -27 },
    { label: "surf", x: 8.4, z: -46.8 },
    { label: "dive", dive: 1.5 },
    { label: "out", x: 8.4, z: -29, ascend: true },
    { label: "stairs approach", x: -.48, z: -20.8 },
    { label: "upper terrace", x: -.48, z: 6.7 },
    { label: "meadow", x: -27.65, z: 6.7 },
    { label: "haystack approach", x: -27.65, z: -3.85 },
    { label: "haystack", x: -28, z: -6, jump: true },
  ];
  let leg = 0, changed = 0, phase = -1;
  const samples = [], modes = new Set(), start = performance.now();
  let breath = 40;
  recorder.start(800);
  while (performance.now() - start < 40000) {
    const age = (performance.now() - start) / 1000, h = active(), goal = route[leg];
    modes.add(h.water.mode); breath = Math.min(breath, h.water.breath);
    if (age >= 1.1 && goal) {
      if (goal.dive) {
        keys("KeyW", "KeyC");
        if (age - changed > goal.dive) { leg++; changed = age; }
      } else {
        const x = goal.x - h.pos.x, z = goal.z - h.pos.z;
        const yaw = world.camera.yaw, f = x * Math.sin(yaw) + z * Math.cos(yaw), right = -x * Math.cos(yaw) + z * Math.sin(yaw);
        if (Math.hypot(x, z) < .78) { leg++; changed = age; keys(); }
        else {
          const drive = ["ShiftLeft"];
          const limit = Math.max(Math.abs(f), Math.abs(right)) * .46;
          if (Math.abs(f) >= limit) drive.push(f > 0 ? "KeyW" : "KeyS");
          if (Math.abs(right) >= limit) drive.push(right > 0 ? "KeyD" : "KeyA");
          if ((goal.ascend && h.water.mode === "swim") || goal.jump) drive.push("Space");
          keys(...drive);
        }
      }
    } else keys();
    if (Math.floor(age) !== phase) {
      phase = Math.floor(age);
      samples.push({ t: phase, goal: goal?.label, x: +h.pos.x.toFixed(2), y: +h.pos.y.toFixed(2), z: +h.pos.z.toFixed(2), water: h.water.mode, ...view.stats({}) });
    }
    await wait(40);
  }
  keys();
  recorder.stop();
  return { audio: await encoded, samples, modes: [...modes], breath, reached: leg, backend: view.backend };
})()
