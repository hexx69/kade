// @ts-nocheck
import { RenderTarget, Vector2 } from "three/webgpu";

// Headless Chromium can return blank swap-chain screenshots. Proof captures
// present the same GPU print pass through readback instead.
export async function proofDevice(powerPreference) {
  try {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference });
    if (!adapter) return undefined;
    const requiredFeatures = ["float32-filterable", "depth32float-stencil8"]
      .filter(feature => adapter.features.has(feature));
    const device = await adapter.requestDevice({ requiredFeatures });
    return { adapter, device };
  } catch (error) {
    console.warn("Core WebGPU device unavailable", error);
    return undefined;
  }
}

export function proofPresenter(renderer) {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { alpha: false });
  renderer.domElement.style.display = "none";
  document.body.append(canvas);
  const size = new Vector2();
  const target = new RenderTarget(1, 1, { depthBuffer: false });
  let pending = false;

  function render(pipeline) {
    if (pending) return false;
    renderer.getDrawingBufferSize(size);
    const width = size.x, height = size.y;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = "100vw";
      canvas.style.height = "100vh";
      target.setSize(width, height);
    }
    renderer.setRenderTarget(target);
    renderer.info.reset();
    pipeline.render();
    renderer.setRenderTarget(null);
    pending = true;
    renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height).then(bytes => {
      if (bytes) context.putImageData(new ImageData(new Uint8ClampedArray(bytes), width, height), 0, 0);
    }).catch(error => console.warn("Ink proof readback failed", error)).finally(() => { pending = false; });
    return true;
  }

  return { canvas, render };
}
