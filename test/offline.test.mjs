import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

const scope = 'https://example.org/vc-lievin/';
const absolute = path => new URL(path, scope).href;

async function serviceWorker() {
  const handlers = {};
  const files = new Map();
  const dropped = [];
  const messages = [];
  let online = true, current, resume, portal;
  const background = [];
  const cache = {
    async addAll(requests) {
      for (const { url } of requests) {
        const path = url.slice(scope.length);
        if (!['', 'match/offline.html'].includes(path)) {
          await readFile(new URL('../' + path, import.meta.url));
        }
        files.set(url, new Response(path === 'data/data.json' ? '{"version":1}' : path || 'accueil'));
      }
    },
    async match(url) { return files.get(url)?.clone(); },
    async put(url, response) { files.set(url, response); }
  };
  const caches = {
    async keys() { return ['vcl-v1', current, 'autre-application']; },
    async delete(name) { dropped.push(name); },
    async open(name) { current = name; return cache; }
  };
  const self = {
    registration: { scope },
    skipWaiting() {}, clients: {
      claim() {},
      async get(id) { return { postMessage: message => messages.push({ id, ...message }) }; }
    },
    addEventListener(type, handler) { handlers[type] = handler; }
  };
  const fetch = async request => {
    if (!online) throw new Error('Réseau coupé');
    if (resume === true) await new Promise(resolve => { resume = resolve; });
    if (portal) return new Response(portal);
    if (request.url.endsWith('match/qr.json')) return Response.json({
      'match/2026-2027/1MA045/qr.png': btoa('QR de la fiche'),
      'index.html': btoa('autre document')
    });
    return request.url.endsWith('data/data.json') ?
      Response.json({ version: 2, generatedAt: '2027-01-23T12:00Z', matches: [], standings: [] }) : new Response('Fiche connue');
  };
  runInNewContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'),
    { self, caches, fetch, Request, Response, Headers, URL, atob, clearTimeout, setTimeout });
  for (const action of ['install', 'activate']) {
    let ready;
    handlers[action]({ waitUntil(task) { ready = task; } });
    await ready;
  }
  function load(path, mode = 'navigate', method = 'GET') {
    let result;
    handlers.fetch({ clientId: 'joueur', request: { url: absolute(path), mode, method },
      respondWith(task) { result = task; }, waitUntil(task) { background.push(task); } });
    return result;
  }
  return {
    files, dropped, messages, load,
    disconnect() { online = false; },
    portal(body) { portal = body; },
    stall() { resume = true; },
    async finish() { resume(); await Promise.all(background); }
  };
}

test('en réseau lent, les horaires enregistrés restent lisibles et se mettent à jour en arrière-plan', { timeout: 5000 }, async () => {
  const sw = await serviceWorker();
  sw.stall();
  const saved = await sw.load('data/data.json', 'cors');
  assert.equal(saved.headers.get('X-VCL-Cache'), 'fallback');
  assert.equal((await saved.json()).version, 1);
  assert.deepEqual(sw.messages, []);
  await sw.finish();
  assert.deepEqual(sw.messages.map(m => [m.id, m.type, m.data.version]), [['joueur', 'vcl-data', 2]]);
  sw.disconnect();
  assert.equal((await (await sw.load('data/data.json', 'cors')).json()).version, 2);
});

test('une page de connexion Wi-Fi ou une réponse incomplète ne remplace pas le calendrier enregistré', async () => {
  const sw = await serviceWorker();
  await sw.load('data/data.json', 'cors');
  for (const invalid of ['<html>Connexion</html>', '{"error":"service indisponible"}', '{"matches":']) {
    sw.portal(invalid);
    const fallback = await sw.load('data/data.json', 'cors');
    assert.equal(fallback.headers.get('X-VCL-Cache'), 'fallback');
    assert.equal((await fallback.json()).version, 2);
  }
});

test('la version installée contient les modules, polices, visuels et données de secours', async () => {
  const sw = await serviceWorker();
  assert.deepEqual(sw.dropped, ['vcl-v1']);
  sw.disconnect();
  assert.equal(await (await sw.load('./')).text(), 'accueil');
  assert.equal(await (await sw.load('index.html')).text(), 'index.html');
  for (const file of ['app.js', 'lib.js', 'match.js', 'calendar.js', 'qr.js', 'icons.js', 'poster.js', 'styles.css',
    'fonts/anton.woff2', 'fonts/figtree.woff2', ...['home', 'away', 'result'].flatMap(p => [`photos/${p}-800.webp`, `photos/${p}-1440.jpg`])]) {
    const path = 'assets/' + file;
    assert.equal(await (await sw.load(path, 'cors')).text(), path);
  }
  const fallback = await sw.load('data/data.json', 'cors');
  assert.equal(fallback.headers.get('X-VCL-Cache'), 'fallback');
  assert.equal((await fallback.json()).version, 1);
});

test('la dernière publication et les fiches consultées restent disponibles après une coupure', async () => {
  const sw = await serviceWorker();
  const path = 'match/2026-2027/1MA046/';
  const live = await sw.load('data/data.json', 'cors');
  assert.equal(live.headers.has('X-VCL-Cache'), false);
  assert.equal((await live.json()).version, 2);
  assert.deepEqual(sw.messages, []);
  assert.equal(await (await sw.load(path)).text(), 'Fiche connue');
  sw.disconnect();
  assert.equal(await (await sw.load(path + '?partage=1')).text(), 'Fiche connue');
  assert.equal(await (await sw.load('match/2026-2027/1MA045/')).text(), 'match/offline.html');
  const image = await sw.load('match/2026-2027/1MA045/qr.png', 'no-cors');
  assert.equal(image.headers.get('Content-Type'), 'image/png');
  assert.equal(await image.text(), 'QR de la fiche');
  assert.equal((await (await sw.load('data/data.json', 'cors')).json()).version, 2);
  assert.equal(sw.load('https://maps.apple.com/'), undefined);
  assert.equal(sw.load('data/data.json', 'cors', 'POST'), undefined);
});
