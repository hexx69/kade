export function clipLoader(
  decode: (bytes: ArrayBuffer) => Promise<AudioBuffer>,
  request: typeof fetch = fetch,
) {
  const clips = new Map<string, Promise<AudioBuffer | undefined>>();
  return (url: string) => {
    const pending = clips.get(url);
    if (pending) return pending;
    const clip = Promise.resolve().then(() => request(url))
      .then(response => response.ok ? response.arrayBuffer() : undefined)
      .then(bytes => bytes ? decode(bytes) : undefined)
      .catch(() => undefined);
    clips.set(url, clip);
    return clip;
  };
}
