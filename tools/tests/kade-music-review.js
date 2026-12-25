// Run on the server with ?capture&free&music=2 and pass this file as the --eval expression.
(async () => {
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const wait = async (description, check) => {
    for (let i = 0; i < 240; i++) {
      if (check()) return;
      await sleep(100);
    }
    throw Error(description);
  };
  await wait("Title did not load", () => globalThis.kade && !document.querySelector("#play").hidden);
  const { world, active } = kade;
  const names = new WeakMap(), decoded = new Map(), music = [];
  let context;
  const NativeContext = AudioContext, body = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () {
    const bytes = await body.call(this);
    if (this.url.includes("/kade-audio/music-")) names.set(bytes, this.url.split("/").at(-1));
    return bytes;
  };
  window.AudioContext = class extends NativeContext {
    constructor() { super(); context = this; }
    async decodeAudioData(bytes) {
      const clip = await super.decodeAudioData(bytes);
      if (names.has(bytes)) decoded.set(clip, names.get(bytes));
      return clip;
    }
  };
  const nativeStart = AudioBufferSourceNode.prototype.start, nativeStop = AudioBufferSourceNode.prototype.stop;
  AudioBufferSourceNode.prototype.start = function (at, ...args) {
    const name = decoded.get(this.buffer);
    if (name) music.push({ source: this, name, at, loop: this.loop, stops: [] });
    return nativeStart.call(this, at, ...args);
  };
  AudioBufferSourceNode.prototype.stop = function (at, ...args) {
    const track = music.find(track => track.source === this);
    if (track) track.stops.push(at ?? context.currentTime);
    return nativeStop.call(this, at, ...args);
  };

  const play = document.querySelector("#play");
  play.click();
  await wait("Music did not decode", () => decoded.size === 4 && context?.state === "running");
  const variant = new URLSearchParams(location.search).get("music") ?? "1";
  if ([...decoded.values()].some(name => !name.endsWith(`-${variant}.m4a`) && name !== "music-ending.m4a")) throw Error("Unexpected candidate");
  await kade.sim(20);
  if (music.length) throw Error("Exploration is meant to begin in silence");
  const first = async (mode, expected) => {
    const position = music.length, at = context.currentTime;
    mode();
    await kade.sim(1);
    const track = music[position];
    if (track?.name !== expected || track.at - at > 2.53) throw Error(`Missing or delayed entry: ${expected}`);
    return track;
  };
  const fightName = `music-fight-${variant}.m4a`;
  let battle = await first(() => { world.fight.mode = "active"; }, fightName);
  if (!battle.loop) throw Error("Fight track should loop");
  const before = active();
  await kade.sim(1, c => { c.switch = true; });
  if (before === active() || !battle.stops.length || music.at(-1) === battle) throw Error("Switch left the old track running");
  battle = music.at(-1);
  before.fight.hp = 80;
  active().fight.hp = 0;
  await kade.sim(1);
  if (!battle.stops.length) throw Error("Death left the fight track running");
  active().fight.hp = 120;
  world.fight.mode = "quiet";
  const boss = await first(() => { world.crab.move = "stalk"; }, `music-boss-${variant}.m4a`);
  const left = context.currentTime;
  world.crab.move = "dead";
  await kade.sim(1);
  const release = boss.stops.at(-1) - left;
  if (!boss.loop || !Number.isFinite(release) || release > 4) throw Error("Crab music release exceeded four seconds");

  battle = await first(() => { world.fight.mode = "active"; }, fightName);
  Object.defineProperty(document, "hidden", { configurable: true, value: true });
  document.dispatchEvent(new Event("visibilitychange"));
  await wait("Pause did not stop and suspend the score", () => battle.stops.length && context.state === "suspended");
  delete document.hidden;
  play.click();
  await wait("Resume did not restart audio", () => kade.playing && context.state === "running");
  await first(() => { world.fight.mode = "active"; }, fightName);
  const ending = await first(() => { world.fight.mode = "quiet"; world.story.card = 4.95; }, "music-ending.m4a");
  const count = music.length;
  await sleep(5200);
  await kade.sim(1);
  if (ending.loop || music.length !== count || context.currentTime - ending.at < ending.source.buffer.duration)
    throw Error("Ending looped, retriggered or failed to finish");

  return {
    candidate: variant, loaded: [...decoded.values()], bossReleaseSeconds: +release.toFixed(3),
    tracks: music.map(track => ({ file: track.name, loop: track.loop, stops: track.stops.length })),
    exploreStartsSilent: true, switch: true, death: true, pauseResume: true,
  };
})()
