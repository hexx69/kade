declare const __KADE_CITY__: Record<string,string> | undefined;

// Direct bitmap fetches and Three loaders must use the same cache key.
export function cityURL(url:string) {
  const revision = typeof __KADE_CITY__ !== "undefined" && __KADE_CITY__[url];
  return revision ? url + "?rev=" + revision : url;
}
