(async () => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  for (let i = 0; (typeof kade === "undefined" || document.querySelector("#play").hidden) && i < 160; i++) await wait(200);
  const {world:w, view} = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#menu").hidden = true;
  w.fight.cleared = 3;
  kade.put(-.7, .035, -10.35, Math.PI);
  await kade.sim(104, (commands, i) => { commands.use = i === 0; });
  const sheet = document.createElement("canvas");
  sheet.width = 1920; sheet.height = 1080;
  const ctx = sheet.getContext("2d");
  const labels = ["3 m", "15 m"];
  const c = w.crab;
  for (let i = 0; i < 2; i++) {
    const range = i ? 15 : 3;
    const yaw = i ? -.18 : -.64, x = c.pos.x + Math.sin(yaw) * range, z = c.pos.z + Math.cos(yaw) * range;
    const drop = w.physics.ray(x, 7, z, 0, -1, 0, 8);
    view.frame = {eye:[x, 7 - drop + 1.76, z], at:[c.pos.x, c.pos.y + 1.1, c.pos.z], fov:58};
    w.crab.time = w.crab.previous = 2.98;
    await view.draw(w, 1);
    ctx.drawImage(view.canvas, 0, i * 540, 960, 540);
    ctx.drawImage(view.canvas, 495, 255, 930, 600, 960, i * 540, 960, 540);
    ctx.fillStyle = "#252019"; ctx.fillRect(8, i * 540 + 486, 118, 39);
    ctx.fillStyle = "#f0e4d8"; ctx.font = "24px Georgia"; ctx.fillText(labels[i], 21, i * 540 + 513);
  }
  view.canvas.style.display = "none";
  sheet.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh";
  document.body.append(sheet);
  return {backend:view.backend, views:labels};
})()
