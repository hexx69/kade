// Runs in the Story page via shot.mjs --keys --eval. Match both builds and
// leave screenshot readbacks out of the timed window.
(async () => {
  const { player, sky, renderer, ui, garage } = world;
  if (!ui.started || !world.loaded) throw Error("Story is still loading");
  if (!renderer.backend.isWebGPUBackend) throw Error("Expected WebGPU");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const key = async (code, duration) => {
    shotKey(code, true);
    try { await wait(duration); } finally { shotKey(code, false); }
  };
  const here = () => (player.car?.pos ?? player.at).toArray().map(n => +n.toFixed(2));
  const step = (at, to) => player.view(at, to);
  const roadster = garage.cars.find(car => car.roadster);
  if (!roadster) throw Error("Missing waterfront roadster");
  const samples = [];
  sky.set(0);
  // Warm each part of the route before resetting frame intervals.
  step([-91, .22, -8], [-81, 1.5, -8]); await wait(2500);
  step([-81, .22, 8], [-81, 1.5, 12]); await wait(2500);
  step([-67, .22, 86], [-112, 1.55, 78]); await wait(2500);
  world.resetProfile();
  for (let i = 0; i < 3; i++) {
    const points = [];
    step([-91, .22, -8], [-81, 1.5, -8]); await key("KeyW", 6000); points.push(here());
    step([-81, .22, 8], [-81, 1.5, 12]); await key("KeyW", 5500); points.push(here());
    step([-67, .22, 88], [-72, 1.5, 81]); await key("KeyW", 2700); points.push(here());
    // Stage the parked car and use the normal entry animation and drive inputs.
    roadster.move(-67.7, .12, 78.9, Math.PI / 2);
    step([-67.6, .07, 77.55], [-67.7, 1.5, 78.9]);
    await wait(400);
    await key("KeyF", 150);
    await wait(4500);
    const entered = player.car === roadster;
    await key("KeyW", 6000); points.push(here());
    await key("KeyS", 1700);
    if (player.car) await key("KeyF", 150);
    await wait(7700);
    if (player.car) player.leave(true);
    const { calls, triangles, memory } = world.profile();
    samples.push({ points, entered, calls, triangles, memory });
  }
  return { ...world.profile("harbor-staged-midnight-drive", "RTX 4070 SUPER remote"),
    browser: navigator.userAgent, seed: 11, cacheState: "warm route", autoSharpness: false,
    weather: sky.weather, hour: sky.hour, style: ui.settings.artStyle ?? "Original",
    backend: "WebGPU", samples };
})()
