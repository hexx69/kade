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
  const poses = [
    ["Front · 3 m", 3, 0], ["Three-quarter · 3 m", 3, -.68], ["Side · 3 m", 3, -1.57],
    ["15 m", 15, -.18], ["Silhouette · no roof", 4, -.88, true],
  ];
  const c = w.crab;
  c.yaw = c.prevYaw = 0;
  c.move = "stalk";
  for (let i = 0; i < poses.length; i++) {
    const [label, range, yaw, crabSilhouette] = poses[i];
    const x = c.pos.x + Math.sin(yaw) * range, z = c.pos.z + Math.cos(yaw) * range;
    const drop = w.physics.ray(x, 7, z, 0, -1, 0, 8);
    view.frame = {eye:[x, Math.max(7 - drop, c.pos.y) + 1.76, z],
      at:[c.pos.x, c.pos.y + 1.02, c.pos.z], fov: range === 3 ? 67 : 58, crabSilhouette};
    await view.draw(w, 1);
    const left = i % 3 * 640, top = Math.floor(i / 3) * 540;
    const crop = range === 15 ? [0,0,1920,1080] : [290,0,1340,1080];
    ctx.drawImage(view.canvas, ...crop, left, top, 640, 515);
    ctx.fillStyle = "#252019"; ctx.fillRect(left, top + 501, 640, 39);
    ctx.fillStyle = "#f0e4d8"; ctx.font = "25px Georgia"; ctx.fillText(label, left + 14, top + 527);
  }
  const concept = new Image();
  concept.src = "/lab/concepts/monsters.jpg";
  await concept.decode();
  ctx.fillStyle = "#e7d4b4"; ctx.fillRect(1280, 540, 640, 540);
  ctx.drawImage(concept, 650, 284, 576, 611, 1350, 550, 482, 510);
  view.canvas.style.display = "none";
  sheet.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh";
  document.body.append(sheet);
  return {backend:view.backend, views:poses.map(p => p[0])};
})()
