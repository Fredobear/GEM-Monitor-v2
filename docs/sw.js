// Wygenerowano automatycznie (2026-12-28T14:38:11.622Z).
const CACHE = 'gem-20261228T143811622Z';
const CORE = ['./', './index.html', './finanse.html', './data/ceny.js', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];
const WAIT = 4000;
const keyOf = (url) => url.origin + url.pathname;

self.addEventListener('install', (e) =>
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())),
);

// Nowa wersja aplikacji: dane wczytane wcześniej (notowania, fundusze, krypto…) przechodzą do nowej pamięci,
// żeby bez internetu nadal było z czego wycenić majątek.
async function takeOver() {
  const cache = await caches.open(CACHE);
  const old = (await caches.keys()).filter((k) => k.startsWith('gem-') && k !== CACHE).sort().reverse();
  for (const name of old) {
    const from = await caches.open(name);
    for (const req of await from.keys()) {
      const url = new URL(req.url);
      if (!url.pathname.includes('/data/') || (await cache.match(keyOf(url)))) continue;
      const res = await from.match(req);
      if (res) await cache.put(keyOf(url), res);
    }
    await caches.delete(name);
  }
  await self.clients.claim();
}
self.addEventListener('activate', (e) => e.waitUntil(takeOver()));

async function answer(net, url, page) {
  const cache = await caches.open(CACHE);
  const copy = async () => (await cache.match(keyOf(url))) ?? (page ? cache.match(url.pathname.endsWith('finanse.html') ? './finanse.html' : './index.html') : undefined);
  try {
    const res = await Promise.race([net, new Promise((done) => setTimeout(done, WAIT))]);
    if (res?.ok || res?.type === 'opaqueredirect') return res;
    return (await copy()) ?? (await net);
  } catch {
    return (await copy()) ?? Response.error();
  }
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  const net = fetch(e.request);
  // Zapis kopii trwa także wtedy, gdy strona dostała już starszą, bo sieć odpowiadała za długo.
  const saved = net.then((res) => {
    if (!res.ok) return null;
    const own = res.clone();
    return caches.open(CACHE).then((c) => c.put(keyOf(url), own));
  });
  e.waitUntil(saved.catch(() => {}));
  e.respondWith(answer(net, url, e.request.mode === 'navigate'));
});
