// Every file the drawing needs, fetched together so that the loader can say how far it is.
export async function fetchAll(urls: Record<string, string>, progress: (got: number, total: number) => void) {
  let got = 0, total = 0;
  const entries = Object.entries(urls);
  const responses = await Promise.all(entries.map(async ([, url]) => {
    const response = await fetch(url);
    if (!response.ok) throw Error(`${response.status} for ${url}`);
    total += Number(response.headers.get("content-length")) || 0;
    return response;
  }));
  const files = await Promise.all(responses.map(async (response) => {
    const parts: Uint8Array<ArrayBuffer>[] = [];
    for (const reader = response.body!.getReader();;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length; progress(got, total);
    }
    return new Blob(parts).arrayBuffer();
  }));
  return Object.fromEntries(entries.map(([name], i) => [name, files[i]])) as Record<string, ArrayBuffer>;
}
