// @ts-nocheck
// For photographs only (?capture), copied from lab/present-proof.ts: headless Chrome can save a blank WebGPU
// screen, so the finished picture is read back and drawn on an ordinary canvas. Normal play never comes here.
import { RenderTarget, Vector2 } from "three/webgpu";

export function presenter(renderer) {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d", { alpha: false });
  renderer.domElement.style.display = "none";
  const size = new Vector2(), target = new RenderTarget(1, 1, { depthBuffer: false });
  let pending = null;
  return {
    canvas,
    get ready() { return pending === null; },
    render(pipeline) {
      if (pending) return pending.then(() => this.render(pipeline));
      renderer.getDrawingBufferSize(size);
      const width = size.x, height = size.y;
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; target.setSize(width, height); }
      renderer.setRenderTarget(target);
      renderer.info.reset();
      pipeline.render();
      renderer.setRenderTarget(null);
      pending = renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height)
        .then((bytes) => context.putImageData(new ImageData(new Uint8ClampedArray(bytes.buffer, 0, width * height * 4), width, height), 0, 0))
        .catch((error) => console.warn("Readback failed", error))
        .finally(() => { pending = null; });
      return pending;
    },
  };
}
/** A plain device: three's own request, with every feature, fails in this headless Chrome. */
export async function captureDevice() {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) return undefined;
  const requiredFeatures = ["float32-filterable", "depth32float-stencil8"].filter((f) => adapter.features.has(f));
  return adapter.requestDevice({ requiredFeatures });
}
