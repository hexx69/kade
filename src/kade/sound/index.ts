import type { Moves } from "../figure/moves.ts";
import { footContacts, nearbyContacts, footstepURLs, footstepVariants, footstepSurface } from "./steps.ts";
import type { World } from "../world.ts";
import { SEA } from "../swim.ts";
import { actionClips, actionLevels, duck } from "./action.ts";
import { musicChoice, musicPlayer, musicURLs } from "./music.ts";
import { placeSound, placeURLs } from "./places.ts";
import { clipLoader } from "./clips.ts";
import { chooseVariant, voicePool } from "./voices.ts";

const buses = ["places", "steps", "action", "music"] as const;
type Bus = typeof buses[number];

function volumeSetting(input: HTMLInputElement, key: string, change: (level: number) => void) {
  try { input.value = localStorage.getItem(key) ?? input.defaultValue; } catch { /* Storage may be disabled. */ }
  input.addEventListener("input", () => {
    change(input.valueAsNumber);
    try { localStorage.setItem(key, input.value); } catch { /* The live setting still works. */ }
  });
}

export function createSound(w: World, moves: Moves, setting: HTMLInputElement, music: HTMLInputElement, candidate: string | null) {
  let ctx: AudioContext | undefined, output: GainNode, master: DynamicsCompressorNode;
  let aboveDuck: GainNode, underDuck: GainNode;
  const choice = musicChoice(candidate);
  let score: ReturnType<typeof musicPlayer>;
  let places: ReturnType<typeof placeSound>;
  let record: MediaStreamAudioDestinationNode | undefined, noise: AudioBuffer, read = 0;
  const routes = {} as Record<Bus, GainNode>;
  const pool = voicePool();
  const decoded = new Map<string, AudioBuffer>();
  const previous = new Map<string, number>();
  let playing = false;
  volumeSetting(setting, "afterkade.fight.volume", level => {
    if (ctx) output.gain.setTargetAtTime(level, ctx.currentTime, .035);
  });
  volumeSetting(music, "afterkade.music.volume", level => {
    if (ctx) routes.music.gain.setTargetAtTime(level, ctx.currentTime, .035);
  });

  function position(c: AudioContext, bus: Bus, level: number, pan: number) {
    const gain = c.createGain(), panner = c.createStereoPanner();
    gain.gain.value = level; panner.pan.value = pan;
    gain.connect(panner).connect(routes[bus]);
    return { gain, disconnect() { gain.disconnect(); panner.disconnect(); } };
  }
  function sample(c: AudioContext, group: string, variants: readonly string[], bus: Bus, level: number, pan: number, rate = 1) {
    const chosen = chooseVariant(variants.length, previous.get(group));
    const buffer = decoded.get(variants[chosen]);
    if (!buffer) return;
    previous.set(group, chosen);
    const source = c.createBufferSource(), route = position(c, bus, level, pan);
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(route.gain);
    pool.play(source, level * .2, route.disconnect, c.currentTime);
  }

  const feet = footContacts(w, moves, (hero, foot, impact) => {
    const c = ctx!;
    const listener = w.heroes[w.active].pos, side = foot ? -.105 : .105;
    const x = hero.pos.x + Math.cos(hero.yaw) * side, z = hero.pos.z - Math.sin(hero.yaw) * side;
    const dx = x - listener.x, dz = z - listener.z;
    const distance = Math.hypot(dx, (hero.pos.y - listener.y) * 1.7, dz);
    if (distance > 24) return;
    const pan = Math.max(-.8, Math.min(.8, (-dx * Math.cos(w.camera.yaw) + dz * Math.sin(w.camera.yaw)) / 4));
    const material = hero.water.mode === "wade" ? "water" : w.physics.groundMaterial(x, hero.pos.y, z);
    const surface = footstepSurface(material);
    const heavy = hero.name === "halvar";
    const level = (heavy ? .46 : .33) * (1 + Math.min(impact * .09 + hero.anim.speed * .09, .75)) / (1 + distance * distance * .07);
    const variation = (Math.random() - .5) * .08;
    sample(c, surface, footstepVariants[surface], "steps", level, pan, (heavy ? .87 : 1.03) + variation);
    if (heavy) {
      sample(c, "mail", footstepVariants.mail, "steps", level * .19, pan, .96 + variation);
      sample(c, "leather", footstepVariants.leather, "steps", level * .12, pan, .96 + variation);
    } else {
      sample(c, "cloth", footstepVariants.cloth, "steps", level * .2, pan, 1 + variation);
      sample(c, "tool", footstepVariants.tool, "steps", level * .09, pan, .96 + variation);
    }
  });
  const nearby = nearbyContacts(w, (pos, surface, level) => {
    const h = w.heroes[w.active], dx = pos.x - h.pos.x, dz = pos.z - h.pos.z;
    const distance = Math.hypot(dx, (pos.y - h.pos.y) * 1.7, dz);
    if (distance > 20) return;
    const pan = Math.max(-.8, Math.min(.8, (-dx * Math.cos(w.camera.yaw) + dz * Math.sin(w.camera.yaw)) / 4));
    sample(ctx!, surface, footstepVariants[surface], "steps", level / (1 + distance * distance * .09), pan, .94 + Math.random() * .15);
  });
  let lastWater = "", splashAt = 0, heartAt = 0;
  function voice(at: number, bus: Bus, level: number, pan: number, from: number, to: number, length: number, volume: number, type: OscillatorType) {
    const c = ctx!, oscillator = c.createOscillator(), envelope = c.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length * .76);
    envelope.gain.setValueAtTime(.001, at);
    envelope.gain.linearRampToValueAtTime(volume, at + .018);
    envelope.gain.exponentialRampToValueAtTime(.001, at + length);
    const route = position(c, bus, level, pan);
    oscillator.connect(envelope).connect(route.gain);
    pool.play(oscillator, volume * level, () => { envelope.disconnect(); route.disconnect(); }, at, length);
  }
  return {
    resume() {
      if (playing || document.hidden) return;
      if (!ctx) {
        if (!globalThis.AudioContext) return;
        try { ctx = new AudioContext(); } catch { return; }
        output = ctx.createGain(); output.gain.value = setting.valueAsNumber;
        master = ctx.createDynamicsCompressor();
        output.connect(master).connect(ctx.destination);
        const above = ctx.createBiquadFilter(), under = ctx.createGain();
        above.type = "lowpass"; above.frequency.value = 22_000;
        aboveDuck = ctx.createGain(); underDuck = ctx.createGain();
        aboveDuck.connect(above).connect(output);
        under.connect(underDuck).connect(output);
        for (const bus of buses) {
          routes[bus] = ctx.createGain();
          routes[bus].connect(bus === "places" || bus === "music" ? aboveDuck : above);
        }
        routes.music.gain.value = music.valueAsNumber;
        const c = ctx;
        const load = clipLoader(bytes => c.decodeAudioData(bytes));
        for (const url of [...Object.values(actionClips).flat(), ...placeURLs, ...footstepURLs, ...musicURLs(choice)])
          void load(url).then(buffer => { if (buffer) decoded.set(url, buffer); });
        score = musicPlayer(w, ctx, routes.music, choice, decoded, pool);
        places = placeSound(w, ctx, routes.places, under, above, decoded, pool);
        noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * .5), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        let seed = 2391;
        for (let i = 0; i < samples.length; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; samples[i] = seed / 2147483648 - 1; }
      }
      read = w.fight.serial; lastWater = w.heroes[w.active].water.mode;
      heartAt = splashAt = 0;
      for (const node of [aboveDuck, underDuck]) {
        node.gain.cancelScheduledValues(ctx.currentTime);
        node.gain.setValueAtTime(1, ctx.currentTime);
      }
      places.reset();
      score.reset();
      feet.reset();
      nearby.reset();
      playing = true;
      void ctx.resume().catch(() => {});
    },
    pause(notebook = false) {
      playing = false;
      pool.stop();
      if (notebook && ctx?.state === "running") {
        sample(ctx, "notebook", actionClips.notebook, "action", actionLevels.notebook, 0);
        return;
      }
      void ctx?.suspend().catch(() => {});
    },
    capture() {
      if (!ctx) return undefined;
      if (!record) { record = ctx.createMediaStreamDestination(); master.connect(record); }
      return record.stream.getAudioTracks()[0];
    },
    tick() {
      if (!playing || ctx?.state !== "running") return;
      cues(ctx);
      score.update();
      feet.tick();
      nearby.tick();
    },
    update() {
      const c = ctx;
      if (!playing || !c || c.state !== "running") return;
      const h = w.heroes[w.active];
      const at = c.currentTime, water = h.water.mode;
      const submerged = water === "swim" && h.pos.y + h.height < SEA - .09;
      places.update(submerged);
      if (submerged && h.water.breath < 10 && at >= heartAt) {
        voice(at, "action", 1, 0, 71, 38, .18, .26, "sine");
        voice(at + .19, "action", 1, 0, 64, 32, .14, .17, "sine");
        heartAt = at + .54 + h.water.breath * .045;
      }
      if (water && !submerged && (water !== lastWater || (water === "swim" && h.anim.speed > .4 && at >= splashAt))) {
        const source = c.createBufferSource(), filter = c.createBiquadFilter(), envelope = c.createGain();
        const entry = water !== lastWater, tail = entry ? .34 : .19;
        source.buffer = noise; filter.type = "bandpass"; filter.Q.value = .52;
        filter.frequency.setValueAtTime(entry ? 1350 : 880, at);
        filter.frequency.exponentialRampToValueAtTime(285, at + tail);
        envelope.gain.setValueAtTime(entry ? .26 : .10, at);
        envelope.gain.exponentialRampToValueAtTime(.001, at + tail);
        source.connect(filter).connect(envelope).connect(routes.steps);
        pool.play(source, entry ? .26 : .10, () => { filter.disconnect(); envelope.disconnect(); }, at, tail);
        splashAt = at + (water === "swim" ? .53 : .35);
      }
      lastWater = water;
    },
  };

  function cues(c: AudioContext) {
    const f = w.fight, h = w.heroes[w.active], at = c.currentTime;
    for (read = Math.max(read, f.serial - f.cue.length); read < f.serial; read++) {
      const e = f.cue[read % f.cue.length];
      const x = e.x - h.pos.x, z = e.z - h.pos.z;
      const pan = Math.max(-.8, Math.min(.8, (-x * Math.cos(w.camera.yaw) + z * Math.sin(w.camera.yaw)) / 4));
      const level = 1 / (1 + Math.hypot(x, z) * .12);
      if (e.sound === "parry" || e.sound === "heavy") {
        duck(aboveDuck.gain, at); duck(underDuck.gain, at);
      }
      const crab = e.sound === "crabStep" || e.sound === "crabClaw" || e.sound === "crabTile";
      sample(c, e.sound, actionClips[e.sound], "action", level * actionLevels[e.sound], pan, crab ? .78 : 1);
      if (e.sound === "crabStep" || e.sound === "crabClaw")
        sample(c, "crab-weight", actionClips.heavy, "action", level * .43, pan, .67);
    }
  }
}
