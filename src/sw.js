// Service worker: makes the site work offline, also when installed as an app. The build replaces
// the values in capital letters, see vite.config.ts.
//
// Pages always come from the network if possible, so that nobody is stuck with an old version.
// All other files have a new name whenever they change, so stored ones are never out of date.

const PREFIX = 'qr-code-generator-';
const CACHE = PREFIX + '__VERSION__';
const FILES = __FILES__;
const MAIN_SCRIPT = '__MAIN_SCRIPT__';
const PAGE = './';
// On a very bad connection, the stored page is better than waiting.
const PAGE_TIMEOUT = 3000;
// Servers can declare that an answer depends on details of the request ("Vary"). These files do not,
// and without this, stored scripts would not be found offline.
const MATCH = { ignoreSearch: true, ignoreVary: true };

async function install() {
  // Not from the browser's own cache, which may still hold the page of the previous version.
  const page = await fetch(PAGE, { cache: 'reload' });
  if (!page.ok || !(await page.clone().text()).includes(MAIN_SCRIPT)) {
    // The browser tries again on the next visit.
    throw new Error('The page does not belong to this version');
  }
  const cache = await caches.open(CACHE);
  await cache.put(PAGE, page);
  // The names in "assets" change with the content, so there the browser's own cache is fine and
  // saves downloading the files twice.
  await cache.addAll(
    FILES.map((file) => new Request(file, { cache: file.startsWith('assets/') ? 'default' : 'reload' })),
  );
  await self.skipWaiting();
}

async function activate() {
  // Other sites on the same github.io address have their own caches, so check the prefix.
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)),
  );
  await self.clients.claim();
}

async function loadPage(request) {
  const stored = () => caches.match(PAGE, { ...MATCH, cacheName: CACHE });
  const timeout = new Promise((resolve) => setTimeout(resolve, PAGE_TIMEOUT)).then(stored);
  const network = fetch(request).then((response) => {
    if (response.status >= 500) throw new Error('The server has a problem');
    return response;
  });
  // If the stored page is shown, nobody waits for the network anymore.
  network.catch(() => {});
  try {
    return (await Promise.race([network, timeout])) ?? (await network);
  } catch {
    return (await stored()) ?? Response.error();
  }
}

async function loadFile(request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(request, MATCH);
  if (stored) return stored;
  const response = await fetch(request);
  // Fonts for less common characters are only stored once they are needed.
  if (response.ok && new URL(request.url).pathname.includes('/assets/')) {
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('install', (event) => event.waitUntil(install()));
self.addEventListener('activate', (event) => event.waitUntil(activate()));
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  event.respondWith(request.mode === 'navigate' ? loadPage(request) : loadFile(request));
});
