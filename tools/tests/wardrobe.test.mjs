import assert from "node:assert/strict";
import test from "node:test";
import { Economy } from "../../src/world/economy.ts";
import { ACCESSORY, CLERK_MODELS, HEADWEAR, HERO_MODELS, HERO_OUTFITS, PEER_MODELS,
  heroOutfit, personLook } from "../../src/world/looks.ts";
import { ShopClerks } from "../../src/world/shop-clerks.ts";

test("shop staff use distinct bases and stable outfits from their building IDs", async () => {
  const economy = new Economy();
  const layout = { door: 0, service: [0, 0, 0], clerk: [0, 0, -1] };
  const doors = [{ kind: "shop", position: [0, 0, 1] }];
  economy.building("orchard-deli/0", { shop: "deli", doors }, 0, 0, 0, 0, 1, layout);
  economy.building("loom-hardware/0", { shop: "hardware", doors }, 8, 0, 0, 0, 1, layout);
  const spawn = async () => {
    const actors = [];
    const people = { async add(kind, role, id) {
      actors.push({ kind, id, appearance: personLook(kind, role, id) });
      return { x: 0, y: 0, z: 0, yaw: 0, gaze: null, play() {} };
    } };
    await ShopClerks.create(people, economy, { x: 0, y: 0, z: 0 });
    return actors;
  };
  const actors = await spawn();
  assert.deepEqual(actors, await spawn());
  assert.deepEqual(actors.map(a => a.kind), [CLERK_MODELS.grocery, CLERK_MODELS.arms]);
  assert.deepEqual(actors.map(a => a.appearance.gear), [
    HEADWEAR.headwrap + ACCESSORY.apron, HEADWEAR.cap + ACCESSORY.patch,
  ]);
  assert.ok(actors.every(a => !Object.values(HERO_MODELS).includes(a.kind)));
});

test("repeated civilian bases support stable variation and seated hero palettes match their selection", () => {
  assert.ok(PEER_MODELS.every(name => !Object.values(HERO_MODELS).includes(name)));
  const ids = Array.from({ length: 48 }, (_, i) => "walker/" + i);
  const looks = ids.map(id => personLook("man_2", "civilian", id));
  assert.deepEqual(looks, ids.map(id => personLook("man_2", "civilian", id)));
  assert.equal(new Set(looks.map(look => look.tint)).size, 6);
  assert.ok(looks.some(look => look.gear === 0));
  assert.ok(looks.some(look => look.gear >= ACCESSORY.satchel));
  assert.ok(ids.every(id => personLook("man_2", "rider", id).gear < ACCESSORY.satchel));
  for (const model of Object.values(HERO_MODELS)) {
    assert.equal(heroOutfit(null), "original");
    assert.equal(heroOutfit("__proto__"), "original");
    for (const [outfit, { tint }] of Object.entries(HERO_OUTFITS)) {
      assert.deepEqual(personLook(model, "hero", "driver", heroOutfit(outfit)), { tint, gear: 0 });
    }
  }
});
