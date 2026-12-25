(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const key = async (code, ms = 42) => { shotKey(code, true); await wait(ms); shotKey(code, false); };
  const guard = async ms => {
    shotMouse({type:"mousePressed", x:650, y:370, button:"right", clickCount:1});
    await wait(ms);
    shotMouse({type:"mouseReleased", x:650, y:370, button:"right", clickCount:1});
  };
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 170; i++) await wait(200);
  const {world:w, view, active} = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  const boss = w.crab;
  document.querySelector("#play").click();
  await key("Tab"); await wait(450);
  kade.put(-.7, .035, -10.35, Math.PI);
  // Resume at the checkpoint immediately after the third guard round.
  w.fight.cleared = 3;
  const chunks = [], stream = view.canvas.captureStream(30), audio = kade.captureAudio?.();
  if (audio) stream.addTrack(audio);
  const recorder = new MediaRecorder(stream, {mimeType:"video/webm;codecs=vp8,opus", videoBitsPerSecond:4200000});
  recorder.ondataavailable = e => chunks.push(e.data);
  const result = new Promise(resolve => recorder.onstop = () => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(new Blob(chunks, {type:"video/webm"}));
  });
  recorder.start(1000);
  const start = performance.now(), events = [], sample = {};
  const peak = {draws:0, triangles:0};
  await key("KeyE");
  let settledView = false;
  let previous = "", parried = false, jumped = false, finished = false, snapDodge = false, guarded = -1;
  const encountered = new Set();
  while (performance.now() - start < 30000) {
    const h = active(), s = h.fight, m = boss.move, t = boss.time;
    const distance = Math.hypot(h.pos.x - boss.pos.x, h.pos.z - boss.pos.z);
    if (m !== previous) {
      previous = m; events.push([Math.round(performance.now() - start), m, h.name, s.hp, boss.hp, distance]);
      encountered.add(m);
    }
    if (m !== "heap" && m !== "dead") {
      view.stats(sample); peak.draws = Math.max(peak.draws, sample.draws); peak.triangles = Math.max(peak.triangles, sample.triangles);
    }
    if (finished && m === "dead" && t > 2.6 && !settledView) {
      settledView = true;
      await key("KeyS", 580);
    }
    if (s.move === "idle" && !finished) {
      if (m === "sweep" && distance < 2.74 && t > .716 && t < .789 && guarded !== boss.choice) {
        guarded = boss.choice; await guard(125);
      } else if (m === "tipped" && jumped && distance < 2.00) {
        await key("KeyF"); finished = boss.move === "finish";
      } else if (m === "tipped" && !parried) parried = true;
      else if (m === "snap" && !snapDodge && t > .48 && t < .57 && distance < 2.3) {
        snapDodge = true; await key("Space");
      } else if (m === "tiles" && t > .55 && t < .69 && guarded !== boss.choice) {
        guarded = boss.choice; await guard(440);
      } else if (m === "roof" && distance < 1.88 && t > 1.9 && !jumped) await key("KeyS", 130);
      else if (m === "jump" && t > .42) jumped = true;
      else if ((m === "stalk" || m === "entrance" && t > 1.4 || m === "tipped" && jumped) && distance > (jumped ? 1.68 : 1.92)) {
        const yaw = w.camera.yaw, dx = boss.pos.x - h.pos.x, dz = boss.pos.z - h.pos.z;
        const front = Math.sin(yaw) * dx + Math.cos(yaw) * dz, right = -Math.cos(yaw) * dx + Math.sin(yaw) * dz;
        await key(Math.abs(front) > Math.abs(right) ? front > 0 ? "KeyW" : "KeyS" : right > 0 ? "KeyD" : "KeyA", 77);
      }
    }
    await wait(12);
  }
  recorder.stop();
  return {audio:await result, backend:view.backend, win:boss.won, peak, events, encountered:[...encountered]};
})()
