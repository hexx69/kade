(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 260; i++) await wait(250);
  const { view, world, active } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#play").click();
  const chunks = [], stream = view.canvas.captureStream(24), audio = kade.captureAudio?.();
  if (audio) stream.addTrack(audio);
  const recorder = new MediaRecorder(stream, { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 1050000 });
  recorder.ondataavailable = e => chunks.push(e.data);
  const encoded = new Promise(resolve => recorder.onstop = () => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(new Blob(chunks, { type: "video/webm" }));
  });
  const held = new Set(), log = [];
  const keys = (...next) => {
    for (const k of held) if (!next.includes(k)) { shotKey(k, false); held.delete(k); }
    for (const k of next) if (!held.has(k)) { shotKey(k, true); held.add(k); }
  };
  const tap = async key => { keys(key); await wait(100); keys(); await wait(180); };
  const mouse = async (button, hold = 55) => {
    const mask = button === "left" ? 1 : 2;
    shotMouse({ type: "mousePressed", x: 640, y: 360, button, buttons: mask, clickCount: 1 });
    await wait(hold);
    shotMouse({ type: "mouseReleased", x: 640, y: 360, button, buttons: 0, clickCount: 1 });
  };
  const state = () => ({ ...active().pos, task: world.story.last, flags: world.story.flags, move: world.crab.move, fight: world.fight.mode });
  const drive = (x, z, extra) => {
    const p = active().pos, yaw = world.camera.yaw, dx = x - p.x, dz = z - p.z;
    const f = dx * Math.sin(yaw) + dz * Math.cos(yaw), r = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
    const threshold = Math.max(Math.abs(f), Math.abs(r)) * .48, next = [...extra];
    if (threshold > 0) {
      if (Math.abs(f) >= threshold) next.push(f > 0 ? "KeyW" : "KeyS");
      if (Math.abs(r) >= threshold) next.push(r > 0 ? "KeyD" : "KeyA");
    }
    keys(...next);
  };
  const travel = async (x, z, tolerance = .8, mode = "") => {
    const end = performance.now() + 47000;
    while (performance.now() < end) {
      const h = active(), extra = ["ShiftLeft"];
      if (mode === "shore" && h.water.mode === "swim") extra.push("Space");
      if (mode === "dive") extra.push("KeyC");
      if (Math.hypot(h.pos.x - x, h.pos.z - z) < tolerance) {
        keys();
        return;
      }
      drive(x, z, extra);
      await wait(38);
    }
    throw Error("Could not reach " + [x, z, mode] + " from " + JSON.stringify(state()));
  };
  const path = async (...waypoints) => { for (const point of waypoints) await travel(...point); };
  const read = async () => {
    await tap("KeyE");
    for (let i = 0; i < 5 && world.speech.person; i++) {
      await wait(800); await tap("KeyE");
    }
  };
  const talk = async id => {
    const p = world.life.people.find(o => o.spec.id === id).pos;
    for (let i = 0; i < 6 && Math.hypot(p.x - active().pos.x, p.z - active().pos.z) > 1.95; i++) await travel(p.x, p.z, 1.65);
    await read();
  };
  const stage = async (name, run) => { await run(); const entry = { name, ...state() }; log.push(entry); console.log(JSON.stringify(entry)); };
  const down = () => path([.1, 2], [.1, -9.8]);
  const up = () => path([.1, -9.8], [.1, 2.3]);
  const buy = () => path([4, -9], [6.75, -11.15, .68]);
  const checkpoint = new URLSearchParams(location.search).has("storyCheckpoint");
  if (checkpoint) {
    // Resume the first film's saved story state at the carpenter's table.
    world.story.flags = 511;
    kade.put(13.88, 4.018, 19.81, 1.45);
  }
  let error = "";
  recorder.start(800);
  try {
    if (!checkpoint) {
      await stage("Upper terrace", async () => { await path([2.4, 4.55], [6.5, 4.55]); await talk("old"); });
      await stage("Harbour market", async () => { await down(); await buy(); await talk("seller"); });
      await stage("Perrin", async () => { await path([3.8, -9.5]); await up(); await talk("child"); });
      await stage("Trade", async () => { await down(); await buy(); await talk("seller"); });
      await stage("Meadow", async () => {
        await path([3.8, -9.5]); await up();
        await path([1, 7.4], [-15.6, 7.4], [-25, 7.4], [-25.45, -5.5]); await tap("KeyE");
      });
      await stage("Outer quay", async () => {
        await path([-25, 7.4], [-15.6, 7.4], [1, 7.4]); await down();
        await path([-.25, -23.2], [-1.5, -26.5], [-4.2, -27.25]); await talk("fisher");
      });
      await stage("East beach", () => path([-.7, -25.7], [5, -25.7], [8.4, -27], [12, -34.7], [12, -44]));
      await stage("Dive", async () => {
        const p = world.story.ring;
        await travel(p.x, p.z, .78, "dive");
        keys("KeyC"); await wait(850); keys(); await tap("KeyE");
        if (!(world.story.flags & 128)) throw Error(" missed ring at " + JSON.stringify(state()));
      });
      await stage("Bram’s table", async () => {
        await path([12, -45, .9, "shore"], [12, -34, .9, "shore"], [8.4, -27], [5, -24], [2.1, -18], [.3, -9.8]);
        await up(); await path([2, 12], [9.5, 16.3], [13.84, 19.5, .35]); await wait(400); await tap("KeyE");
        if (!(world.story.flags & 256)) await tap("KeyE");
        if (!(world.story.flags & 256)) throw Error(" missed table at " + JSON.stringify(state()));
      });
    }
    await stage("Bell and guard", async () => {
      await tap("Tab"); await down(); await travel(-1.3, -9.1);
      await tap("KeyE"); await wait(850); await tap("KeyT");
      const end = performance.now() + 42000;
      let attacked = 0;
      while (world.fight.mode === "active" && performance.now() < end) {
        const g = world.guards[0], p = g.pos, h = active();
        const gap = Math.hypot(p.x - h.pos.x, p.z - h.pos.z), move = g.fight.move;
        const wind = move === "guardHeavy" ? .75 : move === "guardCut" ? .55 : 0;
        const left = wind - g.fight.time;
        if (h.fight.move === "idle") {
          if (move === "broken" && gap < 1.7 && world.fight.turn < 0) {
            keys(); await tap("KeyF");
          } else if (wind && left >= -.008 && left < .12) {
            keys(); await mouse("right", 170);
          } else if (gap > 1.43 && (!wind || left > .24)) {
            drive(p.x, p.z, []);
          } else if (!wind && gap <= 1.43 && performance.now() - attacked > 500) {
            keys(); attacked = performance.now(); await mouse("left", 52);
          } else keys();
        } else keys();
        await wait(14);
      }
      if (!(world.story.flags & 1024)) throw Error(" guard was not beaten at " + JSON.stringify(state()));
    });
    await stage("Roof crab", async () => {
      await travel(-1.3, -9.1); await tap("KeyE"); await wait(3000);
      const end = performance.now() + 130000;
      let guarded = -1;
      while (world.fight.mode === "active" && performance.now() < end) {
        const c = world.crab, p = c.pos, h = active(), gap = Math.hypot(p.x - h.pos.x, p.z - h.pos.z);
        if (h.fight.move !== "idle") keys();
        else if (c.move === "tipped" && gap < 1.94) { keys(); await tap("KeyF"); }
        else if (guarded !== c.choice && c.move === "sweep" && c.time > .71 && c.time < .8 && gap < 2.74) {
          keys(); guarded = c.choice; await mouse("right", 125);
        } else if (guarded !== c.choice && c.move === "tiles" && c.time > .55 && c.time < .69) {
          keys(); guarded = c.choice; await mouse("right", 400);
        } else if (guarded !== c.choice && c.move === "snap" && c.time > .48 && c.time < .55 && gap < 2.3) {
          keys(); guarded = c.choice; await tap("Space");
        } else if ((c.move === "stalk" || c.move === "tipped") && gap > (c.move === "tipped" ? 1.7 : 1.92)) drive(p.x, p.z, []);
        else keys();
        await wait(12);
      }
      if (!world.crab.won) throw Error(" crab was not beaten at " + JSON.stringify(state()));
    });
    await stage("Regulator", async () => {
      const p = world.crab.pos; await travel(p.x, p.z, 1.45); await tap("KeyE"); await wait(6500);
    });
    await tap("KeyB"); await wait(2200); await tap("KeyB");
  } catch (e) { error = e.message; log.push({ error, ...state() }); }
  keys(); recorder.stop();
  return { audio: await encoded, log, error, backend: view.backend };
})()
