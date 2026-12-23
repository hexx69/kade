import { unpackPoses } from "./pose-library.ts";

export async function loadPoses(url: string): Promise<ReturnType<typeof unpackPoses>> {
  let worker: Worker;
  try {
    worker = new Worker(new URL("./pose-worker.ts", import.meta.url), { type: "module" });
  } catch {
    const response = await fetch(url);
    if (!response.ok) throw Error("Pose library unavailable");
    return unpackPoses(await response.arrayBuffer());
  }

  return new Promise((resolve, reject) => {
    const stop = () => {
      worker.terminate();
      removeEventListener("pagehide", abort);
    };
    const abort = (event: PageTransitionEvent) => {
      if (event.persisted) return;
      stop();
      reject(new DOMException("Page closed", "AbortError"));
    };
    addEventListener("pagehide", abort);
    worker.onmessage = ({ data }) => {
      stop();
      if (data.error) reject(new Error(data.error));
      else resolve(data.library);
    };
    worker.onerror = event => {
      stop();
      reject(new Error(event.message || "Pose worker unavailable"));
    };
    worker.onmessageerror = () => {
      stop();
      reject(new Error("Could not receive pose library"));
    };
    worker.postMessage(url);
  });
}
