// Pass this file to scripts/remote.sh gpu with --eval and --audio-data.
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; i < 200 && (!globalThis.kade || document.querySelector("#play").hidden); i++)
    await sleep(100);
  if (!globalThis.kade || document.querySelector("#play").hidden) throw Error("Title did not load");
  document.querySelector("#play").click();
  const track = kade.captureAudio();
  if (!track) throw Error("No game audio track");
  await sleep(2500);

  // Fixed waypoints keep all eight areas in the same minute. Walk or swim locally at each waypoint.
  const stops = [
    ["terrace", [0, 4.03, 5, Math.PI]],
    ["stairs", [0, 2.1, -4, Math.PI]],
    ["market", [8, .02, -15, Math.PI]],
    ["quay", [-2, .02, -26, Math.PI]],
    ["beach", [12, -.52, -33.1, Math.PI]],
    ["meadow", [-28, 4.75, 1, 0]],
    ["sea surface", [13, -2.65, -45, Math.PI]],
    ["sea floor", [16.2, -7.4, -55.6, Math.PI]],
  ];
  const recorder = new MediaRecorder(new MediaStream([track]), { mimeType: "audio/webm;codecs=opus" });
  const chunks = [], rows = [];
  const done = new Promise(resolve => recorder.onstop = resolve);
  recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
  const start = performance.now();
  recorder.start();
  const timer = setTimeout(() => recorder.stop(), 60_150);
  try {
    for (let index = 0; index < stops.length; index++) {
      const [name, point] = stops[index];
      kade.put(...point);
      const until = start + (index + 1) * 7500;
      let sampled = false;
      while (performance.now() < until) {
        const frame = performance.now();
        await kade.sim(10, c => {
          c.moveY = name === "sea floor" ? .14 : .28;
          c.dive = name === "sea floor";
        });
        if (!sampled) {
          const hero = kade.active();
          rows.push({ name, pos: { ...hero.pos }, mode: hero.water.mode, submerged: hero.water.mode === "swim" && hero.pos.y + hero.height < -1.29 });
          sampled = true;
        }
        const left = Math.min(until - performance.now(), 167 - (performance.now() - frame));
        if (left > 0) await sleep(left);
      }
    }
    await done;
  } finally {
    clearTimeout(timer);
    if (recorder.state !== "inactive") recorder.stop();
  }
  if (rows.length !== 8 || !rows.at(-1).submerged || rows.at(-2).submerged) throw Error(JSON.stringify(rows));

  const blob = new Blob(chunks, { type: recorder.mimeType });
  const audio = await new Promise(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(blob);
  });
  return { rows, bytes: blob.size, audio };
})()
