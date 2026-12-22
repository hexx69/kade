// Device setup. Optional features are used only when the adapter offers them; limits stay at the defaults.

export interface Gpu {
  adapter: GPUAdapter;
  device: GPUDevice;
  context: GPUCanvasContext;
  format: GPUTextureFormat;
  timestamps: boolean;
  indirectFirstInstance: boolean;
  adapterName: string;
}

export class FatalError extends Error {}

let reportShaders=false;
export function reportCompiledShaders():void { reportShaders=true; }

export async function initGpu(
  canvas: OffscreenCanvas,
  report: (message: string, fatal: boolean) => void,
): Promise<Gpu> {
  const nav = (self as unknown as { navigator?: Navigator }).navigator;
  if (!nav || !nav.gpu) {
    throw new FatalError("WebGPU is not available in this browser (navigator.gpu is missing). Use a current Chrome, Edge or Safari.");
  }
  const adapter = await nav.gpu.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) {
    throw new FatalError("No suitable GPU adapter was found. WebGPU may be disabled or blocklisted on this machine.");
  }
  const wanted: GPUFeatureName[] = ["timestamp-query", "indirect-first-instance", "texture-compression-bc"];
  const requiredFeatures = wanted.filter((f) => adapter.features.has(f));
  let device: GPUDevice;
  try {
    device = await adapter.requestDevice({ requiredFeatures, label: "kade" });
  } catch (e) {
    throw new FatalError("Could not create a WebGPU device: " + String(e));
  }
  device.lost.then((info) => {
    report(`GPU device lost (${info.reason}): ${info.message}`, true);
  });
  device.addEventListener("uncapturederror", (ev) => {
    const msg = (ev as GPUUncapturedErrorEvent).error.message;
    console.error("[webgpu]", msg);
    report("WebGPU validation error: " + msg, false);
  });
  const context = canvas.getContext("webgpu");
  if (!context) throw new FatalError("Could not get a WebGPU context from the canvas.");
  const format = nav.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });
  const info = adapter.info;
  return {
    adapter, device, context, format,
    timestamps: requiredFeatures.includes("timestamp-query"),
    indirectFirstInstance: requiredFeatures.includes("indirect-first-instance"),
    adapterName: `${info?.vendor ?? ""} ${info?.architecture ?? ""} ${info?.description ?? ""}`.trim(),
  };
}

/** Compiles a WGSL module and reports every message with the offending source line. Throws on errors. */
export async function compile(device: GPUDevice, label: string, code: string): Promise<GPUShaderModule> {
  const module = device.createShaderModule({ label, code });
  const info = await module.getCompilationInfo();
  let errors = 0;
  const lines = code.split("\n");
  for (const m of info.messages) {
    const text = `${label}:${m.lineNum}:${m.linePos} ${m.type}: ${m.message}\n    ${lines[m.lineNum - 1] ?? ""}`;
    if (m.type === "error") { errors++; console.error(text); } else console.warn(text);
  }
  if (errors) throw new FatalError(`Shader ${label} failed to compile (${errors} errors); see console.`);
  if (reportShaders) console.info("Compiled shader", label);
  return module;
}
