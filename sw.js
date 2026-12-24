// Hors connexion : l'interface est servie depuis le cache, les données restent « réseau d'abord ».
// Notifications : affiche ce qu'envoie le service push et ouvre l'app au bon endroit.
const CACHE = 'vcl-v5';
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/app.js', 'assets/lib.js', 'assets/qr.js', 'assets/icon.svg',
  'assets/icon-180.png', 'assets/icon-512.png', 'assets/badge-96.png', 'manifest.webmanifest', 'data/data.json'];
const absolute = path => new URL(path, self.registration.scope).href;
const shellUrls = new Set(SHELL.map(absolute));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(url => new Request(absolute(url), { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => /^vcl-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const cacheUrl = request.mode === 'navigate' ? request.url.split('?')[0] : request.url;
  if (!shellUrls.has(cacheUrl)) return;
  e.respondWith(networkFirst(request, cacheUrl));
});

async function networkFirst(request, cacheUrl) {
  const cache = await caches.open(CACHE).catch(() => null);
  let response;
  try { response = await fetch(request); } catch { /* secours hors connexion */ }
  if (response?.ok && cache) await cache.put(cacheUrl, response.clone()).catch(() => {});
  if (response && response.status < 500) return response;

  const saved = await cache?.match(cacheUrl).catch(() => null);
  if (!saved) return response || Response.error();
  if (cacheUrl !== absolute('data/data.json')) return saved;
  const headers = new Headers(saved.headers);
  headers.set('X-VCL-Cache', 'fallback');
  return new Response(saved.body, { status: saved.status, headers });
}

self.addEventListener('push', e => {
  let n = {};
  try { n = e.data ? e.data.json() : {}; } catch { n = { body: e.data?.text() }; }
  const tasks = [self.registration.showNotification(n.title || 'VC Liévin', {
    body: n.body || '',
    tag: n.tag,
    renotify: Boolean(n.tag),
    icon: 'assets/icon-512.png',
    badge: 'assets/badge-96.png',
    lang: 'fr',
    data: { url: n.url || '#accueil' }
  })];
  // Pastille sur l'icône de l'app tant que le résultat n'a pas été vu.
  if (n.badge && self.navigator.setAppBadge) tasks.push(self.navigator.setAppBadge(n.badge).catch(() => {}));
  e.waitUntil(Promise.all(tasks));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || '#accueil', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) return open.navigate(target).then(c => (c || open).focus()).catch(() => open.focus());
    return self.clients.openWindow(target);
  }));
});

// Le navigateur a renouvelé l'abonnement : on prévient l'app à sa prochaine ouverture.
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage({ type: 'resubscribe' }))));
});
