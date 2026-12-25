(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 220; i++) await wait(200);
  const { world, view, put, sim } = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#menu").hidden = true;
  const sheet = document.createElement("canvas");
  sheet.width = 1920; sheet.height = 1080;
  const ctx = sheet.getContext("2d"), rows = [];
  const frames = [
    ["Start"],
    ["Sandy bay", [11, .03, -29.6, 2.55], 42, c => { c.moveY = 1; }],
    ["Wading", [13, -.89, -35.25, Math.PI], 95, c => { c.moveY = 1; }],
    ["Swimming", [13, -2.79, -44, Math.PI], 65, c => { c.moveY = 1; }],
    ["Under water", [15, -3.8, -52, 2.9], 85, c => { c.moveY = .65; c.dive = true; }],
    ["Quay jump", [1.4, .01, -28.8, Math.PI], 59, (c, n) => { c.moveY = 1; c.jump = n === 0; }],
    ["Meadow", [-25, 4.46, 4, -2.75], 54, c => { c.moveY = 1; }],
    ["Haystack", [-28.15, 4.73, -3.8, Math.PI], 45, (c, n) => { c.moveY = 1; c.jump = n === 0; }],
  ];
  for (let i = 0; i < frames.length; i++) {
    const [label, spot, steps, hands] = frames[i];
    if (spot) {
      put(...spot); world.camera.pitch = i === 4 ? -.12 : -.225;
      await sim(steps, (c, n) => { c.dive = false; hands(c, n); });
    } else await view.draw(world, 1);
    const stats = view.stats({}), hero = kade.active();
    const left = i % 3 * 640, top = Math.floor(i / 3) * 360;
    ctx.drawImage(view.canvas, 0, 0, 1920, 1080, left, top, 640, 360);
    ctx.fillStyle = "#222018"; ctx.fillRect(left, top + 326, 640, 34);
    ctx.fillStyle = "#f0e4d8"; ctx.font = "21px Georgia";
    ctx.fillText(`${label}   ${stats.draws} draws   ${stats.triangles.toLocaleString()} tris`, left + 12, top + 350);
    rows.push({ label, ...stats, mode: hero.water.mode, pos: { ...hero.pos } });
  }
  const refs = await Promise.all(["goal-quay", "goal-below"].map(async key => {
    const image = new Image();
    image.src = `/board/img/${key}.jpg`;
    await image.decode();
    return image;
  }));
  refs.forEach((image, i) => ctx.drawImage(image, 1280 + i * 320, 720, 320, 360));
  view.canvas.style.display = "none";
  sheet.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:100";
  document.body.append(sheet);
  return { backend: view.backend, rows, resourceBytes: performance.getEntriesByType("resource").reduce((sum, r) => sum + r.encodedBodySize, 0) };
})()
