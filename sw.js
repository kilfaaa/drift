/* Offline shell: network first, cache as fallback. Weather APIs are never cached here. */
const CACHE = "medvedovka-v15";
const COVER = new URL("photos/vaz-2105.jpg?v=15", self.registration.scope);
const SHELL = [
  "./", "index.html", "manifest.webmanifest", "icons/icon-192.png", "crew/vault.json", "data/calibration.json",
  COVER.href, "photos/spot.jpg", "photos/ae86.jpg", "photos/rs13.jpg", "photos/s14.jpg",
  "journal/journal.css?v=14", "journal/keiichi-tsuchiya.html", "journal/manabu-orido.html", "journal/yasuyuki-kazama.html",
  "journal/images/keiichi-tsuchiya-2008.jpg", "journal/images/manabu-orido-2000.jpg"
];
async function installShell() {
  const cache = await caches.open(CACHE);
  // Revalidate the documents and their stylesheet together before retiring the old cache.
  await Promise.all(SHELL.map(async path => {
    if (path === COVER.href || path === "./" || /\.(html|css)(\?|$)/.test(path)) {
      await cache.add(new Request(path, {cache: "reload"}));
    } else {
      await cache.add(path).catch(() => null);
    }
  }));
  await self.skipWaiting();
}
self.addEventListener("install", e => e.waitUntil(installShell()));
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("medvedovka-v") && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  // Even an older page requesting the unversioned photo must use the retouched cover.
  if (url.pathname === COVER.pathname) {
    e.respondWith(caches.open(CACHE).then(async cache =>
      (await cache.match(COVER.href)) || fetch(COVER.href)
    ));
    return;
  }
  const documentRequest = req.mode === "navigate";
  const style = req.destination === "style" || url.pathname.endsWith(".css");
  // Keep release identifiers for styles, but not timestamps used by the forecast.
  const key = style ? req : url.origin + url.pathname;
  const cache = caches.open(CACHE);
  const network = documentRequest || style ? fetch(req, {cache: "no-cache"}) : fetch(req);
  e.waitUntil(network.then(response => {
    if (!response.ok) return;
    const copy = response.clone();
    return cache.then(c => c.put(key, copy));
  }).catch(() => null));
  e.respondWith(network.catch(async () => {
    const current = await cache;
    const saved = await current.match(key);
    if (saved) return saved;
    if (documentRequest) return (await current.match("index.html")) || Response.error();
    return Response.error();
  }));
});
