/*
 * Keeps the app on the device, so it opens without a connection. build.ts fills in the three values below.
 * A new version waits until every window of the app is closed, so it never replaces files under an open edit.
 */
const VERSION = '__VERSION__';
/** Needed to start, edit and export. Saved on the first visit. */
const CORE = '__CORE__';
/** Saved when a look is used, or all together when the app is installed. */
const LOOKS = '__LOOKS__';

// Other sites on the same domain share this storage, so every name has our prefix.
const PREFIX = 'photo-editor-';
const CORE_CACHE = `${PREFIX}core-${VERSION}`;
const LOOK_CACHE = `${PREFIX}looks`;
const PAGE = new URL('./', self.registration.scope).href;
const full = (file) => new URL(file, self.registration.scope).href;
const looks = new Set(LOOKS.map(full));

async function saveCore() {
  const cache = await caches.open(CORE_CACHE);
  await cache.addAll(CORE.map((file) => new Request(full(file), { cache: 'no-cache' })));
  // Just after a release, a server can still send the old page. Its files are gone, so try again on a later visit.
  const html = await (await cache.match(PAGE)).text();
  const script = CORE.find((file) => /^assets\/index-.*\.js$/.test(file));
  if (!html.includes(script)) {
    await caches.delete(CORE_CACHE);
    throw new Error('The page and its files are from different versions.');
  }
}

async function saveLooks() {
  const cache = await caches.open(LOOK_CACHE);
  for (const url of looks) if (!(await cache.match(url))) await cache.add(url);
}

async function removeOld() {
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && name !== CORE_CACHE && name !== LOOK_CACHE) await caches.delete(name);
  const cache = await caches.open(LOOK_CACHE);
  for (const { url } of await cache.keys()) if (!looks.has(url)) await cache.delete(url);
  await self.clients.claim();
}

async function answer(request) {
  const core = await caches.open(CORE_CACHE);
  const saved = await core.match(request.mode === 'navigate' ? PAGE : request.url, { ignoreVary: true });
  if (saved) return saved;
  if (!looks.has(request.url)) return fetch(request);
  const cache = await caches.open(LOOK_CACHE);
  const look = await cache.match(request.url, { ignoreVary: true });
  if (look) return look;
  const response = await fetch(request);
  // A full disk must not stop the look from loading.
  if (response.ok) await cache.put(request.url, response.clone()).catch(() => {});
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(saveCore()));
self.addEventListener('activate', (event) => event.waitUntil(removeOld()));
self.addEventListener('message', (event) => {
  if (event.data === 'save-looks') event.waitUntil(saveLooks().catch(() => {})); // The next start tries again.
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && request.url.startsWith(self.registration.scope)) event.respondWith(answer(request));
});
