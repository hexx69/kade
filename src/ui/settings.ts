export const quality = ["Low", "Medium", "High", "Ultra", "Auto"] as const;
export type Quality = typeof quality[number];
export type FrameTarget = 30 | 60 | 120;

export interface Settings {
  quality: Quality;
  artStyle: "Original" | "Illustrated";
  display: "Window" | "Fullscreen";
  aspect: "Native" | "16:9" | "21:9";
  textures: number;
  shadowSoftness: number;
  water: number;
  grass: number;
  particles: number;
  postEffects: number;
  antialiasing: "Off" | "Temporal";
  variety: number;
  footFov: number;
  drivingFov: number;
  drivingCameraDistance: number;
  vibration: boolean;
  hudMap: boolean;
  hudSpeed: boolean;
  hudVitals: boolean;
  hudWanted: boolean;
  hudMoney: boolean;
  hudAmmo: boolean;
  hudHints: boolean;
  hudStreet: boolean;
  routeColour: "Amber" | "Blue" | "White";
  colourVision: "Standard" | "Red-green" | "Blue-yellow" | "High contrast";
  subtitleSize: "Small" | "Normal" | "Large";
  autosave: boolean;
  renderScale: number;
  autoSharpness: boolean;
  targetFps: FrameTarget;
  shadows: number;
  reflections: number;
  ambientShade: number;
  viewDistance: number;
  people: number;
  traffic: number;
  fov: number;
  cameraDistance: number;
  sensitivity: number;
  invert: boolean;
  motion: boolean;
  brightness: number;
  master: number;
  voices: number;
  engine: number;
  city: number;
  music: number;
  subtitles: boolean;
  showFps: boolean;
  timeOfDay: number;
  timeSpeed: number;
  weather: "Fair" | "Overcast" | "Damp";
}

const high = { renderScale: 100, autoSharpness: true, shadows: 2, reflections: 2,
  ambientShade: 2, viewDistance: 900, people: 100, traffic: 100,
  textures:2, shadowSoftness:2, water:2, grass:2, particles:2, postEffects:2, antialiasing:"Temporal" as const, variety:100 };

export const presets = {
  Low: { renderScale: 65, autoSharpness: false, shadows: 0, reflections: 0, ambientShade: 0, viewDistance: 450, people: 30, traffic: 30, textures:1, shadowSoftness:0, water:1, grass:0, particles:1, postEffects:0, antialiasing:"Off", variety:35 },
  Medium: { renderScale: 85, autoSharpness: false, shadows: 1, reflections: 1, ambientShade: 1, viewDistance: 650, people: 60, traffic: 60, textures:1, shadowSoftness:1, water:1, grass:1, particles:1, postEffects:1, antialiasing:"Temporal", variety:65 },
  High: { ...high, autoSharpness: false },
  Ultra: { renderScale: 150, autoSharpness: false, shadows: 3, reflections: 3, ambientShade: 3, viewDistance: 1500, people: 150, traffic: 150, textures:3, shadowSoftness:3, water:3, grass:3, particles:3, postEffects:3, antialiasing:"Temporal", variety:100 },
  Auto: high,
} satisfies Record<Quality, Partial<Settings>>;

const defaults: Readonly<Settings> = {
  display:"Window", aspect:"Native", artStyle:"Illustrated", footFov:62, drivingFov:62,
  drivingCameraDistance:100, vibration:true, hudMap:true, hudSpeed:true, hudVitals:true,
  hudWanted:true, hudMoney:true, hudAmmo:true, hudHints:true, hudStreet:true,
  routeColour:"Amber", colourVision:"Standard", subtitleSize:"Normal", autosave:true,
  ...high, quality: "Auto", targetFps: 60, fov: 62, cameraDistance: 100,
  sensitivity: 100, invert: false, motion: true, brightness: 100, master: 85,
  voices: 100, engine: 85, city: 75, music: 65, subtitles: true, showFps: false,
  timeOfDay: 17.6, timeSpeed: 60, weather: "Fair",
};

type Value = Settings[keyof Settings];
type Cost = "Light" | "Medium" | "Heavy";
export type Section = "Display" | "Picture" | "City" | "Camera" | "Audio" | "Access";
type Option = readonly [Value, string];
export interface SettingField {
  key: keyof Settings;
  label: string;
  description: string;
  options?: readonly Option[];
  range?: readonly [number, number, number];
  unit?: string;
  costAt?: readonly [number, number];
}

const levels = [[0, "Off"], [1, "Low"], [2, "High"], [3, "Ultra"]] as const;
const toggle = [[true, "On"], [false, "Off"]] as const;
export const fields: Record<Section, readonly SettingField[]> = {
  Display: [
    {key:"display",label:"Screen mode",description:"Fill the display or return to the browser window.",options:[["Window","Window"],["Fullscreen","Fullscreen"]]},
    {key:"aspect",label:"Aspect ratio",description:"Set the shape of the rendered picture.",options:[["Native","Native"],["16:9","16:9"],["21:9","21:9"]]},
  ],
  Picture: [
    { key: "quality", label: "Quality preset", description: "Set picture and city detail together.", options: quality.map(value => [value, value]) },
    { key: "artStyle", label: "Art style", description: "Choose the material and lighting style for the city.", options: [["Original", "Original"], ["Illustrated", "Illustrated"]] },
    { key: "renderScale", label: "Sharpness", description: "Image size relative to the window. Automatic uses this as its ceiling.", range: [60, 200, 5], unit: "%", costAt: [85, 120] },
    { key: "autoSharpness", label: "Automatic sharpness", description: "Lower image size when frames arrive late.", options: toggle },
    { key: "targetFps", label: "Frame target", description: "Frame rate to aim for with automatic sharpness.", options: [[30, "30 fps"], [60, "60 fps"], [120, "120 fps"]], costAt: [60, 120] },
    { key: "shadows", label: "Shadows", description: "Detail and reach of cast shadows.", options: levels, costAt: [1, 3] },
    { key: "ambientShade", label: "Ambient shade", description: "Darken corners and the ground under objects.", options: levels, costAt: [1, 3] },
    { key:"textures",label:"Textures",description:"Surface detail and texture memory.",options:levels,costAt:[1,3] },
    { key:"shadowSoftness",label:"Shadow softness",description:"Smoothing at the edges of shadows.",options:levels,costAt:[1,3] },
    { key:"water",label:"Water",description:"Water shading and surface detail.",options:levels,costAt:[1,3] },
    { key:"grass",label:"Grass",description:"Vegetation detail and density.",options:levels,costAt:[1,3] },
    { key:"particles",label:"Particles",description:"Detail in rain, dust and other effects.",options:levels,costAt:[1,3] },
    { key:"postEffects",label:"Post effects",description:"Finish the picture with glare and lens effects.",options:levels,costAt:[1,3] },
    { key:"antialiasing",label:"Edge smoothing",description:"Reduce flickering on moving edges.",options:[["Off","Off"],["Temporal","Temporal"]] },
    { key: "brightness", label: "Brightness", description: "Lighten or darken the game picture.", range: [65, 150, 5], unit: "%" },
  ],
  City: [
    { key: "viewDistance", label: "View distance", description: "How far the city draws in detail.", range: [250, 1500, 50], unit: " m", costAt: [600, 1050] },
    { key: "people", label: "People", description: "Number of pedestrians on the street.", range: [0, 150, 5], unit: "%", costAt: [60, 110] },
    { key: "traffic", label: "Traffic", description: "Number of cars on the road.", range: [0, 150, 5], unit: "%", costAt: [60, 110] },
    { key:"variety",label:"Population variety",description:"Number of distinct pedestrian and vehicle models.",range:[25,100,5],unit:"%",costAt:[55,90] },
    { key: "timeOfDay", label: "Time of day", description: "Set the city clock using 24-hour time.", range: [0, 23.9, .1] },
    { key: "weather", label: "Weather", description: "Change cloud cover and street dampness.", options: [["Fair", "Fair"], ["Overcast", "Overcast"], ["Damp", "Damp"]] },
    { key: "timeSpeed", label: "Speed of time", description: "In-game seconds per real second. Zero holds the clock.", range: [0, 240, 5], unit: "×" },
  ],
  Camera: [
    { key: "fov", label: "Field of view", description: "How wide the camera sees.", range: [45, 100, 1], unit: "°", costAt: [80, 96] },
    { key:"footFov",label:"On-foot field of view",description:"Viewing angle while walking.",range:[45,100,1],unit:"°",costAt:[80,96] },
    { key:"drivingFov",label:"Driving field of view",description:"Viewing angle behind the wheel.",range:[45,100,1],unit:"°",costAt:[80,96] },
    { key:"drivingCameraDistance",label:"Driving camera distance",description:"How closely the camera follows the car.",range:[65,165,5],unit:"%" },
    { key: "cameraDistance", label: "Camera distance", description: "How far the camera follows you.", range: [65, 165, 5], unit: "%" },
    { key: "sensitivity", label: "Mouse sensitivity", description: "How far the camera turns with mouse movement.", range: [25, 250, 5], unit: "%" },
    { key: "invert", label: "Invert vertical look", description: "Reverse up and down mouse movement.", options: toggle },
    { key: "motion", label: "Camera sway", description: "Allow the camera to sway as you move.", options: toggle },
  ],
  Audio: [
    { key: "master", label: "Master volume", description: "Overall game sound.", range: [0, 100, 1], unit: "%" },
    { key: "voices", label: "Voices", description: "Dialogue and people nearby.", range: [0, 100, 1], unit: "%" },
    { key: "engine", label: "Engine", description: "Engine and drivetrain sound.", range: [0, 100, 1], unit: "%" },
    { key: "city", label: "City", description: "Street, weather and waterfront ambience.", range: [0, 100, 1], unit: "%" },
    { key: "music", label: "Music", description: "Music and radio volume.", range: [0, 100, 1], unit: "%" },
  ],
  Access: [
    { key: "subtitles", label: "Subtitles", description: "Show spoken dialogue as text.", options: toggle },
    { key:"subtitleSize",label:"Subtitle size",description:"Size of dialogue text.",options:[["Small","Small"],["Normal","Normal"],["Large","Large"]] },
    { key:"vibration",label:"Controller vibration",description:"Allow controller feedback.",options:toggle },
    { key:"colourVision",label:"Colour vision",description:"Adjust HUD colours. Labels remain visible in every mode.",options:[["Standard","Standard"],["Red-green","Red-green"],["Blue-yellow","Blue-yellow"],["High contrast","High contrast"]] },
    { key:"routeColour",label:"Map route colour",description:"Pick a route colour for visibility.",options:[["Amber","Amber"],["Blue","Blue"],["White","White"]] },
    { key:"hudMap",label:"Minimap",description:"Show the local street map.",options:toggle },
    { key:"hudSpeed",label:"Speed and gear",description:"Show driving instruments.",options:toggle },
    { key:"hudVitals",label:"Vitals",description:"Show health, armour and stamina.",options:toggle },
    { key:"hudWanted",label:"Pursuit",description:"Show pursuit level.",options:toggle },
    { key:"hudMoney",label:"Cash",description:"Show your balance.",options:toggle },
    { key:"hudAmmo",label:"Ammunition",description:"Show loaded and reserve ammunition.",options:toggle },
    { key:"hudHints",label:"Interaction prompts",description:"Show nearby actions and their bindings.",options:toggle },
    { key:"hudStreet",label:"Street names",description:"Show the street as you enter it.",options:toggle },
    { key:"autosave",label:"Autosave",description:"Save at safe world checkpoints.",options:toggle },
    { key: "showFps", label: "Show frame rate", description: "Display frames per second in the corner.", options: toggle },
  ],
};

const storageKey = "kade.settings.v1";
export function loadSettings(): Settings {
  const settings = { ...defaults };
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    if (!stored || typeof stored !== "object") return settings;
    for (const group of Object.values(fields)) for (const field of group) {
      const value: unknown = stored[field.key];
      if (field.options?.some(([option]) => option === value)) {
        Object.assign(settings, { [field.key]: value });
      } else if (field.range && typeof value === "number" && Number.isFinite(value)) {
        const [min, max, step] = field.range;
        const clamped = Math.min(max, Math.max(min, value));
        Object.assign(settings, { [field.key]: +(min + Math.round((clamped - min) / step) * step).toFixed(2) });
      }
    }
  } catch { /* Storage can be blocked or contain data from a previous version. */ }
  return settings;
}

export function saveSettings(settings: Settings): void {
  try { localStorage.setItem(storageKey, JSON.stringify(settings)); } catch { /* Keep session values. */ }
}

export function resetSettings(settings: Settings): void {
  Object.assign(settings, defaults);
}

export function cost(field: SettingField, settings: Settings): Cost {
  if (field.key === "quality") {
    if (settings.quality === "Ultra") return "Heavy";
    if (settings.quality === "Low") return "Light";
    return "Medium";
  }
  if (!field.costAt) return "Light";
  const value = Number(settings[field.key]);
  return value >= field.costAt[1] ? "Heavy" : value >= field.costAt[0] ? "Medium" : "Light";
}

export function format(field: SettingField, value: number): string {
  if (field.key === "timeOfDay") {
    const minutes = Math.round(value * 60);
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  }
  return `${value}${field.unit ?? ""}`;
}

export interface QualityMeasurement { fps: number; sampleCount: number }
export function recommendQuality(sample: QualityMeasurement): Exclude<Quality,"Auto"> | undefined {
  if (sample.sampleCount < 20 || !Number.isFinite(sample.fps) || sample.fps <= 0) return;
  return sample.fps >= 110 ? "Ultra" : sample.fps >= 65 ? "High" : sample.fps >= 42 ? "Medium" : "Low";
}
export const localSettings: readonly (keyof Settings)[] = [
  "display","subtitles","subtitleSize","colourVision","hudMap","hudSpeed","hudHints","hudStreet","showFps",
];

/** The existing world adapter applies these before it opts into per-setting flags. */
export const legacyWorldSettings: readonly (keyof Settings)[] = [
  "quality","artStyle","renderScale","autoSharpness","targetFps","shadows","ambientShade","viewDistance","reflections",
  "people","traffic","fov","cameraDistance","drivingCameraDistance","sensitivity","invert","motion","brightness",
  "master","voices","engine","city","timeOfDay","timeSpeed","weather",
];
