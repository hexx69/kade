// Pass to scripts/remote.sh gpu with --eval. It records JS scheduling delay and decoded onset.
(async () => {
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (description, check) => {
    for (let i = 0; i < 240; i++) {
      if (check()) return;
      await pause(100);
    }
    throw Error(description);
  };
  await wait("Game title did not load", () => globalThis.kade && !document.querySelector("#play").hidden);
  const { world, active } = kade, fight = world.fight;
  const names = new WeakMap(), decoded = new Map(), starts = [], cues = [];
  let context;
  const nativeBody = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () {
    const bytes = await nativeBody.call(this);
    if (this.url.includes("/kade-audio/")) names.set(bytes, this.url.split("/").at(-1));
    return bytes;
  };
  const NativeAudioContext = AudioContext;
  window.AudioContext = class extends NativeAudioContext {
    constructor() { super(); context = this; }
    async decodeAudioData(bytes) {
      const buffer = await super.decodeAudioData(bytes);
      if (names.get(bytes)) decoded.set(buffer, names.get(bytes));
      return buffer;
    }
  };
  const nativeStart = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const clip = decoded.get(this.buffer);
    if (clip) starts.push({ clip, at: performance.now(), buffer: this.buffer, rate: this.playbackRate.value });
    return nativeStart.apply(this, args);
  };
  for (const entry of fight.cue) {
    let current = entry.sound;
    Object.defineProperty(entry, "sound", {
      get: () => current,
      set: sound => { current = sound; cues.push({ sound, at: performance.now() }); },
    });
  }
  document.querySelector("#play").click();
  await wait("Some effect recordings did not decode", () => decoded.size >= 114);
  await kade.sim(1, c => { c.switch = true; });
  kade.put(-.7, .035, -10.35, Math.PI);
  await kade.sim(46, (c, i) => { c.draw = i === 0; });
  await kade.sim(1, c => { c.use = true; });
  if (fight.mode !== "active" || active().name !== "halvar") throw Error("Could not start a real fight");
  const h = active(), g = world.guards[0];
  const placeOpponent = () => {
    g.pos.x = g.prev.x = h.pos.x;
    g.pos.y = g.prev.y = h.pos.y;
    g.pos.z = g.prev.z = h.pos.z - 1.13;
    g.yaw = g.prevYaw = 0;
    const center = { x: g.pos.x, y: g.pos.y + g.height / 2, z: g.pos.z };
    g.walker.body.setTranslation(center, true);
    g.walker.body.setNextKinematicTranslation(center);
    world.physics.world.step();
    fight.lock = 0;
    fight.gap = 20;
  };
  // Use a fixed blade trace so the timing test does not depend on the mesh pose at the selected range.
  // The real sweep, guard, damage and cue code still runs on the simulation step.
  fight.sampler = (_, blade) => {
    Object.assign(blade.base, { x: h.pos.x, y: h.pos.y + .95, z: h.pos.z - .25 });
    Object.assign(blade.tip, { x: g.pos.x, y: g.pos.y + .95, z: g.pos.z - .12 });
  };
  const impacts = [];
  for (const attack of ["light", "heavy", "light", "heavy", "light", "heavy"]) {
    await kade.sim(42);
    placeOpponent();
    Object.assign(g.fight, { hp: 50, balance: 40, move: "idle", time: 0, previous: 0 });
    g.walker.shape.setEnabled(true);
    h.fight.charge = 3; h.fight.move = "idle";
    const firstCue = cues.length;
    const firstStart = starts.length;
    await kade.sim(40, (c, i) => { c[attack] = i === 0; });
    const sound = attack === "heavy" ? "heavy" : "body";
    const event = cues.slice(firstCue).find(cue => cue.sound === sound);
    const played = starts.slice(firstStart).find(start => start.clip.startsWith(sound + "-"));
    if (!event || !played) throw Error(`Real ${attack} attack did not play ${sound}: ${JSON.stringify(cues.slice(firstCue))}`);
    const data = played.buffer.getChannelData(0);
    let max = 0;
    for (const value of data) max = Math.max(max, Math.abs(value));
    const onsetMs = 1000 * data.findIndex(value => Math.abs(value) >= max * .05) / played.buffer.sampleRate / played.rate;
    impacts.push({ clip: played.clip, schedulingMs: +(played.at - event.at).toFixed(3), onsetMs: +onsetMs.toFixed(3) });
  }
  const maxSignalMs = Math.max(...impacts.map(r => r.schedulingMs + r.onsetMs));
  if (maxSignalMs >= 30) throw Error(JSON.stringify({ maxSignalMs, impacts }));
  return { clips: decoded.size, impacts, maxSignalMs, baseLatencyMs: context.baseLatency * 1000 };
})()
