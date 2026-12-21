import { EVENT } from "../shared/contract.ts";
import { streetAssets } from "../audio/street-data.ts";
import { takeBarkVoice } from "./barks.ts";

const QUEUE_SIZE = 32;
const CITY = streetAssets.indexOf("city"), RAIN = streetAssets.indexOf("rain"), ROOF = streetAssets.indexOf("rain-roof");
const STEP = streetAssets.indexOf("step-0"), CLOTH = streetAssets.indexOf("cloth");
const SHOT = streetAssets.indexOf("shot"), PASS = streetAssets.indexOf("pass");
const TITLE = streetAssets.indexOf("title"), CALM = streetAssets.indexOf("score-2026-calm");

export interface OpeningLine { id: string; text: string }

interface Channel {
  end: number;
  filter: BiquadFilterNode;
  level: GainNode;
  pan: StereoPannerNode;
}

export function cityAudio() {
  const queue = new Float32Array(QUEUE_SIZE * 4);
  const buffers: (AudioBuffer | undefined)[] = new Array(streetAssets.length);
  const levels: (GainNode | undefined)[] = new Array(streetAssets.length);
  const channels: Channel[] = [];
  let ctx: AudioContext | undefined, worker: Worker, master: GainNode;
  let voiceLevel: GainNode, voiceSource: AudioBufferSourceNode | undefined;
  let opening: HTMLElement | null, titleOverride = false;
  let narration: readonly OpeningLine[] = [];
  let speechCaption: ((text: string) => void) | undefined;
  let narrationIndex = 0, narrationAt = 0, narrationPlaying = false, narrationEnding = false;
  let head = 0, tail = 0, step = 0, rain = 0, playing = false, title = false;
  let nextPass = 0, rainDuck = 0, threatUntil = 0, threat = 0, score = 0, scoreStart = 0;
  let pendingVoice = "", voiceDeadline = 0;

  function start(): void {
    if (!ctx) {
      if (!window.AudioContext) return;
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = playing ? .68 : 0;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -9;
      limiter.ratio.value = 6;
      master.connect(limiter).connect(ctx.destination);
      voiceLevel = ctx.createGain();
      voiceLevel.gain.value = .38;
      voiceLevel.connect(master);

      const reflections = ctx.createGain();
      reflections.gain.value = .16;
      const wall = ctx.createBiquadFilter();
      wall.type = "lowpass";
      wall.frequency.value = 1650;
      reflections.connect(wall);
      for (const time of [.057, .091, .143]) {
        const echo = ctx.createDelay(.2);
        const gain = ctx.createGain();
        const pan = ctx.createStereoPanner();
        echo.delayTime.value = time;
        gain.gain.value = .057 / time;
        pan.pan.value = time === .091 ? -.62 : .51;
        wall.connect(echo).connect(gain).connect(pan).connect(master);
      }
      for (let n = 0; n < 10; n++) {
        const filter = ctx.createBiquadFilter(), level = ctx.createGain(), pan = ctx.createStereoPanner();
        filter.type = "lowpass";
        filter.connect(level).connect(pan).connect(master);
        pan.connect(reflections);
        channels.push({ end: 0, filter, level, pan });
      }
      opening = document.getElementById("opening");
      worker = new Worker(new URL("../audio/loader.ts", import.meta.url), { type: "module" });
      worker.onmessage = decode;
      const format = document.createElement("audio").canPlayType('audio/webm; codecs="opus"') ? "webm" : "aac";
      worker.postMessage(format);
      nextPass = ctx.currentTime + 9;
      window.setInterval(pump, 24);
    }
    if (ctx.state !== "running") void ctx.resume().catch(console.warn);
  }

  async function decode(event: MessageEvent<{ id?: number; key?: string; codec: string; data?: ArrayBuffer; unavailable?: boolean }>): Promise<void> {
    const context = ctx;
    if (!context) return;
    const { id, key, codec, data } = event.data;
    if (!data) {
      if (key === pendingVoice && narrationPlaying) finishSpeech(context.currentTime + 1.8);
      return;
    }
    try {
      const buffer = await context.decodeAudioData(data);
      if (id !== undefined) {
        buffers[id] = buffer;
        if (id === CITY || id === RAIN || id === ROOF || id >= TITLE) {
          const level = context.createGain();
          level.gain.value = 0;
          levels[id] = level;
          const source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(level).connect(master);
          if (id >= CALM && !scoreStart) scoreStart = context.currentTime + .04;
          const start = id >= CALM ? Math.max(scoreStart, context.currentTime) : context.currentTime;
          source.start(start, id >= CALM ? (start - scoreStart) % buffer.duration : 0);
          mix(context.currentTime);
        }
      } else if (key === pendingVoice && playing && context.currentTime < voiceDeadline) {
        if (voiceSource) voiceSource.stop();
        const source = context.createBufferSource();
        voiceSource = source;
        source.buffer = buffer;
        source.connect(voiceLevel);
        if (narrationPlaying) {
          const line = narration[narrationIndex - 1];
          if (line?.id === key) speechCaption?.(line.text);
          source.onended = () => {
            if (voiceSource === source) voiceSource = undefined;
            if (pendingVoice === key) finishSpeech(context.currentTime + .38);
          };
        }
        source.start();
      }
    } catch (cause) {
      if (codec === "webm") {
        if (id !== undefined) worker.postMessage(id);
        else if (key && key === pendingVoice) worker.postMessage("!" + key);
      } else {
        if (key === pendingVoice && narrationPlaying) finishSpeech(context.currentTime + 1.8);
        console.warn("Couldn't decode street audio", id ?? key, cause);
      }
    }
  }

  function target(id: number, gain: number, now: number, fade: number): void {
    levels[id]?.gain.setTargetAtTime(gain, now, fade);
  }

  function mix(now: number): void {
    const wet = now < rainDuck ? rain * .14 : rain;
    target(CITY, .23 - .1 * rain, now, .3);
    target(RAIN, wet * .28, now, .22);
    target(ROOF, wet * .075, now, .22);
    target(TITLE, title ? .49 : 0, now, .38);
    for (let cue = 0; cue < 4; cue++) target(CALM + cue, !title && cue === score ? .24 : 0, now, .46);
  }

  function play(id: number, strength: number, lateral: number, distance: number, rate: number, now: number): void {
    const buffer = buffers[id];
    if (!ctx || !buffer || !playing) return;
    for (const channel of channels) {
      if (channel.end > now) continue;
      // The shell provides lateral offset and range. Muffle distant sources and
      // those near the side of the listener, where the direct sound is weaker.
      const side = lateral / Math.max(3, distance);
      const obstruction = Math.min(1, distance / 36 + Math.abs(side) * .23);
      channel.filter.frequency.value = 15000 * (1 - obstruction) + 800 * obstruction;
      channel.pan.pan.value = Math.max(-1, Math.min(1, side));
      channel.level.gain.value = strength / (1 + distance * .14);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = rate;
      source.connect(channel.filter);
      source.start();
      channel.end = now + buffer.duration / rate + .025;
      return;
    }
  }

  function finishSpeech(next: number): void {
    pendingVoice = "";
    narrationPlaying = false;
    narrationAt = next;
    if (narrationEnding) {
      narration = [];
      speechCaption?.("");
    }
  }

  function openingVoice(now: number): boolean {
    if (narrationPlaying) {
      if (!voiceSource && now > voiceDeadline) finishSpeech(now + .6);
      return true;
    }
    if (narrationIndex >= narration.length || narrationEnding) {
      if (narration.length && now >= narrationAt) { narration = []; speechCaption?.(""); }
      return false;
    }
    if (now < narrationAt) return true;
    const line = narration[narrationIndex++];
    narrationPlaying = true;
    pendingVoice = line.id;
    voiceDeadline = now + 7;
    worker.postMessage(line.id);
    return true;
  }

  function pump(): void {
    if (!ctx || !playing || ctx.state !== "running") return;
    const now = ctx.currentTime;
    const showTitle = titleOverride || opening?.hidden === false;
    const nextScore = now < threatUntil ? threat : now < threatUntil + 8 && threat !== 0 ? 3 : 0;
    if (title !== showTitle || score !== nextScore || rainDuck && now >= rainDuck) {
      title = showTitle;
      score = nextScore;
      if (now >= rainDuck) rainDuck = 0;
      mix(now);
    }
    while (tail !== head) {
      const offset = tail * 4;
      const kind = queue[offset], strength = queue[offset + 1], lateral = queue[offset + 2], distance = queue[offset + 3];
      tail = (tail + 1) % QUEUE_SIZE;
      if (kind === EVENT.FOOTSTEP) {
        play(STEP + step % 4, .39 * strength, lateral, distance, .96 + .028 * (step % 5), now);
        step = (step + 1) % 20;
      } else if (kind === EVENT.SHOT) {
        play(SHOT, 1.35, lateral, distance, 1, now);
        threat = 2;
        threatUntil = now + 9;
      } else if (kind === EVENT.IMPACT || kind === EVENT.SHOVE || kind === EVENT.SCREAM) {
        if (kind !== EVENT.SCREAM) play(CLOTH, .52 * strength, lateral, distance, 1, now);
        if (now >= threatUntil || threat !== 2) {
          threat = 1;
          threatUntil = now + 5;
        }
      } else if (kind === EVENT.ERA_SWITCH) {
        rainDuck = now + .42;
        mix(now);
      }
    }
    if (now >= nextPass && !title) {
      const side = Math.random() < .5 ? -10 : 10;
      play(PASS, .34, side, 12, 1, now);
      nextPass = now + 19 + Math.random() * 16;
    }
    const key = takeBarkVoice();
    if (openingVoice(now)) return;
    if (key && !title) {
      pendingVoice = key;
      voiceDeadline = now + .5;
      worker.postMessage(key);
    }
  }

  return {
    start,
    beginOpening(lines: readonly OpeningLine[], onLine: (text: string) => void) {
      if (narration.length || narrationIndex) return;
      narration = lines;
      speechCaption = onLine;
      narrationAt = ctx?.currentTime ?? 0;
      titleOverride = true;
    },
    endOpening(cancelNarration = false) {
      titleOverride = false;
      narrationEnding = cancelNarration;
      if (cancelNarration && !narrationPlaying) { narration = []; speechCaption?.(""); }
    },
    setRain(value: number) {
      rain = Math.max(0, Math.min(1, value));
      if (ctx) mix(ctx.currentTime);
    },
    setBlend(_value: number) { /* The approval block plays the present-day score. */ },
    setPlaying(value: boolean) {
      playing = value;
      if (!value) {
        tail = head;
        takeBarkVoice();
        pendingVoice = "";
        voiceSource?.stop();
        voiceSource = undefined;
        if (narrationPlaying) { narrationPlaying = false; narrationIndex--; }
      }
      if (ctx) master.gain.setTargetAtTime(value ? .68 : 0, ctx.currentTime, .08);
    },
    event(kind: number, strength: number, lateral: number, distance: number) {
      if (!ctx || !playing || kind === EVENT.NONE || (distance > 34 && kind !== EVENT.ERA_SWITCH)) return;
      const next = (head + 1) % QUEUE_SIZE;
      if (next === tail) return;
      const offset = head * 4;
      queue[offset] = kind;
      queue[offset + 1] = Math.min(1.5, Math.max(.25, strength));
      queue[offset + 2] = lateral;
      queue[offset + 3] = distance;
      head = next;
    },
  };
}
