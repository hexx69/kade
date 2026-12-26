import type { Loading } from "../loading.ts";

function contentLength(response: Response): number | null {
  // Fetch delivers decoded bytes. A compressed response's length describes the wire bytes.
  const encoding = response.headers.get("content-encoding");
  if (encoding && encoding.toLowerCase() !== "identity") return null;
  const header = response.headers.get("content-length");
  if (!header || !/^\d+$/.test(header)) return null;
  const length = Number(header);
  return Number.isSafeInteger(length) ? length : null;
}

async function readAsset(url: string, signal: AbortSignal, report: Loading["assets"]) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  let total = contentLength(response);
  let got = 0;
  report(got, total);
  const reader = response.body?.getReader();
  if (!reader) {
    report(0, total === 0 ? 0 : null);
    return new ArrayBuffer(0);
  }

  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.byteLength;
    if (total !== null && got > total) total = null;
    // Confirm the end of the body before showing a completed transfer.
    if (got !== total) report(got, total);
  }
  report(got, got === total ? total : null);

  const first = parts[0];
  if (parts.length === 1 && first.byteOffset === 0 && first.byteLength === first.buffer.byteLength) {
    return first.buffer;
  }
  const bytes = new Uint8Array(got);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  return bytes.buffer;
}

// Keep each request's byte count so a network retry replaces its partial transfer.
export async function fetchAll(urls: Record<string, string>, progress: Loading["assets"]) {
  const controller = new AbortController();
  const entries = Object.entries(urls);
  const sizes = entries.map(() => ({ got: 0, total: null as number | null }));
  progress(0, null);
  try {
    const files = await Promise.all(entries.map(async ([name, url], i) => {
      const report: Loading["assets"] = (got, total) => {
        if (controller.signal.aborted) return;
        sizes[i] = { got, total };
        const received = sizes.reduce((sum, size) => sum + size.got, 0);
        const expected = sizes.every((size) => size.total !== null)
          ? sizes.reduce((sum, size) => sum + (size.total ?? 0), 0)
          : null;
        progress(received, expected);
      };
      try {
        let bytes: ArrayBuffer;
        try {
          bytes = await readAsset(url, controller.signal, report);
        } catch (error) {
          if (!(error instanceof TypeError) || controller.signal.aborted) throw error;
          // Chrome can abort requests while its network interfaces are changing.
          report(0, null);
          await new Promise<void>((resolve) => setTimeout(resolve, 250));
          bytes = await readAsset(url, controller.signal, report);
        }
        return [name, bytes] as const;
      } catch (error) {
        throw new Error(`Could not load ${name} (${url}): ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      }
    }));
    return Object.fromEntries(files);
  } catch (error) {
    controller.abort();
    throw error;
  }
}
