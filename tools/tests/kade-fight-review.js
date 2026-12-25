(async () => {
  const wait = t => new Promise(resolve => setTimeout(resolve, t));
  const until = async (predicate, ms) => {
    const stop = performance.now() + ms;
    while (!predicate() && performance.now() < stop) await wait(16);
    return predicate();
  };
  const key = async (code, ms = 42) => {
    shotKey(code, true); await wait(ms); shotKey(code, false);
  };
  const mouse = async (button, ms = 48) => {
    shotMouse({type:"mousePressed", x:960, y:520, button, clickCount:1});
    await wait(ms);
    shotMouse({type:"mouseReleased", x:960, y:520, button, clickCount:1});
  };
  if (!await until(() => globalThis.kade && !document.querySelector("#play").hidden, 32000))
    throw Error("Harbour failed to load");
  const {world:w, view, active} = kade;
  if (view.backend !== "WebGPU") throw Error(`Unexpected renderer: ${view.backend}`);
  const mode = globalThis.reviewMode;
  const video = mode !== "probe", events = [];
  document.querySelector("#play").click();
  await wait(150); await key("Tab"); await wait(440);
  let recorder, result;
  if (video) {
    const chunks = [];
    const stream = view.canvas.captureStream(30), audio = kade.captureAudio?.();
    if (audio) stream.addTrack(audio);
    recorder = new MediaRecorder(stream, {mimeType: audio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8", videoBitsPerSecond:4800000});
    recorder.ondataavailable = e => chunks.push(e.data);
    result = new Promise(resolve => recorder.onstop = () => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(",")[1]);
      reader.readAsDataURL(new Blob(chunks, {type:"video/webm"}));
    });
  }
  // The scenario starts at the lower bell. Every action after placement uses the browser's device input.
  kade.put(-.7,.035,-10.35,Math.PI);
  if (mode === "probe") w.fight.cleared = 2;
  recorder?.start(1000);
  const start = performance.now();
  await key("KeyQ"); await wait(650); await key("KeyE");
  let lastMove = "", lastCue = w.fight.serial, lastParry = -1, lastSwing = -1, lastDodge = -1, next = 0, peak = {draws:0, triangles:0};
  let cleared = 0;
  const end = start + (video ? 40000 : 5100);
  while (performance.now() < end) {
    const h = active(), s = h.fight, f = w.fight, now = performance.now();
    const guard = w.guards[f.turn], g = w.guards[f.lock < 0 ? 0 : f.lock];
    const dt = +(now - start).toFixed(0);
    if (f.cleared !== cleared) { cleared = f.cleared; events.push([dt, "cleared", cleared]); }
    if (s.move !== lastMove) { events.push([dt, s.move, +s.hp.toFixed(1), s.charge]); lastMove = s.move; }
    for (; lastCue < f.serial; lastCue++) events.push([dt, f.cue[lastCue % f.cue.length].sound]);
    if (f.round === 3 && f.mode === "active") {
      const stat = view.stats({});
      peak.draws = Math.max(peak.draws,stat.draws); peak.triangles = Math.max(peak.triangles,stat.triangles);
    }
    if (mode === "won" && now >= next) {
      const gap = Math.hypot(h.pos.x - g.pos.x, h.pos.z - g.pos.z);
      const windup = guard?.fight.move === "guardHeavy" ? .75 : .55;
      const remaining = windup - (guard?.fight.time ?? 0);
      if (f.mode === "quiet" && f.cleared < 3 && f.cleared > 0) {
        const dx = -2.15 - h.pos.x, dz = -9.05 - h.pos.z;
        if (Math.hypot(dx, dz) < 1.82) {
          await key("KeyE"); next = now + 300;
        } else {
          const yaw = w.camera.yaw, forward = Math.sin(yaw) * dx + Math.cos(yaw) * dz;
          const right = -Math.cos(yaw) * dx + Math.sin(yaw) * dz;
          await key(Math.abs(forward) > Math.abs(right) ? forward > 0 ? "KeyW" : "KeyS" : right > 0 ? "KeyD" : "KeyA", 145);
          next = now + 220;
        }
      } else if (f.mode === "active" && g.fight.move === "broken" && f.turn < 0 && gap < 1.75 && s.move === "idle") {
        await key("KeyF"); next = now + 280;
      } else if (guard && remaining > .022 && remaining < .105 && s.move === "idle") {
        if (lastParry < 0) { await mouse("right", 190); lastParry = now; }
        else if (lastDodge < 0) { await key("Space"); lastDodge = now; }
        else if (g.fight.hp > 22 && s.charge < 1) { await mouse("right", 145); }
        next = now + 130;
      } else if (s.move === "idle" && gap > 1.45 && (!guard || remaining > .24)) {
        await key("KeyW", 120); next = now + 142;
      } else if (s.move === "idle" && gap <= 1.45 && (lastDodge >= 0 || dt > 10000) && now - lastSwing > 475) {
        const heavy = s.charge >= 1;
        if (heavy && guard && remaining >= 0 && remaining < .48) { await wait(18); continue; }
        await mouse("left", heavy ? 260 : 47); lastSwing = now; next = now + (heavy ? 720 : 260);
      }
    }
    await wait(18);
  }
  if (recorder) recorder.stop();
  return {
    ...(recorder ? {audio:await result} : {}), backend:view.backend, peak, round:w.fight.round, cleared:w.fight.cleared,
    hero:active().name, hp:active().fight.hp, mode:w.fight.mode, player:active().pos,
    guards:w.guards.map(g=>({pos:g.pos,move:g.fight.move,hp:g.fight.hp})), events
  };
})()
