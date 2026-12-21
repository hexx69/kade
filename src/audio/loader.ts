import { streetAssets } from "./street-data.ts";

type Codec = "webm" | "aac";
type VoiceIndex = Record<string, Record<Codec, [number, number]>>;
const base = new URL(import.meta.env.BASE_URL + "audio/", self.location.origin);
const banks: Partial<Record<Codec, Promise<ArrayBuffer>>> = {};
let index: Promise<VoiceIndex> | undefined;
let preferred: Codec = "webm";

async function request(name: string): Promise<Response> {
  const response = await fetch(new URL(name, base));
  if (!response.ok || response.headers.get("content-type")?.includes("text/html")) throw new Error(`Street audio file unavailable: ${name}`);
  return response;
}

async function asset(id: number, codec: Codec) {
  try {
    const name = streetAssets[id];
    const data = await (await request(`${name}.${codec === "aac" ? "m4a" : "webm"}`)).arrayBuffer();
    self.postMessage({ id, codec, data }, [data]);
  } catch (cause) {
    console.warn("Street audio unavailable", streetAssets[id], cause);
  }
}

function bank(codec: Codec): Promise<ArrayBuffer> {
  return banks[codec] ??= request(`voice-${codec}.bin`).then((response) => response.arrayBuffer());
}

async function voice(key: string, codec: Codec) {
  try {
    const [directory, bytes] = await Promise.all([index, bank(codec)]);
    const entry = directory?.[key]?.[codec];
    if (!entry) { self.postMessage({ key, codec, unavailable: true }); return; }
    const [start, length] = entry;
    const data = bytes.slice(start, start + length);
    self.postMessage({ key, codec, data }, [data]);
  } catch (cause) {
    self.postMessage({ key, codec, unavailable: true });
    console.warn("Street voice unavailable", cause);
  }
}

async function load(codec: Codec) {
  preferred = codec;
  index = request("voice-index.json").then((response) => response.json() as Promise<VoiceIndex>);
  void Promise.all([index, bank(codec)]).catch((cause) => console.warn("Street voice bank unavailable", cause));
  await Promise.all([loadSequence(0, 3, codec), loadSequence(3, 10, codec), loadSequence(10, streetAssets.length, codec)]);
}

async function loadSequence(first: number, end: number, codec: Codec) {
  for (let id = first; id < end; id++) await asset(id, codec);
}

self.onmessage = (event: MessageEvent<Codec | string | number>) => {
  const value = event.data;
  if (value === "webm" || value === "aac") void load(value);
  else if (typeof value === "number") void asset(value, "aac");
  else if (index && value.startsWith("!")) void voice(value.slice(1), "aac");
  else if (index) void voice(value, preferred);
};
