// En cas de coupure ou de forte latence, servir la dernière copie disponible.
// Notifications : affiche ce qu'envoie le service push et ouvre l'app au bon endroit.
const CACHE = 'vcl-v8';
const SHELL = ['./', 'index.html', 'assets/styles.css', 'assets/app.js', 'assets/lib.js', 'assets/qr.js', 'assets/match.js', 'assets/calendar.js', 'assets/icons.js', 'assets/poster.js',
  'assets/fonts/anton.woff2', 'assets/fonts/figtree.woff2',
  ...['home', 'away', 'result'].flatMap(name => [`assets/photos/${name}-800.webp`, `assets/photos/${name}-1440.jpg`]),
  'assets/icon.svg',
  'assets/icon-180.png', 'assets/icon-512.png', 'assets/badge-96.png', 'manifest.webmanifest', 'data/data.json', 'match/offline.html'];
const absolute = path => new URL(path, self.registration.scope).href;
const shellUrls = new Set(SHELL.map(absolute));

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async cache => {
    const fresh = url => new Request(absolute(url), { cache: 'reload' });
    await cache.addAll(SHELL.map(fresh));
    // Garder les URL de téléchargement publiques, même sans réseau.
    // Une erreur sur ce lot facultatif ne doit pas bloquer l’installation.
    try {
      const pack = await fetch(fresh('match/qr.json'));
      if (pack.ok) {
        const codes = await pack.json();
        await Promise.all(Object.entries(codes).filter(([path]) => isMatchQr(path)).map(([path, base64]) =>
          cache.put(absolute(path), new Response(Uint8Array.from(atob(base64), c => c.charCodeAt(0)), {
            headers: { 'Content-Type': 'image/png' }
          }))));
      }
    } catch { /* les QR déjà consultés restent disponibles */ }
    await self.skipWaiting();
  }));
});

const isMatchQr = path => /^match\/\d{4}-\d{4}\/[A-Z0-9]+\/qr\.png$/.test(path);

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => /^vcl-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const cacheUrl = request.mode === 'navigate' ? request.url.split('?')[0] : request.url;
  const relative = cacheUrl.slice(self.registration.scope.length);
  const fixture = request.mode === 'navigate' && /^match\/\d{4}-\d{4}\/[A-Z0-9]+\/(?:index\.html)?$/.test(relative);
  const archive = /^data\/seasons\/\d{4}-\d{4}\.json$/.test(relative);
  if (!fixture && !archive && !isMatchQr(relative) && !shellUrls.has(cacheUrl)) return;
  const cache = caches.open(CACHE).catch(() => null);
  const network = updateCache(request, cacheUrl, cache);
  const first = networkFirst(network, cache, cacheUrl, fixture);
  // Finir la mise à jour même si la copie locale a déjà été présentée.
  e.waitUntil(network.then(async response => {
    if (!response?.ok || !e.clientId || cacheUrl !== absolute('data/data.json')) return;
    if ((await first).headers.get('X-VCL-Cache') !== 'fallback') return;
    // L'écran est déjà ouvert. Lui transmettre la réponse tardive sans relancer la requête.
    const client = await self.clients.get(e.clientId);
    if (client) client.postMessage({ type: 'vcl-data', data: await response.json() });
  }).catch(() => {}));
  e.respondWith(first);
});

async function updateCache(request, cacheUrl, storage) {
  let response;
  try { response = await fetch(request); } catch { /* secours hors connexion */ }
  // Un portail Wi-Fi peut renvoyer du HTML avec un statut 200 à la place du calendrier.
  if (response?.ok && cacheUrl.endsWith('.json')) {
    const data = await response.clone().json().catch(() => null);
    if (!Array.isArray(data?.matches) || !Array.isArray(data.standings) || !Number.isFinite(Date.parse(data.generatedAt))) return;
  }
  const cache = await storage;
  if (response?.ok && cache) await cache.put(cacheUrl, response.clone()).catch(() => {});
  return response;
}

async function networkFirst(network, storage, cacheUrl, fixture) {
  const data = cacheUrl.endsWith('.json');
  let timer;
  const delay = new Promise(resolve => { timer = setTimeout(resolve, data ? 1000 : 500); });
  const response = await Promise.race([network, delay]);
  clearTimeout(timer);
  if (response && response.status < 500) return response;

  const cache = await storage;
  const saved = await cache?.match(cacheUrl).catch(() => null)
    ?? (fixture ? await cache?.match(absolute('match/offline.html')).catch(() => null) : null);
  // Une ressource absente de l’appareil doit pouvoir finir de charger.
  if (!saved) return (await network) || Response.error();
  if (!data) return saved;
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
  let target = absolute('#accueil');
  try {
    const url = absolute(e.notification.data?.url || '#accueil');
    if (url.startsWith(self.registration.scope)) target = url;
  } catch { /* ouverture de l'accueil */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const open = list.find(c => c.url.startsWith(self.registration.scope));
    if (open) return open.navigate(target).then(c => c ? c.focus() : self.clients.openWindow(target)).catch(() => self.clients.openWindow(target));
    return self.clients.openWindow(target);
  }));
});

// Le navigateur a renouvelé l'abonnement : on prévient l'app à sa prochaine ouverture.
self.addEventListener('pushsubscriptionchange', e => {
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage({ type: 'resubscribe' }))));
});
