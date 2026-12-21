import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BARK } from "../src/shared/contract.ts";

const load = (name) => JSON.parse(readFileSync(new URL(name + ".json", import.meta.url), "utf8"));
const id = (value) => typeof value === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
const str = (value) => typeof value === "string" && value.length > 0 && value.trim() === value;
const uniqueStrings = (list) => Array.isArray(list) && list.every(str) && new Set(list).size === list.length;
const validEra = (value) => value === 2026 || value === 2226;
const eras = (values) => Array.isArray(values) && values.length > 0 &&
  values.every(validEra) && new Set(values).size === values.length;
const moods = ["weary", "wary", "hothead", "wisecrack"];

function index(rows, type) {
  assert.ok(Array.isArray(rows) && rows.length, `${type}: expected rows`);
  const result = new Map();
  for (const row of rows) {
    assert.ok(id(row.id) && !result.has(row.id), `${type}: invalid or duplicate id ${row.id}`);
    result.set(row.id, row);
  }
  return result;
}

const cast = load("cast");
assert.equal(Object.keys(cast.voices).length, 9);
for (const [key, [preset, speed, direction]] of Object.entries(cast.voices)) {
  assert.ok(id(key) && /^[amf_][mf]?_[a-z]+$/.test(preset) && speed >= .75 && speed <= 1.25 && str(direction), key);
}
assert.deepEqual(Object.keys(cast.street).sort(), moods.toSorted());
const streetVoices = new Set();
for (const [mood, voices] of Object.entries(cast.street)) {
  assert.ok(uniqueStrings(voices) && voices.length === 2, mood);
  for (const voice of voices) {
    assert.ok(Object.hasOwn(cast.voices, voice) && !streetVoices.has(voice), voice);
    streetVoices.add(voice);
  }
}
assert.ok(!streetVoices.has("kade"));

const characters = index(load("characters"), "character");
for (const row of characters.values()) {
  assert.ok(str(row.name) && eras(row.eras) && str(row.fate), row.id);
  assert.ok(row.voice === null || Object.hasOwn(cast.voices, row.voice), row.id);
}
const places = index(load("places"), "place");
for (const row of places.values()) {
  assert.ok(str(row.name) && eras(row.eras) && uniqueStrings(row.tags) && row.tags.length, row.id);
}
const missions = index(load("missions"), "mission");
assert.equal(missions.size, 30);
const earlier = new Set();
let previousEra = 2226;
for (const row of missions.values()) {
  assert.ok(str(row.title) && str(row.outline) && validEra(row.era) && row.era !== previousEra, row.id);
  assert.ok(uniqueStrings(row.requires) && row.requires.every((mission) => earlier.has(mission)), row.id);
  earlier.add(row.id);
  previousEra = row.era;
}
const lines = index(load("lines"), "dialogue");
let opening = 0;
for (const row of lines.values()) {
  const speaker = characters.get(row.speaker);
  const scene = missions.get(row.scene);
  assert.ok(speaker && str(row.text) && str(row.direction), row.id);
  assert.ok(row.id.startsWith(row.scene + "-"), row.id);
  if (row.scene === "opening") {
    assert.ok(speaker.voice !== null, row.id);
    opening++;
  } else assert.ok(scene && speaker.eras.includes(scene.era), row.id);
}
const barks = load("barks");
const events = Object.keys(BARK).filter((name) => name !== "COUNT");
assert.deepEqual(Object.keys(barks).sort(), events.toSorted());
const barkKeys = [];
for (const event of events) {
  const set = barks[event];
  assert.deepEqual(Object.keys(set).sort(), moods.toSorted());
  const distinct = new Set();
  for (const mood of moods) {
    assert.ok(uniqueStrings(set[mood]) && set[mood].length === 12, `${event} ${mood}`);
    for (const [variant, line] of set[mood].entries()) {
      assert.ok(!distinct.has(line), `${event} duplicate: ${line}`);
      distinct.add(line);
      barkKeys.push(`${event}.${mood}.${variant}`);
    }
  }
}
const score = load("score");
const pitch = (note) => Number.isInteger(note) && note >= 0 && note <= 127;
assert.ok(score.theme.length === 5 && score.theme.every(pitch), "score theme");
assert.ok(Number.isInteger(score.bars) && score.bars > 0, "score bars");
assert.ok(Number.isInteger(score.beatsPerBar) && score.beatsPerBar > 0, "score metre");
assert.deepEqual(Object.keys(score.beatsPerMinute).sort(), ["2026", "2226"]);
for (const tempo of Object.values(score.beatsPerMinute)) assert.ok(tempo >= 40 && tempo <= 180, "score tempo");
assert.deepEqual(Object.keys(score.cues).sort(), ["aftermath", "calm", "chase", "title", "watched"]);
for (const [cue, notes] of Object.entries(score.cues)) {
  assert.ok(notes.length > 0, cue);
  for (const [instrument, beat, note, length, velocity] of notes) {
    assert.ok(["bass", "keys", "brush"].includes(instrument) && beat >= 0 &&
      beat < score.bars * score.beatsPerBar && pitch(note) && length > 0 && velocity > 0 && velocity <= 1, cue);
  }
}
if (process.argv.includes("--audio")) {
  const dir = new URL("../public/audio/", import.meta.url);
  const catalog = JSON.parse(readFileSync(new URL("voice-index.json", dir), "utf8"));
  const voiceKeys = [...barkKeys, ...[...lines.values()].filter((row) => row.scene === "opening").map((row) => row.id)];
  assert.deepEqual(Object.keys(catalog).sort(), voiceKeys.toSorted());
  for (const codec of ["webm", "aac"]) {
    const bytes = readFileSync(new URL(`voice-${codec}.bin`, dir));
    let expected = 0;
    for (const key of Object.keys(catalog)) {
      const [start, size] = catalog[key][codec];
      assert.ok(start === expected && Number.isInteger(size) && size > 16 && start + size <= bytes.length, key);
      assert.equal(codec === "webm" ? bytes.readUInt32BE(start) : bytes.readUInt16BE(start) & 0xfff0,
        codec === "webm" ? 0x1a45dfa3 : 0xfff0, `${key} ${codec}`);
      expected += size;
    }
    assert.equal(expected, bytes.length);
  }
}
console.log(`Validated ${characters.size} characters, ${places.size} places, ${missions.size} missions, ${lines.size} script lines (${opening} opening), and ${barkKeys.length} street barks.`);
