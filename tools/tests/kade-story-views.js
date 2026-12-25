(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 260; i++) await wait(250);
  const { view, world, active } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#play").click();
  const tap = async (key = "KeyE") => { shotKey(key, true); await wait(120); shotKey(key, false); await wait(120); };
  const go = (x, y, z, yaw) => { world.speech.person = null; world.speech.speaker = ""; kade.put(x, y, z, yaw); };
  const person = (id, dx, dz) => {
    const p = world.life.people.find(n => n.spec.id === id).pos;
    go(p.x + dx, p.y, p.z + dz, Math.atan2(-dx, -dz));
  };
  const story = () => ({ step: world.story.last, flags: world.story.flags, speaker: world.speech.speaker, fight: world.fight.mode, backend: view.backend });
  const views = [
    async () => { person("old", -1.1, .48); await tap(); },
    async () => { person("seller", -.92, .25); await tap(); },
    async () => { person("child", -.2, 1.3); await tap(); },
    async () => { person("seller", -.92, .25); await tap(); },
    async () => { go(-25.18, 4.47, -5.38, -1.91); await tap(); },
    async () => { person("fisher", .85, .7); await tap(); },
    async () => { go(12, -1.16, -36.7, Math.PI); await wait(400); },
    async () => {
      const p = world.story.ring;
      go(p.x + .5, p.y + .35, p.z + .85, -2.57);
      await wait(80);
      active().water.target = p.y + .14;
      await tap();
    },
    async () => { go(13.67, 4, 19.32, 1.45); await tap(); },
    async () => { go(-1, 0, -9.08, -1.5); await tap("Tab"); go(-1, 0, -9.08, -1.5); await tap(); },
    async () => { const g = world.guards[0]; g.fight.hp = 0; g.fight.move = "fall"; g.fight.time = 1.1; await wait(200); await tap(); await wait(1200); },
    async () => { world.crab.hp = 0; await wait(150); const p = world.crab.pos; go(p.x - 1, p.y, p.z + 1, 2.35); await wait(250); },
    async () => { await tap(); await wait(3600); },
    async () => { await tap("KeyB"); },
    async () => { await tap("KeyB"); await wait(1200); },
  ];
  globalThis.storyView = async i => { await views[i](); return story(); };
  return story();
})()
