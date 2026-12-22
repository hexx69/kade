import type { Settings } from "./settings.ts";

export const slots = ["auto", 1, 2, 3, 4, 5, 6] as const;
export type SaveSlot = typeof slots[number];
export interface SaveGame {
  place: { x: number; y: number; z: number };
  heading: number;
  car: { kind: string; colour: string; damage: number } | null;
  money: number;
  weapons: { id: string; ammunition: number }[];
  health: number;
  armour: number;
  clothes: string[];
  hour: number;
  wanted: number;
  statistics: Record<string, number>;
  settings: Partial<Settings>;
}
type Envelope = { version: 1; savedAt: number; game: SaveGame };
export type SaveEntry = {slot: SaveSlot; status: "empty" | "damaged" | "ready"; savedAt?: number};
const dbName = "kade-game-saves";
const storeName = "slots";
const maxBytes = 2_000_000;

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function finite(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value); }
function gameState(value: unknown): value is SaveGame {
  if (!object(value) || !object(value.place) || ![value.place.x,value.place.y,value.place.z,value.heading,
    value.money,value.health,value.armour,value.hour,value.wanted].every(finite)) return false;
  const car = value.car;
  return (car === null || (object(car) && typeof car.kind === "string" && typeof car.colour === "string" && finite(car.damage)))
    && Array.isArray(value.weapons) && value.weapons.every(w => object(w) && typeof w.id === "string" && finite(w.ammunition))
    && Array.isArray(value.clothes) && value.clothes.every(c => typeof c === "string")
    && object(value.statistics) && Object.values(value.statistics).every(finite) && object(value.settings)
    && Object.values(value.settings).every(v => finite(v) || typeof v === "string" || typeof v === "boolean");
}
function read(raw: string | null): Envelope | undefined {
  if (!raw || raw.length > maxBytes) return;
  try {
    const envelope: unknown = JSON.parse(raw);
    if (object(envelope) && envelope.version === 1 && finite(envelope.savedAt) && gameState(envelope.game)) {
      return {version:1, savedAt:envelope.savedAt, game:envelope.game};
    }
  } catch { /* Keep the original bytes for export and recovery. */ }
}
class SaveConflict extends Error {}
function checkSlot(raw: string | null, overwrite: boolean): void {
  if (raw !== null && !read(raw)) throw new SaveConflict("This damaged slot is protected. Export it and use a different slot.");
  if (raw !== null && !overwrite) throw new SaveConflict("This slot already contains a save.");
}

function writeIndexed(db: IDBDatabase, key: string, raw: string, overwrite: boolean): Promise<void> {
  return new Promise((resolve,reject) => {
    const tx=db.transaction(storeName,"readwrite");
    const store=tx.objectStore(storeName);
    const request=store.get(key);
    let conflict: unknown;
    request.onsuccess=()=>{
      try {
        checkSlot(typeof request.result==="string"?request.result:null,overwrite);
        store.put(raw,key);
      } catch(error) { conflict=error;tx.abort(); }
    };
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(conflict??tx.error);
  });
}
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(Error("IndexedDB unavailable")); return; }
    const request = indexedDB.open(dbName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(Error("Another window is upgrading saves"));
    request.onsuccess = () => { request.result.onversionchange = () => request.result.close(); resolve(request.result); };
  });
}
function transaction<T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve,reject) => {
    const tx = db.transaction(storeName, mode);
    const request = fn(tx.objectStore(storeName));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? request.error);
  });
}
export function createSave(player: string, status?: (text: string) => void) {
  const prefix = "kade.save.v1." + encodeURIComponent(player) + ".";
  const database = open().catch(() => undefined);
  let gather: (() => SaveGame | Promise<SaveGame>) | undefined;
  let apply: ((game: SaveGame) => void | Promise<void>) | undefined;
  let queue = Promise.resolve();
  const validateSlot = (slot: SaveSlot) => { if (!slots.includes(slot)) throw Error("Unknown save slot"); };
  const key = (slot: SaveSlot) => prefix + slot;

  async function get(slot: SaveSlot): Promise<string | null> {
    validateSlot(slot);
    const db = await database;
    const disk = db ? await transaction(db, "readonly", store => store.get(key(slot))).catch(() => undefined) : undefined;
    let fallback: string | null = null;
    try { fallback = localStorage.getItem(key(slot)); } catch { /* IndexedDB can still be available. */ }
    if (typeof disk !== "string") return fallback;
    return fallback && (read(fallback)?.savedAt ?? -1) > (read(disk)?.savedAt ?? -1) ? fallback : disk;
  }

  async function put(slot: SaveSlot, raw: string, overwrite: boolean): Promise<void> {
    validateSlot(slot);
    const prior = await get(slot);
    checkSlot(prior,overwrite);
    const db = await database;
    if (db) {
      try { await writeIndexed(db,key(slot),raw,overwrite); return; }
      catch(error) { if(error instanceof SaveConflict)throw error; /* Try fallback storage. */ }
    }
    checkSlot(localStorage.getItem(key(slot)),overwrite);
    localStorage.setItem(key(slot),raw);
  }

  function write(task: () => Promise<void>): Promise<void> {
    const next = queue.then(async () => {
      status?.("Saving…");
      try { await task(); status?.("Saved"); }
      catch (error) { status?.("Save failed"); throw error; }
    });
    queue = next.catch(() => {});
    return next;
  }

  return {
    collect(fn: () => SaveGame | Promise<SaveGame>) { gather = fn; },
    restore(fn: (game: SaveGame) => void | Promise<void>) { apply = fn; },
    async list(): Promise<SaveEntry[]> {
      await queue;
      return Promise.all(slots.map(async slot => {
        const raw = await get(slot);
        const envelope = read(raw);
        return {slot, status: envelope ? "ready" : raw !== null ? "damaged" : "empty", savedAt: envelope?.savedAt};
      }));
    },
    save(slot: SaveSlot, overwrite = slot === "auto") {
      return write(async () => {
        if (!gather) throw Error("The world has not connected saving.");
        const game = await gather();
        if (!gameState(game)) throw Error("The world returned an incomplete save.");
        const raw = JSON.stringify({version:1,savedAt:Date.now(),game});
        if (!read(raw)) throw Error("This save exceeds the allowed size.");
        await put(slot,raw,overwrite);
      });
    },
    async load(slot: SaveSlot) {
      await queue;
      const envelope = read(await get(slot));
      if (!envelope || !apply) throw Error(envelope ? "The world has not connected loading." : "This slot cannot be loaded.");
      await apply(envelope.game);
    },
    async export(slot: SaveSlot) {
      await queue;
      const raw = await get(slot);
      if (raw === null) throw Error("There is no save in this slot.");
      const url = URL.createObjectURL(new Blob([raw],{type:"application/json"}));
      const a = document.createElement("a");
      a.href = url; a.download = `kade-${slot}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    import(slot: SaveSlot, file: File, overwrite = false) {
      return write(async () => {
        if (file.size > maxBytes) throw Error("The file exceeds the allowed size.");
        const raw = await file.text();
        const entry = read(raw);
        if (!entry) throw Error("This file is damaged or comes from an unsupported version.");
        await put(slot,JSON.stringify({...entry,savedAt:Date.now()}),overwrite);
      });
    },
  };
}
export type SaveSystem = ReturnType<typeof createSave>;
