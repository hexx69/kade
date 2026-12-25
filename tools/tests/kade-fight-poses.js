(async () => {
  const until = async () => {
    for (let i = 0; i < 160 && !globalThis.kade; i++) await new Promise(r => setTimeout(r, 200));
    if (!globalThis.kade) throw Error("Scene did not load");
  };
  await until();
  const {world:w, view} = kade;
  if (view.backend !== "WebGPU") throw Error(view.backend);
  document.querySelector("#menu").hidden = true;
  const h = w.heroes[1];
  await kade.sim(1, c => { c.switch = true; });
  kade.put(-.7, .025, -10.35, Math.PI);
  await kade.sim(44, (c, i) => { c.draw = i === 0; });
  await kade.sim(1, c => { c.use = true; });
  kade.put(.8, .025, -13.1, Math.PI);
  await kade.sim(14);
  const g = w.guards[0];
  const sheet = document.createElement("canvas");
  sheet.width = 1920; sheet.height = 1080;
  const ctx = sheet.getContext("2d");
  ctx.fillStyle = "#29221e"; ctx.fillRect(0, 0, sheet.width, sheet.height);
  const source = view.canvas;
  const poses = [
    ["Light", "light1", [.114,.182,.404]],
    ["Heavy", "heavy", [.361,.473,.875]],
    ["Parry", "guard", [.041,.09,.223]],
    ["Dodge", "dodge", [.07,.205,.475]],
    ["Takedown", "takedown", [.36,.57,1.14]],
  ];
  function at(x, y, z) { return {x,y,z}; }
  for (let row = 0; row < poses.length; row++) {
    const [label, move, timeline] = poses[row];
    for (let col = 0; col < timeline.length; col++) {
      const time = timeline[col];
      Object.assign(h.fight, { move, time, previous:time, dodgeClip:"dodgeBack", drawn:true, stopped:false });
      Object.assign(g.pos, at(h.pos.x-.23,.02,h.pos.z-(label === "Takedown" && col > 0 ? .87 : 1.46)));
      Object.assign(h.fight.contact, at(g.pos.x, g.pos.y + 1.04, g.pos.z + .18));
      Object.assign(g.prev,g.pos); g.yaw = g.prevYaw = .07;
      Object.assign(g.fight, {move: label === "Takedown" ? col === 2 ? "fall" : "broken" : col === 2 ? "stagger" : "guardCut",
        time:col === 2 ? .55 : .47, previous:col === 2 ? .55 : .47});
      view.pose(1, .125);
      await view.draw(w,1);
      const x = row*384, y = col*360;
      ctx.drawImage(source,478,118,970,850,x+3,y+3,378,329);
      ctx.fillStyle = "#e5cfab"; ctx.font = "16px Georgia";
      ctx.fillText(label + " · " + ["wind-up", "contact", "end"][col], x+12,y+352);
    }
  }
  document.body.replaceChildren(sheet);
  sheet.style.cssText = "position:fixed;inset:0;width:100%;height:100%";
  return {backend:view.backend, shots:15};
})()
