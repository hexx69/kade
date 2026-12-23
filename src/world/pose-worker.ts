import { unpackPoses } from "./pose-library.ts";

self.onmessage = async ({ data: url }: MessageEvent<string>) => {
  if (typeof url !== "string") return;
  try {
    const response = await fetch(url);
    if (!response.ok) throw Error("Pose library unavailable");
    const bytes = await response.arrayBuffer();
    self.postMessage({ library: unpackPoses(bytes) }, { transfer: [bytes] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
