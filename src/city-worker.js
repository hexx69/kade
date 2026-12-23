// The build supplies a content revision for each managed file. Old tabs may
// still ask for an old revision, so only handle exact matches.
const name = 'kade-city-v1';
function managed(request) {
  const url = new URL(request.url);
  return request.method === 'GET' && url.origin === self.location.origin &&
    Object.hasOwn(revisions, url.pathname) && url.search === '?rev=' + revisions[url.pathname] &&
    !request.headers.has('range');
}
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  try {
    const cache = await caches.open(name);
    for (const key of await cache.keys()) if (!managed(key)) await cache.delete(key);
  } catch { /* Storage may be disabled. */ }
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  const request = event.request;
  if (!managed(request)) return;
  let write;
  const result = (async () => {
    let cache;
    try {
      cache = await caches.open(name);
      const hit = await cache.match(request);
      if (hit) return hit;
    } catch { /* A storage error must not block play. */ }
    const response = await fetch(request, {cache:'no-store'});
    if (cache && response.status === 200 && !response.redirected) {
      const copy = response.clone();
      write = (async () => {
        // A deployment may have switched while the old page was open.
        const bytes = await copy.arrayBuffer();
        const digest = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
        const revision = Array.from(digest.slice(0,12), b => b.toString(16).padStart(2,'0')).join('');
        if (revision !== revisions[new URL(request.url).pathname]) return;
        const headers = new Headers(copy.headers);
        headers.delete('content-encoding');
        headers.delete('content-length');
        await cache.put(request,new Response(bytes,{headers}));
      })().catch(() => {});
    }
    return response;
  })();
  event.respondWith(result);
  event.waitUntil(result.then(() => write, () => {}));
});
