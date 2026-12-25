(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 170; i++) await wait(200);
  const { world, view, sim, put } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#menu").hidden = true;
  const sheet = document.createElement("canvas");
  sheet.width = 1920; sheet.height = 1080;
  const g = sheet.getContext("2d");
  const views = [], person = id => world.life.people.find(p => p.spec.id === id).pos;
  async function shot(label, frame) {
    view.frame = frame;
    await view.draw(world, 1);
    const sample = { label, ...view.stats({}) };
    if (label === "Start" || label === "Market") {
      view.harbourLife.root.visible = false;
      await view.draw(world, 1);
      sample.baseline = view.stats({});
      const differences = [];
      for (let i = 0; i < 20; i++) {
        let on = 0, off = 0;
        for (let pass = 0; pass < 2; pass++) {
          const visible = (i + pass) % 2 === 0;
          view.harbourLife.root.visible = visible;
          const start = performance.now(), pending = view.draw(world, 1);
          const elapsed = performance.now() - start;
          if (visible) on = elapsed;
          else off = elapsed;
          await pending;
        }
        if (i >= 4) differences.push(on - off);
      }
      differences.sort((a, b) => a - b);
      sample.submitDeltaMs = (differences[7] + differences[8]) / 2;
      view.harbourLife.root.visible = true;
      await view.draw(world, 1);
    }
    views.push(sample);
    const i = views.length - 1, x = i % 4 * 480, y = Math.floor(i / 4) * 360;
    g.drawImage(view.canvas, 240, 0, 1440, 1080, x, y, 480, 360);
    g.fillStyle = "#211d18"; g.fillRect(x, y + 325, 480, 35);
    g.fillStyle = "#f3e9dd"; g.font = "25px Georgia"; g.fillText(label, x + 15, y + 352);
  }
  const aim = (eye, at, fov = 65) => ({ eye, at, fov });
  await sim(6);
  await shot("Start", null);
  await shot("Market", aim([2.4, 1.75, -10.7], [7.25, 1, -15.3]));
  const old = person("old");
  await shot("Bench · 2 m", aim([old.x - 2, 5.63, old.z + .07], [old.x, 5.05, old.z], 55));
  const child = person("child");
  await shot("Child · 2 m", aim([child.x - 1.9, 5.45, child.z + .6], [child.x, 4.65, child.z], 55));
  await shot("Fisher and moorings", aim([-2.25, 1.55, -26.0], [-5.65, .8, -29.5], 68));
  await shot("Carpenter", aim([11.35, 5.65, 19.7], [14.36, 4.88, 19.6], 55));
  await shot("Gulls over the moorings", aim([-1.3, 4.9, -27.5], [-3, 6.0, -35], 84));
  const gull = world.life.birds[0].pos;
  await shot("Gull · 2 m", aim([gull.x + 1.4, 1.65, gull.z + 1.4], [gull.x, gull.y + .13, gull.z], 50));
  const cat = world.life.animals.cat.pos;
  await shot("Cat on the wall", aim([cat.x + 1.4, 5.65, cat.z + 1.55], [cat.x, 5, cat.z], 51));
  await shot("Hens below the house", aim([-3.3, 1.4, -21.62], [-5.0, .26, -24], 60));
  put(-1.7, .01, -9.75, Math.PI);
  await sim(38, (c, i) => { if (i === 0) c.use = true; });
  await shot("The bell rings", aim([0, 1.8, -11], [7.9, 1, -14.7]));
  await shot("Washing at the house", aim([-7.6, 1.65, -20.2], [-7.05, 3.05, -23.12], 59));
  const [{ stepPeople }, { stepBirds }, { stepAnimals }] = await Promise.all([
    import("/src/kade/life/people.ts"), import("/src/kade/life/birds.ts"),
    import("/src/kade/life/animals.ts"),
  ]);
  const camera = { x: 2.4, y: 1.75, z: -10.7, distanceToSquared(p) {
    return (this.x - p.x) ** 2 + (this.y - p.y) ** 2 + (this.z - p.z) ** 2;
  } }, samples = [];
  for (let j = 0; j < 8; j++) {
    const start = performance.now();
    for (let i = 0; i < 600; i++) {
      stepPeople(world, false); stepBirds(world, false); stepAnimals(world, false);
      view.harbourLife.update((j * 600 + i) / 60 + 2, 1, camera, false);
    }
    if (j > 1) samples.push((performance.now() - start) / 600);
  }
  samples.sort((a, b) => a - b);
  view.canvas.style.display = "none";
  sheet.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh";
  document.body.append(sheet);
  return { backend: view.backend, views, lifeUpdateMs: samples };
})()
