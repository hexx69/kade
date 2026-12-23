// Run through scripts/remote.sh gpu with --keys --audio-data and this file as --eval.
(async () => {
  const { camera, city, lay, play, player, renderer, sky, ui } = world;
  if (!ui.started || !renderer.backend.isWebGPUBackend) throw Error("Story WebGPU did not reach gameplay");
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const hold = async (code, ms) => {
    shotKey(code, true);
    try { await wait(ms); } finally { shotKey(code, false); }
  };
  const names = ["walk", "fastWalk", "jog", "run", "sprint"];
  const hero = player.hero, contacts = [], trials = [];
  const step = player.snd?.step?.bind(player.snd);
  if (step) player.snd.step = (surface,damp,foot,speed) => {
    contacts.push({ time: player.clock, surface, damp, foot, speed });
    step(surface,damp,foot,speed);
  };
  const voice = play.voices;
  await player.snd?.context.resume();
  await voice.start();
  let recorder, captured;
  if (step && voice.out && player.snd.context.state === "running") {
    const ctx = player.snd.context, audio = ctx.createMediaStreamDestination();
    const speech = voice.ctx.createMediaStreamDestination();
    voice.out.connect(speech);
    ctx.createMediaStreamSource(speech.stream).connect(audio);
    player.snd.out.connect(audio);
    const chunks = [];
    recorder = new MediaRecorder(audio.stream);
    recorder.ondataavailable = event => chunks.push(event.data);
    captured = new Promise(resolve => {
      recorder.onstop = async () => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(new Blob(chunks, {type: recorder.mimeType}));
      };
    });
    recorder.start();
  }
  const side = (x, z) => player.view([x,.22,z],[x+10,1.6,z]);
  const sample = (label, x, z) => {
    const s = hero.stride, axis = player.keys.axis("foot");
    trials.push({ label, input: [axis.x, axis.y, player.on("run")], speed: Math.hypot(player.travelX,player.travelZ),
      travel: Math.hypot(player.at.x-x,player.at.z-z), clips: [names[s.low],names[s.high]], blend:s.blend,
      motion:s.motion, anchorError: hero.feet.map(f => f.active ? Math.hypot(f.last.x-f.anchor.x,f.last.z-f.anchor.z) : null) });
  };
  sky.set(12);
  let x = lay.X[1]-30, z = lay.Z[1]-8.4;
  side(x,z); await wait(450);
  const tap = hold("KeyW",130);
  await wait(80); sample("tap",x,z); await tap; await wait(750);
  const walking = hold("KeyW",1900);
  await wait(1100); sample("plain W held",x,z);
  await walking;
  await wait(600); sample("released",x,z);
  shotKey("ShiftLeft",true);
  const running = hold("KeyW",2400);
  await wait(1800); sample("held Shift + W",x,z);
  shotKey("ShiftLeft",false);
  await wait(560); sample("released Shift while W held",x,z);
  await running;
  // Keep the entrance, outdoor and distant checks independent of stalled traffic at crossings.
  const deli = play.economy.doors.find(d => d.shop === "deli" && d.counter);
  if (deli) {
    const {fx,fz} = deli.counter;
    x = deli.x + fx * 1.4; z = deli.z + fz * 1.4;
    player.view([x,.22,z],[x-fx,1.6,z-fz]);
    await wait(750);
    await hold("KeyW",1450);
    sample("grocery threshold",x,z);
    trials.at(-1).indoors = city.interiorAt?.(...player.at.toArray());
    await hold("KeyS",1550);
    trials.at(-1).returnedOutside = !city.interiorAt?.(...player.at.toArray());
  }
  const quay = lay.D/2 + 13.2;
  const park = lay.blocks.find(b => b.kind === "P");
  side(park.x0+7,park.z0+10); await wait(600); await hold("KeyW",1400);
  player.view([-83,.12,lay.Z[2]],[-73,1.6,lay.Z[2]]);
  await wait(600); await hold("KeyW",1400);
  player.damp = true;
  side(-83,quay-4); await wait(600); await hold("KeyW",1400);
  player.damp = sky.weather === "Damp";
  side(-83,quay-3); await wait(1800);
  await voice.say("CHAT", {nature:"weary"},camera.position.x+2,camera.position.z+1);
  const caption = voice.subtitle;
  await wait(2300);
  let mutedCaption, paused;
  if (step) {
    const { master, volume, city: cityGain } = voice;
    voice.mix(master,0,cityGain);
    await voice.say("HURT",{nature:"weary"},camera.position.x,camera.position.z);
    mutedCaption = voice.subtitle;
    await wait(350);
    voice.mix(master,volume,cityGain);
    await hold("Escape",80);
    await wait(300);
    paused = {ui:ui.paused, voice:voice.paused, sound:player.snd.context.state};
  }
  if (recorder) recorder.stop();
  return {build:document.querySelector('meta[name="kade-build"]').content, hero:hero.vera?"Vera":"Kade",
    resolution:[innerWidth,innerHeight], ratio:world.ratio, preset:ui.settings.quality,
    weather:sky.weather, hour:sky.hour, seed:11, save:"fresh diagnostic Story profile",
    trials, contacts, caption, mutedCaption, paused, bankLoaded:!!voice.bank,
    audio:captured ? await captured : undefined };
})()
