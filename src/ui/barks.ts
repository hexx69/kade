import { streetKeys, streetLines } from "../audio/street-data.ts";

let pendingVoice = "";

export function bark(kind: number, variation: number): string {
  const lines = streetLines[kind];
  if (!lines) return "";
  const choice = (variation >>> 0) % lines.length;
  pendingVoice = streetKeys[kind][choice];
  return lines[choice];
}

export function takeBarkVoice(): string {
  const key = pendingVoice;
  pendingVoice = "";
  return key;
}
