import { heroWardrobe } from "../ui/hero-wardrobe.ts";
import { titleExtras } from "../ui/title.ts";
import type { Keys } from "../ui/keys.ts";
import { startFull } from "../ui/immerse.ts";
import { DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGPURenderer, NeutralToneMapping } from "three/webgpu";
import type { Hero } from "./hero.ts";

// Keep the transparent title canvas separate from the opaque city compositor.
export async function studio(hero: Hero, loadHero: (vera:boolean)=>Promise<Hero>, keys: Keys, motion: () => boolean, startVoices?:()=>void) {
  let mode: "story" | "online" = "story";
  const renderer = new WebGPURenderer({forceWebGL:true, alpha:true, antialias:true});
  renderer.toneMapping = NeutralToneMapping;
  await renderer.init();
  const cover = document.querySelector<HTMLElement>("#load")!;
  const stage = document.querySelector<HTMLElement>("#portrait")!;
  const play = document.querySelector<HTMLButtonElement>("#play")!;
  const progress = document.querySelector<HTMLElement>("#kade-progress")!;
  const scene = new Scene(), camera = new PerspectiveCamera(26, 1, .1, 12);
  camera.position.set(0, 1.39, 2.65);
  camera.lookAt(0, 1.31, 0);
  const key = new DirectionalLight(0xffe1d1, 2.8), rim = new DirectionalLight(0xa7dbff, 12);
  key.position.set(-3, 4, 2);
  rim.position.set(2, 3, -2);
  const edge = new DirectionalLight(0xff2447, 5);
  edge.position.set(-3, 1, -3);
  scene.add(hero.root, key, rim, edge, new HemisphereLight(0xc6d5ff, 0x736861, .55));
  const canvas = renderer.domElement;
  stage.append(canvas);
  renderer.setClearColor(0, 0);
  function resize() {
    camera.aspect = stage.clientWidth / stage.clientHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(2, Math.max(1.25, devicePixelRatio), 1900 / stage.clientHeight));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
  }
  resize();
  window.addEventListener("resize", resize);
  const pose = { x:0, y:0, z:0, studio:true, yaw:-.64, wantYaw:-.64, vx:0, vz:0, grounded:true, action:null, look:{x:0,y:1.55,z:4} };
  let last = -100, tick = 0, pointerAt = -Infinity, x = 0, y = 0;
  function follow(event: PointerEvent) {
    const bounds = stage.getBoundingClientRect();
    x = Math.max(-1, Math.min(.56, (event.clientX - bounds.left - bounds.width / 2) / (bounds.height * .63)));
    y = Math.max(-1, Math.min(.5, .2 - (event.clientY - bounds.top) / bounds.height));
    pointerAt = performance.now();
  }
  window.addEventListener("pointermove", follow, {passive:true});
  function draw(now: number) {
    if (now - last >= 32) {
      const watching = now - pointerAt < 3200;
      const alpha = 1 - Math.exp(-Math.min(80,now-last)*.012);
      pose.look.x += ((watching ? x * 4 : -.6 - 2.4 * Math.pow(Math.max(0, Math.sin(now * .00072)), 4)) - pose.look.x) * alpha;
      pose.look.y += ((watching ? 1.6 + 2.6*y : 1.55) - pose.look.y) * alpha;
      hero.update(Math.min(.05, (now-last)/1000), pose);
      renderer.render(scene, camera);
      last = now;
    }
    tick = requestAnimationFrame(draw);
  }
  draw(performance.now());
  if (cover.dataset.phase !== "error") {
    cover.dataset.phase = "menu";
    progress.hidden = true;
    play.hidden = false;
    const story = document.querySelector<HTMLButtonElement>("#story")!;
    const online = document.querySelector<HTMLButtonElement>("#online")!;
    const notice = document.querySelector<HTMLElement>("#offline")!;
    const cast = document.querySelector<HTMLElement>("#cast")!;
    const buttons = cast.querySelectorAll<HTMLButtonElement>("button");
    const label = cast.querySelector("span")!;
    let switching = false, room=false;
    const models = new Map([[hero.vera, hero]]);
    const wardrobe = heroWardrobe(cast, () => hero);
    function paint() {
      for (const button of buttons) {
        button.setAttribute("aria-pressed", String(hero.vera === (button.dataset.hero === "vera")));
        button.disabled = switching;
      }
      wardrobe.paint(switching);
      play.disabled = switching || (mode === "online" && !room);
    }
    for (const button of buttons) button.onclick = async () => {
      const vera = button.dataset.hero === "vera";
      if (switching || vera === hero.vera) return;
      switching = true;
      label.textContent = "Loading…";
      paint();
      try {
        const next = models.get(vera) ?? await loadHero(vera);
        models.set(vera,next);
        scene.remove(hero.root);
        hero = next;
        scene.add(hero.root);
        label.textContent = "";
        try { localStorage.setItem("kade.hero",vera ? "vera" : "kade"); } catch {}
      } catch {
        label.textContent = "Couldn’t load. Try again.";
      } finally {
        switching = false;
        paint();
      }
    };
    cast.hidden = false;
    paint();
    function select(network: boolean) {
      mode = network ? "online" : "story";
      story.setAttribute("aria-pressed", String(!network));
      online.setAttribute("aria-pressed", String(network));
      notice.hidden = !network;
      play.disabled = (network && !room) || switching;
      play.textContent = network ? (room ? "Join" : "Unavailable") : "Play";
    }
    story.onclick = () => select(false);
    online.onclick = async () => {
      select(true);
      if(room)return;
      try {
        const r=await fetch("/session",{cache:"no-store",signal:AbortSignal.timeout(3000)});
        if(r.ok && (await r.json()).mode==="walk-v1"){
          room=true;
          notice.textContent="Waterfront walk · 8 players · Movement only";
          if(online.getAttribute("aria-pressed")==="true")select(true);
        }
      } catch { /* Static hosts have no room server. */ }
    };
    const removeExtras = titleExtras(cover, play, keys, motion);
    play.focus({preventScroll:true});
    await new Promise<void>(resolve => play.onclick = () => { startVoices?.(); startFull(); resolve(); });
    removeExtras();
    cast.hidden = true;
    wardrobe.dispose();
    for (const button of buttons) button.onclick = null;
    models.clear();
    cover.dataset.played = "true";
    play.hidden = true;
    progress.hidden = false;
    cover.dataset.phase = "loading";
  }
  window.removeEventListener("pointermove", follow);
  cancelAnimationFrame(tick);
  window.removeEventListener("resize", resize);
  // Keep the final pose over the progress bar while the city takes over the canvas.
  const still = document.createElement("canvas");
  still.width = canvas.width;
  still.height = canvas.height;
  renderer.render(scene, camera);
  still.getContext("2d")?.drawImage(canvas, 0, 0);
  stage.replaceChildren(still);
  await renderer.dispose();
  scene.remove(hero.root);
  return {mode, hero};
}
