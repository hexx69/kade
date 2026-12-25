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
  const scenes = [
    { at: 1.0, spawn: [10.8,.03,-29.65,Math.PI], route: [
      { label: "bay", x: 11.3, z: -36.6 },
      { label: "surf", x: 13.4, z: -47.1 },
      { label: "along the bay", x: 22.9, z: -50.7 },
    ] },
    { at: 12.5, spawn: [15,-3.55,-51.8,2.91], route: [
      { label: "dive", dive: 2.35 },
      { label: "drowned landing", x: 15.25, z: -60.45 },
      { label: "around the columns", x: 19.5, z: -61.2 },
      { label: "raise to surface", x: 21.7, z: -54.8, ascend: true },
    ] },
    { at: 26.0, spawn: [-25.0,4.45,4.7,-2.91], route: [
      { label: "wheat", x: -27.9, z: -.7 },
      { label: "stack", x: -28.1, z: -3.59 },
      { label: "hay hollow", x: -28, z: -6, jump: true },
      { label: "leave the hollow", x: -28.2, z: -8.85, jump: true },
      { label: "walk through the wheat", x: -38.3, z: -8.9, walk: true },
      { label: "olive grove", x: -42.5, z: -10.1, walk: true },
    ] },
  ];
  let chapter = -1, leg = 0, changed = 0, phase = -1;
  const samples = [], modes = new Set(), start = performance.now();
  let breath = 40;
  recorder.start(800);
  while (performance.now() - start < 40000) {
    const age = (performance.now() - start) / 1000;
    if (scenes[chapter+1] && age >= scenes[chapter+1].at) {
      keys();
      chapter++;
      leg = 0;
      changed = age;
      kade.put(...scenes[chapter].spawn);
    }
    const h = active(), goal = scenes[chapter]?.route[leg];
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
          const drive = goal.walk ? [] : ["ShiftLeft"];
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
  return { audio: await encoded, samples, modes: [...modes], breath, chapter, reached: leg, backend: view.backend };
})()
