import { Holster, HOLD_MS } from "./holster.ts";
import "./ui.css";
import { setFull } from "./immerse.ts";
import { cost, fields, format, loadSettings, localSettings, legacyWorldSettings, presets, recommendQuality, resetSettings, saveSettings } from "./settings.ts";
import type { Quality, QualityMeasurement, Section, Settings } from "./settings.ts";
import { createExploreMinimap } from "./explore-minimap.ts";
import { createMap } from "./map.ts";
import type { CityLayout, CityPlan, MapFrame } from "./map.ts";

import { actions, actionNames, createKeys } from "./keys.ts";
import type { Action, Device, Keys } from "./keys.ts";
import { createSave, slots } from "./save.ts";
import type { SaveSystem } from "./save.ts";
import { createDistrictOverlay } from "./district-overlay.ts";
import type { DistrictExplore } from "./district-overlay.ts";
import type { DistrictData } from "./district.ts";
import { makePhone, makeSavePanel, makeShop, makeWheel, moneyLabel } from "./panels.ts";
import type { PhoneState, ShopState, WeaponItem } from "./panels.ts";

export type { Settings } from "./settings.ts";
export type { CityLayout, CityPlan, MapPoint } from "./map.ts";

export interface GameUIOptions {
  plan: CityPlan;
  lay: CityLayout;
  /** Called during a resume gesture. Reacquire pointer lock here if appropriate. */
  onResume(): void;
  /** Reset to the garage. The menu resumes play when this returns. */
  onRestart(): void;
  /** Optional hook to clear keys and suspend audio when entering pause. */
  onPause?(): void;
  /** Change world settings immediately. The same object is reused throughout. */
  apply(settings: Readonly<Settings>, changed?: keyof Settings): void;
  /** Called in the first accepted input gesture, before ready resolves. */
  sound?: { start(): void | Promise<void> };
  /** Return the world canvas, or render and return it for a WebGPU capture. */
  capture?(): HTMLCanvasElement | void;
  toggleFraming?(): void;
  isFraming?(): boolean;
  supportedSettings?: readonly (keyof Settings)[];
  timeOfDay?(): number;
  /** Run a short representative world render at the baseline settings. */
  measureQuality?(): Promise<QualityMeasurement>;
  inputContext?(): "foot" | "drive";
  district?: DistrictData;
  explore?: DistrictExplore;
  weapons?: { items(): readonly WeaponItem[]; active(): number; equip(slot: number): void; routeShop?():void; timeScale(scale: number): void };
  shop?(action: "buy" | "equip", id: string): ShopState | Promise<ShopState>;
  closeShop?(): void;
  phone?: { read(): PhoneState; contact?(id: string): void };
  saving?: { player: string; newGame(): void; autosave?: boolean };
}

export interface UIFrame extends MapFrame {
  readonly speedKmh?: number;
  readonly gear?: string | number;
  readonly street?: string;
  readonly fps?: number;
  readonly objective?:string;
  readonly destination?:{x:number;z:number;shop?:string};
  readonly subtitle?: string;
  readonly health?: number; readonly armour?: number; readonly stamina?: number;
  readonly wanted?: number; readonly pursuitMode?:string; readonly money?: number;
  readonly escaped?: boolean; readonly searchSeconds?: number;
  readonly threat?:number;
  readonly sight?: ""|"dot"|"aim"|"scope";
  readonly sightGap?: number;
  readonly weapon?: string; readonly reloading?: boolean;
  readonly ammunition?: number; readonly reserve?: number;
  readonly cameraMode?: "drive" | "frame";
}

export interface GameUI {
  /** Supply measured overall progress and the current loading stage. */
  progress(part: number, text: string): void;
  /** Reveals the entry prompt and resolves once accepted. Call once startup is complete. */
  ready(): Promise<void>;
  /** Show a context action while available. Pass an empty string to clear. */
  hint(text: string, action?: Action): void;
  readonly keys: Keys;
  readonly save?: SaveSystem;
  autosave(): Promise<void>;
  district(data: DistrictData): void;
  shop(state: ShopState): void;
  outcome(kind: "arrested" | "down", resume: () => void, cause?:string): void;
  /** Pass a reusable state and traffic array from the world loop. */
  frame(state: UIFrame): void;
  readonly paused: boolean;
  readonly started: boolean;
  readonly settings: Readonly<Settings>;
  /** Show a terminal startup error with a reload action. */
  fail(text: string): void;
  /** Remove input handlers and timers when disposing the world. */
  dispose(): void;
}


const glyphs = {
  map: "m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3zm6-3v15m6-12v15",
  save: "M5 4h12l3 3v13H4V4zm3 0v6h8V4M8 20v-6h8v6",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  keys: "M2 5h20v14H2zM6 9h1m3 0h1m3 0h1m3 0h.1M6 12h1m3 0h1m3 0h1m3 0h.1M8 15h8",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8v.1",
  message: "M4 4h16v12H9l-5 4zm4 5h8m-8 3h5",
  garage: "M3 20V9l9-5 9 5v11z M7 20V11h10v9M7 15h10",
  back: "M20 12H5m5-5-5 5 5 5",
  chevron: "m9 6 6 6-6 6",
};
function menuIcon(name: keyof typeof glyphs) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[name]}"/></svg>`;
}

type Page = "pause" | "settings" | "controls" | "credits" | "restart" | "reset";
const sectionNames = Object.keys(fields) as Section[];
const speedText = Array.from({ length: 401 }, (_, speed) => String(speed));
const fpsText = Array.from({ length: 401 }, (_, fps) => `${fps} FPS`);
const limitNumber = (value: number) => Math.min(400, Math.max(0, Math.round(value) || 0));

export function createUI(game: GameUIOptions): GameUI {
  const settings = loadSettings();
  const cover = document.querySelector<HTMLElement>("#load")!;
  const doing = document.querySelector<HTMLElement>("#doing")!;
  const bar = document.querySelector<HTMLElement>("#p")!;
  const line = document.querySelector<HTMLElement>("#line")!;
  const percent = document.querySelector<HTMLElement>("#kade-percent")!;
  const enter = document.querySelector<HTMLButtonElement>("#kade-enter")!;
  const retry = document.querySelector<HTMLButtonElement>("#kade-retry")!;
  const loadingProgress = document.querySelector<HTMLElement>("#kade-progress")!;
  const events = new AbortController();
  const { signal } = events;
  const supported = new Set<keyof Settings>([...localSettings,...(game.supportedSettings??legacyWorldSettings)]);
  if (game.saving && game.saving.autosave!==false) supported.add("autosave");
  supported.add("routeColour");
  const availableSections=sectionNames.filter(section=>fields[section].some(field=>supported.has(field.key)));
  const keys=createKeys(signal,()=>started&&!paused,()=>game.inputContext?.()??"foot");
  document.body.classList.add("kade-ui");
  document.body.insertAdjacentHTML("beforeend", `
    <div class="kade-hud" hidden>
      <div class="kade-camera-guide" role="status" hidden></div>
      <div class="kade-location" aria-live="polite"></div>
      <div class="kade-bearing" aria-hidden="true" hidden><svg viewBox="0 0 100 100"><path d="M34 7 Q50 -3 66 7 Q50 3 34 7"/></svg></div>
      <div class="kade-sight" aria-hidden="true"><i></i><i></i><i></i></div>
      <div class="kade-nav"><canvas aria-label="Nearby streets"></canvas></div>
      <div class="kade-speed" hidden><div><b>0</b><small>KM/H</small></div><span aria-label="Gear"></span></div>
      <div class="kade-context" role="status"></div>
      <div class="kade-objective" role="status" hidden></div>
      <div class="kade-subtitle" hidden></div>
      <div class="kade-fps" hidden></div>
      <div class="kade-vitals" hidden><label>Health <meter min="0" max="100"></meter></label><label>Armour <meter min="0" max="100"></meter></label><label>Stamina <meter min="0" max="100"></meter></label></div>
      <div class="kade-ledger" hidden><span data-cash></span><span data-pursuit><b></b><i></i><i></i><i></i><i></i><i></i><time></time></span></div>
      <div data-ammo hidden>
        <b></b><small></small>
        <svg viewBox="0 0 60 84" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
          <path data-gun="pistol" d="M6 5H19V26L25 31V47Q25 51 30 51L52 46L56 64L53 66L28 73Q24 74 23 79H16L14 76H6V73H3V67H6V14H4V9H6ZM16 30V43Q19 45 21 41Q21 46 16 47V50L23 48V33Z"/>
          <path data-gun="smg" d="M8 2H15V13H22V19H26V29H47V40H26V49H32V58L49 56L51 68L28 72L20 71V82H8V64H5V19H8ZM21 44V56H28V51H24V44Z"/>
          <path data-gun="rifle" d="M9 1H14V7H13V18H17L19 24V35H23Q27 40 42 38L44 45Q32 49 22 44V49L37 53L35 59L18 55L15 72L24 77V82H6L8 55H5V49H1V34H5V28H8V8H9ZM15 44V49H20V44Z"/>
          <path data-gun="shotgun" d="M8 1H12V9H17V21H20V38H17V52L22 57L20 62L32 79L21 83L10 60L6 54V46H8ZM15 55L18 60L20 57Z"/>
        </svg>
        <em></em>
      </div>
    </div>
    <dialog class="kade-menu" aria-labelledby="kade-menu-title">
      <div class="kade-menu-sheet">
        <header class="kade-menu-mast"><span class="kade-menu-game"></span><button type="button" data-page="pause">Back <kbd>Esc</kbd></button></header>
        <div class="kade-menu-body">
          <nav aria-label="Pause menu">
            <button type="button" data-action="resume">Resume <kbd></kbd></button>
            <button type="button" data-action="district">${menuIcon("map")}District map${menuIcon("chevron")}</button>
            ${game.saving?`<button type="button" data-action="saves">${menuIcon("save")}Saved games${menuIcon("chevron")}</button>`:""}
            <button type="button" data-page="settings">${menuIcon("settings")}Settings${menuIcon("chevron")}</button>
            <button type="button" data-page="controls">${menuIcon("keys")}Controls${menuIcon("chevron")}</button>
            <button type="button" data-page="credits">${menuIcon("info")}Credits${menuIcon("chevron")}</button>
            <button type="button" data-action="changelog">${menuIcon("message")}Changelog${menuIcon("chevron")}</button>
            <button type="button" data-page="restart">${menuIcon("garage")}${game.explore?"Return to Washington Street":"Restart at garage"}${menuIcon("chevron")}</button>
            <button type="button" data-action="title">${menuIcon("back")}Main menu${menuIcon("chevron")}</button>
          </nav>
          <section class="kade-menu-panel"></section>
        </div>
      </div>
    </dialog><p class="kade-save-sign" role="status" hidden></p>`);
  const hud = document.querySelector<HTMLElement>(".kade-hud")!;
  const cameraGuide = hud.querySelector<HTMLElement>(".kade-camera-guide")!;
  let cameraMode: UIFrame["cameraMode"];
  const mapCanvas = hud.querySelector("canvas")!;
  const map = game.explore ? createExploreMinimap(mapCanvas, game.explore.surface) : createMap(mapCanvas, game.plan, game.lay);
  const bearing = hud.querySelector<HTMLElement>(".kade-bearing")!;
  let direction:number|undefined;
  const sight = hud.querySelector<HTMLElement>(".kade-sight")!;
  const nav = hud.querySelector<HTMLElement>(".kade-nav")!;
  const locationLabel = hud.querySelector<HTMLElement>(".kade-location")!;
  const speed = hud.querySelector<HTMLElement>(".kade-speed")!;
  const speedNumber = speed.querySelector("b")!;
  const gear = speed.querySelector("span")!;
  const context = hud.querySelector<HTMLElement>(".kade-context")!;
  const objective=hud.querySelector<HTMLElement>(".kade-objective")!;
  let destination:UIFrame["destination"];
  const subtitles = hud.querySelector<HTMLElement>(".kade-subtitle")!;
  const fps = hud.querySelector<HTMLElement>(".kade-fps")!;
  const dialog = document.querySelector<HTMLDialogElement>(".kade-menu")!;
  // A modal makes the rest of the page inert, including the update offer.
  function showMenu() {
    const update = document.getElementById("update");
    if (update) dialog.append(update);
    dialog.showModal();
    window.dispatchEvent(new Event("kade:pause"));
  }
  dialog.addEventListener("close", () => {
    const update = dialog.querySelector("#update");
    if (update && !dialog.open) document.body.append(update);
  }, {signal});
  const menuNav = dialog.querySelector("nav")!;
  const panel = dialog.querySelector<HTMLElement>(".kade-menu-panel")!;
  dialog.querySelector(".kade-menu-game")!.textContent = document.querySelector("#kade-title")?.textContent ?? document.title;

  const saveSign=document.querySelector<HTMLElement>(".kade-save-sign")!;
  const menuSaveSign=saveSign.cloneNode() as HTMLElement;dialog.append(menuSaveSign);
  let saveSignTimer=0;
  const save=game.saving&&createSave(game.saving.player,text=>{
    clearTimeout(saveSignTimer);
    for(const indicator of [saveSign,menuSaveSign]){indicator.textContent=text;indicator.hidden=false;}
    if(text!=="Saving…")saveSignTimer=window.setTimeout(()=>{saveSign.hidden=true;menuSaveSign.hidden=true;},2300);
  });
  const resumeKey=dialog.querySelector("kbd")!;
  const vitals=hud.querySelector<HTMLElement>(".kade-vitals")!;
  const meters=vitals.querySelectorAll("meter");
  const ledger=hud.querySelector<HTMLElement>(".kade-ledger")!;
  const cash=hud.querySelector<HTMLElement>("[data-cash]")!,ammo=hud.querySelector<HTMLElement>("[data-ammo]")!,pursuit=hud.querySelector<HTMLElement>("[data-pursuit]")!;
  const loaded=ammo.querySelector("b")!, reserve=ammo.querySelector("small")!, status=ammo.querySelector("em")!;
  let lastWeapon="", cashUntil=0;
  let lastCash:number|undefined,lastAmmo:number|undefined,lastReserve:number|undefined,lastWanted:number|undefined;
  let lastSearchSeconds: number | undefined;
  const district=createDistrictOverlay(dialog,game.lay,closeExtra,()=>settings.motion,game.explore);
  if(game.district)district.data(game.district);
  const shop=game.shop&&makeShop(dialog,closeExtra,game.shop);
  const phone=game.phone&&makePhone(dialog,closeExtra,app=>{
    if(app==="map")openExtra("district");
    if(app==="settings"){clearExtra();hud.hidden=true;setPage("settings");}
    if(app==="camera"){screenshot();closeExtra();}
  },game.phone.contact);
  const saves=save&&makeSavePanel(dialog,save,closeExtra,closeExtra);
  const resultView = document.createElement("section");
  resultView.className = "kade-outcome";
  resultView.hidden = true;
  resultView.innerHTML = '<h2></h2><p></p><button type="button">Continue <span aria-hidden="true">→</span></button>';
  dialog.append(resultView);
  const proceed = resultView.querySelector("button")!;
  proceed.onclick = closeExtra;
  let extra: "district"|"shop"|"phone"|"saves"|"defeat"|undefined;
  let outcomeResume:(()=>void)|undefined;
  const wheel=game.weapons&&makeWheel(document.body,slot=>game.weapons?.equip(slot));
  let wheelOpen=false,wheelInput:"key"|"pad"="key",wheelCode="",wheelX=0,wheelY=0;
  let captureBinding:{action:Action;device:Device}|undefined;
  let padNeutral=false;
  let measuredNote="";
  try { measuredNote=localStorage.getItem("kade.quality.note")??""; } catch { /* Session only. */ }
  let titleSlot: import("./save.ts").SaveSlot|undefined,titleSelection=false,entering=false;
  const titleChoices=document.createElement("div");
  titleChoices.className="kade-title-choices";titleChoices.hidden=true;
  const continueButton=document.createElement("button"),newButton=document.createElement("button"),titleError=document.createElement("span");
  continueButton.textContent="Continue";newButton.textContent="New game";titleError.setAttribute("role","status");
  titleChoices.append(continueButton,newButton,titleError);enter.after(titleChoices);
  const routeColours={Amber:"#ffd37b",Blue:"#92d9ff",White:"#fff4da"};
  let hintAction:Action|undefined;
  let page: Page = "pause", section: Section = "Picture";
  let paused = false, clean = false, started = false, waiting = false, hadPointerLock = false;
  let readyPromise: Promise<void> | undefined, finishReady: (() => void) | undefined;
  let lastProgress = 0;
  let lastHint = "", lastStreet = "", streetUntil = 0, lastMap = -Infinity;
  let lastX = Infinity, lastZ = Infinity, lastHeading = Infinity, mapUntil = 0, lastSightGap: number | undefined;
  let lastSpeed = -1, lastGear: UIFrame["gear"], lastFps = -1, lastSubtitle = "";
  function setPage(next: Page, focus = true): void {
    captureBinding=undefined;
    page = next;
    resumeKey.textContent=keys.label("pause");
    menuNav.querySelector("kbd")!.textContent = resumeKey.textContent;
    dialog.dataset.page = page;
    for (const button of menuNav.querySelectorAll<HTMLButtonElement>("button[data-page]")) {
      if (button.dataset.page === page || (page === "reset" && button.dataset.page === "settings")) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    }
    switch (page) {
      case "pause":
        panel.innerHTML = '<h2 id="kade-menu-title">Paused</h2><small class="kade-release"></small>';
        panel.querySelector("small")!.textContent = "KADE  " + (document.querySelector<HTMLMetaElement>('meta[name="kade-version"]')?.content ?? "dev");
        if (focus) menuNav.querySelector("button")?.focus();
        return;
      case "settings":
        panel.innerHTML = `<h2 id="kade-menu-title">Settings</h2>
          <div class="kade-tabs" aria-label="Settings categories">${availableSections.map(name =>
            `<button type="button" data-section="${name}" aria-pressed="${name === section}">${name}</button>`).join("")}</div>
          <p class="kade-measure" hidden></p><div class="kade-fields"></div>
          <div class="kade-panel-foot"><button type="button" data-page="reset">Reset settings</button><span>Changes save automatically</span></div>`;
        drawFields();
        if (focus) panel.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
        return;
      case "controls":
        panel.innerHTML='<h2 id="kade-menu-title">Controls</h2><div class="kade-bind-status"><p class="kade-bind-message" role="status"></p><button data-action="cancel-binding" hidden>Cancel binding</button></div><div class="kade-bind-row kade-bind-head"><span>Action</span><span>Keyboard / mouse</span><span>Gamepad</span></div><div class="kade-bind-list"></div><button data-action="reset-bindings">Reset bindings</button>';
        drawBindings();
        break;
      case "credits":
        panel.innerHTML = `<h2 id="kade-menu-title">Credits</h2>
          <div class="kade-prose"><p>An original open-world game set on the New York waterfront.</p>
          ${game.explore?'<p>Water Street uses NYC Open Data. <a href="/credits.html#water-street" target="_blank" rel="noopener">District sources</a></p>':'<p>The district survey was drawn from the game’s city plan.</p>'}<a href="/credits.html" target="_blank" rel="noopener">Asset credits <span aria-hidden="true">↗</span></a></div>`;
        break;
      case "restart":
        panel.innerHTML = `<h2 id="kade-menu-title">${game.explore?"Return to Washington Street?":"Restart at the garage?"}</h2>
          <div class="kade-prose"><p>Return to the starting point in the district.</p>
          <div class="kade-actions"><button type="button" data-page="pause">Cancel</button><button type="button" data-action="restart">Restart</button></div></div>`;
        break;
      case "reset":
        panel.innerHTML = `<h2 id="kade-menu-title">Reset settings?</h2>
          <div class="kade-prose"><p>Restore the default picture, city, camera, audio and accessibility settings.</p>
          <div class="kade-actions"><button type="button" data-page="settings">Cancel</button><button type="button" data-action="reset">Reset settings</button></div></div>`;
        break;
    }
    if (focus) (panel.querySelector<HTMLElement>("button, a") ?? menuNav.querySelector<HTMLElement>("[aria-current=page]"))?.focus();
  }

  function drawFields(): void {
    if (section === "City" && game.timeOfDay) settings.timeOfDay = Math.floor(game.timeOfDay() * 10) / 10;
    const list = panel.querySelector(".kade-fields")!;
    list.innerHTML = "";
    for (const field of fields[section]) {
      if (!supported.has(field.key)) continue;
      const row = document.createElement("div");
      row.className = "kade-setting";
      row.innerHTML = `<label for="kade-setting-${field.key}">${field.label}</label>
        <p id="kade-help-${field.key}">${field.description}</p>
        <div class="kade-setting-control"></div><span class="kade-cost" aria-label="Estimated performance cost"></span>`;
      const wrap = row.querySelector(".kade-setting-control")!;
      let input: HTMLInputElement | HTMLSelectElement;
      if (field.range) {
        input = document.createElement("input");
        input.type = "range";
        [input.min, input.max, input.step] = field.range.map(String);
        wrap.append(input, document.createElement("output"));
      } else {
        const select = document.createElement("select");
        for (const [value, label] of field.options!) select.add(new Option(label, String(value)));
        input = select;
        wrap.append(input);
      }
      input.id = `kade-setting-${field.key}`;
      input.setAttribute("aria-describedby", `kade-help-${field.key}`);
      input.addEventListener("input", () => {
        const value = input instanceof HTMLInputElement ? input.valueAsNumber : field.options![input.selectedIndex][0];
        Object.assign(settings, { [field.key]: value });
        if (field.key === "quality") {
          setPreset(value as Quality);
          measuredNote="";
          try {localStorage.removeItem("kade.quality.note");}catch{/* Session only. */}
        }
        if (field.key === "display") changeFullscreen(value==="Fullscreen");
        refreshFields();
        commitSettings(field.key);
      });
      list.append(row);
      if (field.key === "timeOfDay" && input instanceof HTMLInputElement) {
        const times = document.createElement("div");
        times.className = "kade-time-choices";
        times.setAttribute("role", "group");
        times.setAttribute("aria-label", "Set time of day");
        for (const [label, hour] of [["Daylight", 12.5], ["Evening", 17.6], ["Night", 22.5]] as const) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = label;
          button.onclick = () => {
            settings.timeOfDay = hour;
            refreshFields();
            commitSettings("timeOfDay");
          };
          times.append(button);
        }
        row.append(times);
      }
    }
    refreshFields();
  }

  function setPreset(value:Quality){
    settings.quality=value;
    const preset=presets[value];
    for(const key of Object.keys(preset) as (keyof typeof preset)[]){
      if(supported.has(key))Object.assign(settings,{[key]:preset[key]});
    }
  }

  function changeFullscreen(enabled:boolean){
    const pending=setFull(enabled);
    void pending?.catch(()=>{ settings.display=document.fullscreenElement?"Fullscreen":"Window"; if(page==="settings")refreshFields();commitSettings("display"); });
  }
  document.addEventListener("fullscreenchange",()=>{
    settings.display=document.fullscreenElement?"Fullscreen":"Window";
    if(page==="settings")refreshFields();
    commitSettings("display");
  },{signal});

  function drawBindings(){
    const list=panel.querySelector(".kade-bind-list")!;
    list.replaceChildren();
    for(const action of actionNames){
      const row=document.createElement("div"), title=document.createElement("span");
      row.className="kade-bind-row";title.textContent=actions[action][0];row.append(title);
      for(const device of ["key","pad"] as const){
        const edit=document.createElement("button");
        edit.type="button";edit.textContent=keys.label(action,device);
        edit.setAttribute("aria-label",`${actions[action][0]}, ${device==="key"?"keyboard or mouse":"gamepad"}: ${edit.textContent}`);
        edit.onclick=()=>{
          captureBinding={action,device};padNeutral=false;
          panel.querySelector<HTMLButtonElement>("[data-action=cancel-binding]")!.hidden=false;
          panel.querySelector(".kade-bind-message")!.textContent=device==="key"?"Press a key, click a mouse button, or scroll. Backspace clears.":"Press a gamepad button or move the left stick. Backspace clears.";
        };
        row.append(edit);
      }
      list.append(row);
    }
  }

  function assignBinding(code:string){
    if(!captureBinding)return;
    const {action,device}=captureBinding;
    const conflict=keys.conflicts(action,device,code);
    const message=panel.querySelector(".kade-bind-message")!;
    if(code.startsWith("Wheel")&&action==="wheel"){message.textContent="Choose an input you can hold.";return;}
    if(conflict.length){message.textContent="Already used by "+conflict.map(item=>actions[item][0]).join(", ")+". Choose another input.";return;}
    if(!keys.assign(action,device,code)){message.textContent="That input is unavailable. Choose another.";return;}
    captureBinding=undefined;
    panel.querySelector<HTMLButtonElement>("[data-action=cancel-binding]")!.hidden=true;
    drawBindings();
    panel.querySelectorAll(".kade-bind-list .kade-bind-row")[actionNames.indexOf(action)]?.querySelectorAll("button")[device==="key"?0:1]?.focus();
    message.textContent="Binding saved.";
    resumeKey.textContent=keys.label("pause");
    refreshHint();
  }

  function refreshHint(){context.textContent=lastHint&&hintAction?keys.label(hintAction)+"  "+lastHint:lastHint;}

  function refreshFields(): void {
    const note=panel.querySelector<HTMLElement>(".kade-measure");
    if(note){note.hidden=section!=="Picture"||!measuredNote;note.textContent=measuredNote;}
    for (const field of fields[section]) {
      if (!supported.has(field.key)) continue;
      const input = panel.querySelector<HTMLInputElement | HTMLSelectElement>(`#kade-setting-${field.key}`)!;
      const value = settings[field.key];
      input.value = String(value);
      if (input instanceof HTMLInputElement) {
        const label = format(field, Number(value));
        input.setAttribute("aria-valuetext", label);
        input.nextElementSibling!.textContent = label;
      }
      const estimate = cost(field, settings);
      const badge = input.parentElement!.nextElementSibling!;
      badge.textContent = estimate + " cost";
      badge.setAttribute("data-cost", estimate);
      badge.setAttribute("aria-label", `Estimated performance cost: ${estimate.toLowerCase()}`);
    }
  }

  function applyLocal(){
    subtitles.dataset.size=settings.subtitleSize;
    hud.dataset.vision=settings.colourVision;
    const colour=routeColours[settings.routeColour]??routeColours.Amber;
    dialog.style.setProperty("--route-colour",colour);
    nav.hidden=!settings.hudMap;
    context.hidden=!settings.hudHints;
  }

  function commitSettings(changed?: keyof Settings): void {
    saveSettings(settings);
    applyLocal();
    game.apply(settings, changed);
    fps.hidden = !settings.showFps || lastFps < 0;
    subtitles.hidden = !settings.subtitles || !lastSubtitle;
  }

  let audioStarted=false;
  function startAudio(){
    if(audioStarted)return;audioStarted=true;
    try {void Promise.resolve(game.sound?.start()).catch(error=>console.warn("Unable to start game audio",error));}
    catch(error){console.warn("Unable to start game audio",error);}
  }
  function begin(): void {
    if (!waiting || cover.dataset.phase === "error") return;
    waiting = false;
    started = true;
    cover.dataset.phase = "playing";
    cover.classList.add("is-leaving");
    cover.inert = true;
    hud.hidden = clean;
    window.setTimeout(() => { cover.hidden = true; document.querySelector("#portrait")?.replaceChildren(); }, 1000);
    startAudio();
    finishReady?.();
    game.onResume();
  }

  function clearExtra(){
    if(extra==="shop")game.closeShop?.();
    district.close();shop?.close();phone?.close();saves?.close();resultView.hidden=true;
    extra=undefined;delete dialog.dataset.extra;
    dialog.querySelector("#kade-extra-title")?.removeAttribute("id");
    dialog.setAttribute("aria-labelledby","kade-menu-title");
  }
  let returnToMenu = false;
  function openExtra(next:NonNullable<typeof extra>,state?:ShopState){
    if(!started)return;
    cancelTap();
    if(wheelOpen)closeWheel(false);
    clearExtra();
    returnToMenu = paused && !outcomeResume && (next === "district" || next === "saves") && !!hud.hidden;
    extra=next;dialog.dataset.extra=next;
    const title={district:district.element,shop:shop?.element,phone:phone?.element,saves:saves?.element,defeat:resultView}[next]?.querySelector("h2");
    if(title){title.id="kade-extra-title";dialog.setAttribute("aria-labelledby",title.id);}
    hud.hidden=next!=="phone"||clean;
    if(!paused){
      paused=true;keys.clear();game.onPause?.();
      if(document.pointerLockElement)document.exitPointerLock();
      showMenu();
    }
    if(next==="district")district.open();
    if(next==="shop"&&state)shop?.open(state);
    if(next==="phone"&&game.phone)phone?.open(game.phone.read());
    if(next==="saves")saves?.open();
    if(next==="defeat"){resultView.hidden=false;proceed.focus({preventScroll:true});}
  }
  function closeExtra(){
    const continuation=outcomeResume;
    outcomeResume=undefined;
    clearExtra();
    if (returnToMenu && !continuation) {
      returnToMenu = false;
      setPage(page);
      return;
    }
    continuation?.();
    if(paused)togglePause();
  }
  const holster = new Holster();
  let wheelTimer = 0;
  function cancelTap() {
    clearTimeout(wheelTimer);
    wheelTimer = 0;
  }
  function startTap(code:string) {
    if (!game.weapons || wheelTimer || wheelOpen || paused || game.isFraming?.() || game.inputContext?.() === "drive") return;
    wheelCode = code;
    wheelTimer = window.setTimeout(() => {
      wheelTimer = 0;
      if (game.inputContext?.() !== "drive") openWheel("key",code);
    }, HOLD_MS);
  }
  function openWheel(device:"key"|"pad",code:string){
    if(!wheel||!game.weapons||wheelOpen||paused||game.isFraming?.())return;
    wheelOpen=true;wheelInput=device;wheelCode=code;
    sight.dataset.mode="";
    wheel.open(game.weapons.items(),game.weapons.active());
    game.weapons.timeScale(.12);
    wheelX=wheelY=0;
  }
  window.addEventListener("mousemove",event=>{
    if(!wheelOpen || !document.pointerLockElement)return;
    event.stopImmediatePropagation();
    wheelX+=event.movementX;wheelY-=event.movementY;
    const scale=Math.max(1,Math.hypot(wheelX,wheelY)/64);
    wheelX/=scale;wheelY/=scale;
    wheel?.stick(wheelX/32,wheelY/32);
  },{capture:true,signal});
  function closeWheel(commit:boolean,relock=true){
    if(!wheelOpen)return;
    wheelOpen=false;wheel?.close(commit);game.weapons?.timeScale(1);
    if(relock&&!document.pointerLockElement)game.onResume();
  }
  function togglePause(): void {
    if (!started) return;
    if (paused) {
      if(extra)clearExtra();
      paused = false;
      dialog.close();
      hud.hidden = clean;
      game.onResume();
      return;
    }
    cancelTap();
    if(wheelOpen)closeWheel(false,false);
    keys.clear();
    paused = true;
    hud.hidden = true;
    game.onPause?.();
    if (document.pointerLockElement) document.exitPointerLock();
    showMenu();
    setPage("pause");
  }

  function back(): void {
    if (extra) closeExtra();
    else if (page === "pause") togglePause();
    else setPage(page === "reset" ? "settings" : "pause");
  }

  function screenshot(): void {
    const source = game.capture?.() ?? document.querySelector<HTMLCanvasElement>("body > canvas");
    if (!source) return;
    source.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `waterfront-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    });
  }

  function moveFocus(direction: number, group: ParentNode = dialog): void {
    const items = [...group.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], select, input, summary, [tabindex="0"]')].filter(item=>item.getClientRects().length>0);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLElement);
    items[(index < 0 ? 0 : index + direction + items.length) % items.length]?.focus();
  }

  function enterNew(){game.saving?.newGame();begin();}
  enter.addEventListener("click", enterNew, { signal });
  newButton.onclick=enterNew;
  continueButton.onclick=async()=>{
    if(titleSlot===undefined||entering)return;
    entering=true;startAudio();
    try{await save?.load(titleSlot);begin();}
    catch(error){titleError.textContent=error instanceof Error?error.message:"Could not load this save.";}
    finally{entering=false;}
  };
  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement !== null;
    if (hadPointerLock && !locked && started && !paused) togglePause();
    hadPointerLock = locked;
  }, { signal });
  dialog.addEventListener("keydown",event=>event.stopPropagation(),{signal});
  let lastEscape=-Infinity;
  dialog.addEventListener("cancel", event => { event.preventDefault(); if(performance.now()-lastEscape>180)back(); }, { signal });
  dialog.addEventListener("click", event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!button) return;
    if (button.dataset.page) setPage(button.dataset.page as Page);
    if (button.dataset.section) {
      section = button.dataset.section as Section;
      for (const tab of panel.querySelectorAll<HTMLButtonElement>("[data-section]")) {
        tab.setAttribute("aria-pressed", String(tab === button));
      }
      drawFields();
    }
    if(button.dataset.action==="changelog")window.open("/changelog.html","_blank","noopener");
    if(button.dataset.action==="district")openExtra("district");
    if(button.dataset.action==="saves")openExtra("saves");
    if(button.dataset.action==="cancel-binding"){captureBinding=undefined;button.hidden=true;panel.querySelector(".kade-bind-message")!.textContent="Binding unchanged.";panel.querySelector<HTMLButtonElement>(".kade-bind-list button")?.focus();}
    if(button.dataset.action==="reset-bindings"){keys.reset();captureBinding=undefined;drawBindings();resumeKey.textContent=keys.label("pause");refreshHint();panel.querySelector<HTMLButtonElement>("[data-action=reset-bindings]")?.focus();}
    if (button.dataset.action === "resume") togglePause();
    if (button.dataset.action === "title") {
      // Pause already checkpointed the world. Re-enter through the title boot
      // path so the renderer, input handlers and simulation are released.
      location.replace("/?city=1");
      return;
    }
    if (button.dataset.action === "restart") { game.onRestart(); togglePause(); }
    if (button.dataset.action === "reset") {
      resetSettings(settings);
      if(document.fullscreenElement)changeFullscreen(false);
      measuredNote="";
      try{localStorage.removeItem("kade.quality.note");}catch{/* Session only. */}
      commitSettings();
      setPage("settings");
    }
  }, { signal });

  window.addEventListener("keydown", event => {
    if(event.isComposing||event.metaKey)return;
    if(captureBinding){
      if(event.target instanceof HTMLButtonElement&&event.target.dataset.action==="cancel-binding"&&event.code==="Enter"){event.preventDefault();event.target.click();return;}
      event.preventDefault();event.stopImmediatePropagation();
      if(event.code==="Backspace")assignBinding("");
      else if(captureBinding.device==="key")assignBinding(event.code);
      return;
    }
    if(waiting&&!titleSelection&&cover.dataset.phase!=="error"&&!event.repeat&&event.code!=="Tab"&&
      !["Shift","Control","Alt","Meta"].includes(event.key)){
      event.preventDefault();event.stopImmediatePropagation();enterNew();return;
    }
    if(waiting&&titleSelection&&!event.repeat&&(event.code==="Enter"||event.code==="Space")&&
      event.target instanceof HTMLButtonElement&&titleChoices.contains(event.target)){
      event.preventDefault();event.stopImmediatePropagation();event.target.click();return;
    }
    if(!started)return;
    if(keys.matches("pause",event.code)||(paused&&event.code==="Escape")){
      if(event.code==="Escape")lastEscape=performance.now();
      event.preventDefault();event.stopImmediatePropagation();
      if(!event.repeat){if(paused)back();else togglePause();}
      return;
    }
    if(paused){
      if(!event.repeat&&((extra==="district"&&keys.matches("map",event.code))||(extra==="phone"&&keys.matches("phone",event.code)))){
        event.preventDefault();closeExtra();return;
      }
      const target=event.target;
      if(target instanceof HTMLButtonElement&&(event.code==="Enter"||event.code==="Space")){
        event.preventDefault();if(!event.repeat)target.click();return;
      }
      if(target instanceof HTMLElement&&menuNav.contains(target)&&(event.code==="ArrowDown"||event.code==="ArrowUp")){
        event.preventDefault();moveFocus(event.code==="ArrowDown"?1:-1,menuNav);
      }
      return;
    }
    if(event.ctrlKey&&event.code!=="ControlLeft"&&event.code!=="ControlRight"||event.altKey&&event.code!=="AltLeft"&&event.code!=="AltRight")return;
    const code=event.code;
    const action=(["clean","photo","framing","map","phone","wheel"] as const).find(action=>keys.matches(action,code));
    if(wheelOpen && code==="KeyG" && game.weapons?.routeShop){
      event.preventDefault();event.stopImmediatePropagation();
      closeWheel(false);game.weapons.routeShop();return;
    }
    if(!action){
      if(game.weapons&&!event.repeat && !game.isFraming?.() && game.inputContext?.()!=="drive"){
        for(let i=0;i<8;i++){
          const binding=("weapon"+(i+1)) as Action;
          if(keys.matches(binding,code) || (code==="Numpad"+(i+1) && keys.matches(binding,"Digit"+(i+1)))){
            cancelTap();if(wheelOpen)closeWheel(false);
            event.preventDefault();event.stopImmediatePropagation();game.weapons.equip(i);return;
          }
        }
      }
      return;
    }
    if((action==="phone"&&!phone)||(action==="wheel"&&!wheel))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(event.repeat)return;
    if (action === "wheel") startTap(code);
    else runAction(action,"key",code);
  },{capture:true,signal});
  window.addEventListener("keyup",event=>{
    if (wheelTimer && event.code === wheelCode) {
      event.preventDefault();
      cancelTap();
      const w = game.weapons;
      if (!paused && w && game.inputContext?.() !== "drive") w.equip(holster.tap(w.active(),w.items()));
      return;
    }
    if(wheelOpen&&wheelInput==="key"&&event.code===wheelCode){event.preventDefault();closeWheel(true);}
  },{capture:true,signal});
  window.addEventListener("blur",()=>{cancelTap();closeWheel(false,false);},{signal});
  signal.addEventListener("abort",cancelTap,{once:true});
  window.addEventListener("mousedown",event=>{
    if(wheelOpen && document.pointerLockElement && event.button===0){
      event.preventDefault();event.stopImmediatePropagation();keys.clear();closeWheel(true);return;
    }
    if(captureBinding?.device==="key"&&!(event.target instanceof Element&&event.target.closest("[data-action=cancel-binding]"))){event.preventDefault();event.stopImmediatePropagation();assignBinding("Mouse"+event.button);}
    else if(started&&!paused&&!wheelOpen&&(event.target instanceof HTMLCanvasElement||document.pointerLockElement)){
      const code="Mouse"+event.button;
      const action=(["clean","photo","framing","map","phone","wheel","pause"] as const).find(action=>keys.matches(action,code));
      if(action){event.preventDefault();event.stopImmediatePropagation();runAction(action,"key",code);}
    }
  },{capture:true,signal});
  window.addEventListener("mouseup",event=>{if(wheelOpen&&wheelInput==="key"&&wheelCode==="Mouse"+event.button)closeWheel(true);},{signal});
  window.addEventListener("contextmenu",event=>{if(captureBinding||started&&!paused)event.preventDefault();},{signal});
  window.addEventListener("wheel",event=>{
    if(!event.deltaY)return;
    const code=event.deltaY>0?"WheelDown":"WheelUp";
    if(captureBinding?.device==="key"){event.preventDefault();assignBinding(code);return;}
    if(!started||paused||wheelOpen)return;
    const action=(["clean","photo","framing","map","phone","pause"] as const).find(action=>keys.matches(action,code));
    if(action){event.preventDefault();runAction(action,"key",code);return;}
    if(game.weapons&&!game.isFraming?.()&&(keys.matches("nextWeapon",code)||keys.matches("previousWeapon",code))){
      const direction=keys.matches("nextWeapon",code)?1:-1;
      const inventory=game.weapons.items(), index=game.weapons.active();
      for(let i=1;i<=8;i++){
        const next=(index+i*direction+16)%8;
        if(inventory[next]?.available){game.weapons.equip(next);break;}
      }
    }
  },{passive:false,signal});

  function runAction(action:"clean"|"photo"|"framing"|"map"|"phone"|"wheel"|"pause",device:"key"|"pad",code=""){
    if(action==="clean"){clean=!clean;hud.hidden=clean;}
    if(action==="photo")screenshot();
    if(action==="framing"&&!wheelOpen){cancelTap();game.toggleFraming?.();}
    if(action==="map")openExtra("district");
    if(action==="phone"&&phone)openExtra("phone");
    if(action==="wheel"&&(device==="key"||game.inputContext?.()!=="drive"))openWheel(device,code);
    if(action==="pause"){if(paused)back();else togglePause();}
  }

  function adjust(direction: number): void {
    const item = document.activeElement;
    if (item instanceof HTMLInputElement && item.type === "range") {
      if (direction > 0) item.stepUp(); else item.stepDown();
    } else if (item instanceof HTMLSelectElement) {
      item.selectedIndex = Math.max(0, Math.min(item.length - 1, item.selectedIndex + direction));
    } else if (item instanceof HTMLButtonElement && item.dataset.section) {
      const tabs = panel.querySelector(".kade-tabs");
      if (tabs) moveFocus(direction, tabs);
      return;
    } else return;
    item.dispatchEvent(new Event("input", { bubbles: true }));
  }

  let previousPad = 0, repeatAt = 0;
  const gamepadTimer = window.setInterval(() => {
    const pads = navigator.getGamepads?.();
    let pad: Gamepad | null = null;
    for (let i = 0; pads && i < pads.length; i++) if (pads[i]?.connected) { pad = pads[i]; break; }
    keys.pollPad(pad);
    if (!pad) { previousPad=0; if(wheelOpen&&wheelInput==="pad")closeWheel(false,false);return; }
    if(captureBinding?.device==="pad"){
      const index=pad.buttons.findIndex(button=>button.pressed);
      if(!padNeutral){if(index<0&&Math.abs(pad.axes[0])<.35&&Math.abs(pad.axes[1])<.35)padNeutral=true;return;}
      if(index>=0)assignBinding("Pad"+index);
      else if(Math.abs(pad.axes[0])>.65)assignBinding(pad.axes[0]>0?"PadRight":"PadLeft");
      else if(Math.abs(pad.axes[1])>.65)assignBinding(pad.axes[1]>0?"PadDown":"PadUp");
      return;
    }
    if(wheelOpen&&wheelInput==="pad"){
      if(!keys.bind("wheel"))closeWheel(true);
      else wheel?.stick(pad.axes[2]??0,-(pad.axes[3]??0));
      return;
    }
    const pressed = (button: number) => pad.buttons[button]?.pressed;
    const bits = Number(pressed(0)) | (Number(pressed(1)) << 1) | (Number(pressed(9)) << 2)
      | (Number(pressed(12) || pad.axes[1] < -.6) << 3) | (Number(pressed(13) || pad.axes[1] > .6) << 4)
      | (Number(pressed(14) || pad.axes[0] < -.6) << 5) | (Number(pressed(15) || pad.axes[0] > .6) << 6) | (Number(pressed(5)) << 7);
    const edge = bits & ~previousPad;
    previousPad = bits;
    // Standard Gamepad API input does not grant browser audio or pointer-lock activation.
    if (!started) return;
    if(keys.pressed("pause","pad")){runAction("pause","pad");return;}
    if(!paused){
      for(const action of ["map","phone","photo","framing","clean","wheel"] as const){
        if(keys.pressed(action,"pad")){runAction(action,"pad");return;}
      }
      return;
    }
    if (edge & 2) { back(); return; }
    if ((edge & 128) && extra==="district") {moveFocus(1);return;}
    if (edge & 1) {
      const active = document.activeElement;
      if(active instanceof SVGElement&&extra==="district")active.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
      else if (active instanceof HTMLElement && active.matches("button,a,summary,input[type=checkbox]")) active.click();
      return;
    }
    const directions = bits & 120;
    const now = performance.now();
    if (!directions || (!(edge & 120) && now < repeatAt)) return;
    repeatAt = now + (edge & 120 ? 310 : 105);
    if(extra==="district"&&document.activeElement instanceof SVGElement){
      const key=directions&8?"ArrowUp":directions&16?"ArrowDown":directions&32?"ArrowLeft":"ArrowRight";
      document.activeElement.dispatchEvent(new KeyboardEvent("keydown",{key,bubbles:true}));return;
    }
    if (directions & 8) moveFocus(-1);
    else if (directions & 16) moveFocus(1);
    else adjust(directions & 32 ? -1 : 1);
  }, 50);

  function progress(part: number, message: string): void {
    if (cover.dataset.phase !== "loading") return;
    const next = Number.isFinite(part) ? Math.max(lastProgress, Math.min(1, part)) : lastProgress;
    lastProgress = next;
    const value = String(Math.floor(next * 100));
    if (doing.textContent !== message) doing.textContent = message;
    percent.textContent = value + "%";
    line.setAttribute("aria-valuenow", value);
    bar.style.transform = `scaleX(${next})`;
  }

  applyLocal();
  game.apply(settings);
  let readySetup:Promise<void>|undefined;
  async function reveal(){
    if(game.measureQuality&&supported.has("quality")&&!measuredNote&&settings.quality==="Auto"){
      progress(.97,"Measuring picture performance");
      try{
        let timer=0;
        const deadline=new Promise<undefined>(resolve=>{timer=window.setTimeout(resolve,3500);});
        const sample=await Promise.race([game.measureQuality(),deadline]).finally(()=>clearTimeout(timer));
        const selected=sample&&recommendQuality(sample);
        if(sample&&selected&&settings.quality==="Auto"){
          // A benchmark may recommend a preset, but only player input chooses one.
          measuredNote=`${selected} recommended from ${Math.round(sample.fps)} fps over ${sample.sampleCount} sample frames.`;
          try{localStorage.setItem("kade.quality.note",measuredNote);}catch{/* Session only. */}
          if(page==="settings") refreshFields();
        }
      }catch{/* Keep automatic defaults if the benchmark fails. */}
    }
    if(save){
      try{const list=await save.list();titleSlot=list.filter(item=>item.status==="ready").sort((a,b)=>(b.savedAt??0)-(a.savedAt??0))[0]?.slot;}
      catch{/* New game remains available if storage is unavailable. */}
    }
    if(signal.aborted||cover.dataset.phase==="error")return;
    progress(1,"District ready");cover.dataset.phase="ready";waiting=true;
    loadingProgress.hidden=true;
    titleSelection=!!save;
    if(titleSelection){titleChoices.hidden=false;continueButton.disabled=titleSlot===undefined;(continueButton.disabled?newButton:continueButton).focus({preventScroll:true});}
    else if(cover.dataset.played) begin();
    else{enter.hidden=false;enter.focus({preventScroll:true});}
  }
  return {
    progress,
    ready() {
      if (readyPromise) return readyPromise;
      readyPromise = new Promise<void>(resolve => { finishReady = resolve; });
      if (cover.dataset.phase === "error") return readyPromise;
      readySetup??=reveal();
      return readyPromise;
    },
    fail(message) {
      if (started) return;
      waiting = false;

      cover.dataset.phase = "error";
      doing.textContent = message;
      loadingProgress.hidden = false;
      enter.hidden = true;titleChoices.hidden=true;
      retry.hidden = false;
    },
    keys,
    save,
    async autosave(){if(save&&game.saving?.autosave!==false&&settings.autosave)await save.save(slots[0]);},
    district(data){district.data(data);supported.add("routeColour");},
    shop(state){if(shop)openExtra("shop",state);},
    outcome(kind,resume,cause){
      if(!started)return;
      outcomeResume=resume;
      resultView.querySelector("h2")!.textContent = kind === "arrested" ? "Arrested" : "Killed";
      resultView.querySelector("p")!.textContent = kind === "arrested" ? "Release point · Harbor Police" : cause ?? "";
      proceed.firstChild!.textContent = kind === "arrested" ? "Leave station " : "Continue ";
      openExtra("defeat");
    },
    hint(value,action) {
      if (value === lastHint&&action===hintAction) return;
      lastHint = value;hintAction=action;
      refreshHint();
      context.classList.toggle("is-visible", !!value);
    },
    frame(state) {
      if (!started) return;
      if (cameraMode !== state.cameraMode) {
        cameraMode = state.cameraMode;
        hud.dataset.camera = cameraMode ?? "";
        cameraGuide.hidden = !cameraMode;
        const label = (action: Action) => {
          const key = keys.label(action), pad = keys.label(action,"pad");
          if (key === "Unbound") return pad === "Unbound" ? "" : "Pad " + pad;
          return pad === "Unbound" ? key : key + " / Pad " + pad;
        };
        cameraGuide.textContent = cameraMode === "drive" ? label("driveCinema") + "  Return to driving view" :
          cameraMode === "frame" ? [
            [label("framing"), "Exit framing"],
            [(["forward","left","backward","right"] as const).map(action => keys.label(action)).join(" ") + " / left stick", "Move"],
            ["Mouse / right stick", "Look"],
            [label("photo"), "Screenshot"],
          ].filter(([key]) => key).map(([key, action]) => key + "  " + action).join(" · ") : "";
      }
      if(destination!==state.destination) {
        destination=state.destination;
        district.mission(destination,destination?.shop==="hardware");
        mapUntil=performance.now()+4500;
      }
      district.refresh(state);
      if (paused || clean) return;
      if(wheelOpen&&wheelInput==="pad"){const axis=keys.axis();wheel?.stick(axis.lookX,-axis.lookY);}
      if (direction !== state.threat) {
        direction=state.threat;
        bearing.hidden=direction===undefined;
        if(direction!==undefined) bearing.style.transform="rotate("+direction+"deg)";
      }
      const mode=wheelOpen?"":state.sight??"";
      if(sight.dataset.mode!==mode)sight.dataset.mode=mode;
      if (lastSightGap !== state.sightGap) {
        lastSightGap = state.sightGap;
        sight.style.setProperty("--gap", (lastSightGap ?? .5) + "vh");
      }
      const hp=state.health, ar=state.armour, stamina=state.stamina;
      vitals.hidden=!settings.hudVitals||(hp===undefined&&ar===undefined&&stamina===undefined);
      if(!vitals.hidden){
        for(let i=0;i<3;i++){
          const value=i===0?hp:i===1?ar:stamina;
          meters[i].parentElement!.hidden=value===undefined;
          if(value!==undefined&&meters[i].value!==value)meters[i].value=value;
        }
      }
      if(state.money!==lastCash)cashUntil=performance.now()+3100;
      cash.hidden=!settings.hudMoney||state.money===undefined||performance.now()>cashUntil;
      ammo.hidden=!settings.hudAmmo||state.ammunition===undefined;
      pursuit.hidden=!settings.hudWanted||(!state.wanted && !state.escaped);
      ledger.hidden=cash.hidden&&pursuit.hidden;
      if(state.money!==lastCash){lastCash=state.money;if(lastCash!==undefined)cash.textContent=moneyLabel(lastCash);}
      if(state.ammunition!==lastAmmo||state.reserve!==lastReserve){
        lastAmmo=state.ammunition;lastReserve=state.reserve;
        if(lastAmmo!==undefined){
          loaded.textContent=String(lastAmmo);
          reserve.textContent="/"+(lastReserve??0);
        }
      }
      if(!ammo.hidden){
        if(lastWeapon!==state.weapon)ammo.dataset.weapon=lastWeapon=state.weapon??"";
        const label=state.reloading?"Reloading":state.ammunition===0?(state.reserve?"Reload":"Empty"):"";
        if(status.textContent!==label)status.textContent=label;
      }
      const pursuitMode = state.escaped ? "Escaped" : state.pursuitMode ?? "Pursuit";
      if(state.wanted!==lastWanted || pursuit.dataset.mode!==pursuitMode){
        lastWanted=state.wanted;
        pursuit.dataset.mode=pursuitMode;
        pursuit.firstElementChild!.textContent=pursuitMode;
        if(lastWanted){
          pursuit.setAttribute("aria-label", pursuitMode+" level "+lastWanted+" of 5");
          for(let i=1;i<=5;i++){
            pursuit.children[i].classList.toggle("lit",i<=lastWanted);
          }
        }
        else pursuit.setAttribute("aria-label", pursuitMode);
      }
      if (lastSearchSeconds !== state.searchSeconds) {
        lastSearchSeconds = state.searchSeconds;
        pursuit.lastElementChild!.textContent = lastSearchSeconds === undefined ? "" : lastSearchSeconds + " s";
      }
      const now = performance.now();
      if (state.street !== undefined && state.street !== lastStreet) {
        lastStreet = state.street;
        locationLabel.textContent = lastStreet;
        streetUntil = lastStreet ? now + 3700 : 0;
      }
      locationLabel.classList.toggle("is-visible", settings.hudStreet && now < streetUntil);
      if (now - lastMap >= 100) {
        lastMap = now;
        if (Math.abs(state.x - lastX) > .15 || Math.abs(state.z - lastZ) > .15 || Math.abs(state.heading - lastHeading) > .08) {
          lastX = state.x; lastZ = state.z; lastHeading = state.heading;
          mapUntil = now + 4500;
        }
        const activeRoute=district.route;
        nav.classList.toggle("is-idle", !state.wanted && now >= mapUntil && !activeRoute.length);
        if (settings.hudMap&&(now<mapUntil||activeRoute.length||state.wanted)) map(state,activeRoute,routeColours[settings.routeColour]);
      }
      speed.hidden = !settings.hudSpeed || state.speedKmh === undefined;
      if (state.speedKmh !== undefined) {
        const next = limitNumber(Math.abs(state.speedKmh));
        if (next !== lastSpeed) { lastSpeed = next; speedNumber.textContent = speedText[next]; }
        if (state.gear !== lastGear) {
          lastGear = state.gear;
          gear.textContent = state.gear === undefined ? "" : String(state.gear);
        }
      }
      const task=state.objective??"";
      if (objective.textContent!==task) objective.textContent=task;
      objective.hidden=!settings.hudHints||!task;
      const subtitle = state.subtitle ?? "";
      if (subtitle !== lastSubtitle) { lastSubtitle = subtitle; subtitles.textContent = subtitle; }
      subtitles.hidden = !settings.subtitles || !subtitle;
      fps.hidden = !settings.showFps || state.fps === undefined;
      if (settings.showFps && state.fps !== undefined) {
        const next = limitNumber(state.fps);
        if (next !== lastFps) { lastFps = next; fps.textContent = fpsText[next]; }
      }
    },
    get paused() { return paused || !started; },
    get started() { return started; },
    settings,
    dispose() {

      clearInterval(gamepadTimer);clearTimeout(saveSignTimer);
      wheel?.element.remove();saveSign.remove();titleChoices.remove();
      if(wheelOpen)closeWheel(false,false);
      events.abort();
      district.dispose();
      dialog.remove();
      hud.remove();
      document.body.classList.remove("kade-ui");
    },
  };
}
