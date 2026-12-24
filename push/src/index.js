// Service de notifications du site VC Liévin.
// - POST /subscribe, /unsubscribe, /test, /log : appelés par l'application installée.
// - POST /refresh, /alert : appelés par le workflow GitHub (clé partagée) juste après une mise à jour ou un échec.
// - POST /update (clé partagée) : forcer une mise à jour du site, pour la maintenance.
// - Toutes les 15 min : lit data/data.json du site, repère rappels, résultats et changements, notifie,
//   puis relance la mise à jour du site quand il faut (matin, soirs de match).

import { sendPush, b64u } from './webpush.js';
import { computeEvents, TOPICS } from './events.js';
import { updateDue, dispatch, dispatchSucceeded } from './updates.js';

// Sujets qu'un abonné peut choisir ; « admin » = alertes techniques pour l'administrateur du site.
const ALL_TOPICS = [...TOPICS, 'admin'];

// Seuls les vrais services de push des navigateurs sont acceptés (Apple, Google, Mozilla, Microsoft).
const PUSH_HOSTS = /(^|\.)(web\.push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
const BATCH = 40; // sous la limite de sous-requêtes d'une exécution gratuite

const json = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json', ...cors(origin) }
});

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

async function hash(text) {
  return b64u.encode(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).slice(0, 32);
}

function validSubscription(s) {
  try {
    const u = new URL(s.endpoint);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.test(u.hostname)
      && typeof s.keys?.p256dh === 'string' && typeof s.keys?.auth === 'string'
      && /^[A-Za-z0-9_-]{87}=?$/.test(s.keys?.p256dh) && /^[A-Za-z0-9_-]{22}={0,2}$/.test(s.keys?.auth);
  } catch { return false; }
}

async function listSubs(env) {
  const subs = [];
  let cursor;
  do {
    const page = await env.KV.list({ prefix: 'sub:', cursor });
    for (let i = 0; i < page.keys.length; i += 100) {
      const keys = page.keys.slice(i, i + 100).map(k => k.name);
      for (const [key, sub] of await env.KV.get(keys, 'json')) {
        if (sub) subs.push({ ...sub, key });
      }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return subs;
}

/** Envoie au plus BATCH notifications, met le reste de côté et se relance pour la suite. */
async function flush(env, ctx, jobs) {
  const now = jobs.slice(0, BATCH), later = jobs.slice(BATCH);
  const dead = new Set();
  let sent = 0;
  let failed = 0;
  await Promise.all(now.map(async j => {
    try {
      const status = await sendPush(j.sub, j.payload, env, { urgency: j.payload.urgency || 'normal' });
      if (status === 404 || status === 410) dead.add(j.sub.key);
      if (status >= 200 && status < 300) sent++;
      else {
        failed++;
        if (!dead.has(j.sub.key)) console.warn('push refusé', status, new URL(j.sub.endpoint).hostname);
      }
    } catch (e) { failed++; console.warn('push en échec', e.message); }
  }));
  for (const k of dead) await env.KV.delete(k);
  const pending = later.filter(j => !dead.has(j.sub.key));
  if (pending.length) {
    // Chaque appel transporte ses propres envois. Deux passages peuvent s'exécuter en parallèle.
    const headers = { 'x-flush': await hash(env.VAPID_PRIVATE_KEY), 'Content-Type': 'application/json' };
    ctx.waitUntil(env.SELF.fetch('https://self/flush', { method: 'POST', headers, body: JSON.stringify(pending) }).then(async res => {
      await res.body?.cancel();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    }).catch(e => console.error('lot de notifications en échec', e.message)));
  }
  return { sent, failed, removed: dead.size, pending: pending.length };
}

async function notifyTopic(env, ctx, notifications) {
  if (!notifications.length) return { notifications: 0 };
  const subs = await listSubs(env);
  const jobs = [];
  for (const n of notifications) for (const sub of subs) if (sub.topics?.includes(n.topic)) jobs.push({ sub, payload: n });
  console.log(`${notifications.length} notification(s), ${jobs.length} envoi(s)`);
  return flush(env, ctx, jobs);
}

/** Alerte technique à l'administrateur, au plus une fois par période. */
async function alertAdmin(env, ctx, key, title, body, hours) {
  if (await env.KV.get(`alert:${key}`)) return;
  console.warn('alerte', key, body);
  await notifyTopic(env, ctx, [{ topic: 'admin', title, body, url: '#app', tag: `admin-${key}` }]);
  await env.KV.put(`alert:${key}`, '1', { expirationTtl: Math.max(60, hours * 3600) });
}

async function triggerUpdate(env, mode, last, now, manual = false) {
  const status = await dispatch(env, mode);
  const fullAt = mode === 'full' && dispatchSucceeded(status) ? now
    : last?.fullAt ?? (last?.mode === 'full' && dispatchSucceeded(last.status) ? last.at : undefined);
  await env.KV.put('dispatch', JSON.stringify({ at: now, mode, status, fullAt, manual }));
  return { mode, status };
}

async function scheduleUpdate(env, ctx, data, now) {
  if (!env.GITHUB_TOKEN) return;
  const last = await env.KV.get('dispatch', 'json');
  const mode = updateDue(data, now, last);
  if (!mode) return;
  const result = await triggerUpdate(env, mode, last, now);
  if ([401, 403, 404].includes(result.status)) {
    await alertAdmin(env, ctx, 'token', 'Jeton GitHub refusé', `La mise à jour rapide est en pause (code ${result.status}) : vérifiez le jeton et ses permissions.`, 24);
  }
  return result;
}

async function run(env, ctx, { schedule = true } = {}) {
  const now = Date.now();
  const prev = await env.KV.get('state', 'json');
  let data;
  try {
    // Adresse unique : on contourne les caches pour lire les données fraîchement publiées.
    const res = await fetch(new URL(`data/data.json?t=${now}`, env.SITE_URL));
    if (!res.ok) throw new Error(`data.json : HTTP ${res.status}`);
    data = await res.json();
    if (!Number.isFinite(Date.parse(data?.generatedAt)) || !Array.isArray(data.matches)) throw new Error('Données FFVB invalides');
  } catch (e) {
    if (schedule) await scheduleUpdate(env, ctx, { generatedAt: prev?.generatedAt, config: {}, matches: [] }, now);
    throw e;
  }
  // GitHub Pages peut momentanément servir une publication antérieure.
  if (Date.parse(data.generatedAt) < Date.parse(prev?.generatedAt)) {
    return { fresh: false, dispatch: schedule ? await scheduleUpdate(env, ctx, { ...data, generatedAt: prev.generatedAt }, now) : undefined };
  }
  const { notifications, state } = computeEvents(data, prev, now);
  state.generatedAt = data.generatedAt;
  const next = JSON.stringify(state);
  const out = { fresh: data.generatedAt !== prev?.generatedAt, ...(await notifyTopic(env, ctx, notifications)) };
  if (next !== JSON.stringify(prev)) await env.KV.put('state', next);

  const age = (now - Date.parse(data.generatedAt)) / 36e5;
  if (age > 30) {
    await alertAdmin(env, ctx, 'stale', 'Données du site en retard', `Dernière mise à jour FFVB il y a ${Math.round(age)} h. Vérifiez l'onglet Actions du dépôt GitHub.`, 12);
  }

  if (schedule) out.dispatch = await scheduleUpdate(env, ctx, data, now);
  return out;
}

/** Après une mise à jour GitHub : notifier tout de suite (en réessayant une fois si la publication n'est pas encore visible). */
async function refresh(env, ctx) {
  let r = await run(env, ctx, { schedule: false });
  if (!r.fresh) {
    await scheduler.wait(20000); // waitUntil ne dure que 30 s après la réponse
    r = await run(env, ctx, { schedule: false });
  }
  console.log('rafraîchissement', JSON.stringify(r));
}

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin');
    const allowed = [env.ALLOWED_ORIGIN, 'http://localhost:8080'].includes(origin) ? origin : env.ALLOWED_ORIGIN;
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(allowed) });
    if (req.method === 'GET' && url.pathname === '/') return json({ ok: true, service: 'vc-lievin-push', topics: ALL_TOPICS }, 200, allowed);
    if (req.method !== 'POST') return json({ error: 'Méthode non prise en charge' }, 405, allowed);

    if (url.pathname === '/refresh' || url.pathname === '/alert' || url.pathname === '/update') {
      if (!env.REFRESH_KEY || req.headers.get('x-key') !== env.REFRESH_KEY) return json({ error: 'Refusé' }, 403, allowed);
      if (url.pathname === '/update') {
        // Forcer une mise à jour du site (maintenance) : même chemin que le déclenchement automatique.
        if (!env.GITHUB_TOKEN) return json({ error: 'Jeton GitHub absent' }, 409, allowed);
        const mode = (await req.json().catch(() => null))?.mode === 'quick' ? 'quick' : 'full';
        const result = await triggerUpdate(env, mode, await env.KV.get('dispatch', 'json'), Date.now(), true);
        const ok = dispatchSucceeded(result.status);
        return json({ ok, ...result }, ok ? 200 : 502, allowed);
      }
      if (url.pathname === '/refresh') {
        ctx.waitUntil(refresh(env, ctx).catch(e => console.error('rafraîchissement en échec', e.message)));
      } else {
        const body = await req.json().catch(() => ({}));
        ctx.waitUntil(alertAdmin(env, ctx, 'workflow', 'Mise à jour du site en échec', String(body?.message || 'Le workflow GitHub a échoué.').slice(0, 200), 6));
      }
      return json({ ok: true }, 202, allowed);
    }

    if (url.pathname === '/flush') {
      if (!env.VAPID_PRIVATE_KEY || req.headers.get('x-flush') !== await hash(env.VAPID_PRIVATE_KEY)) return json({ error: 'Refusé' }, 403, allowed);
      const jobs = await req.json().catch(() => null);
      if (!Array.isArray(jobs)) return json({ error: 'Lot invalide' }, 400, allowed);
      return json(await flush(env, ctx, jobs), 200, allowed);
    }

    let body;
    try { body = await req.json(); } catch { return json({ error: 'Corps JSON attendu' }, 400, allowed); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Objet JSON attendu' }, 400, allowed);

    if (url.pathname === '/subscribe') {
      const s = body.subscription;
      if (!s || !validSubscription(s)) return json({ error: 'Abonnement invalide' }, 400, allowed);
      const topics = [...new Set((Array.isArray(body.topics) ? body.topics : TOPICS).filter(t => ALL_TOPICS.includes(t)))];
      await env.KV.put(`sub:${await hash(s.endpoint)}`, JSON.stringify({ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, topics, since: new Date().toISOString() }));
      return json({ ok: true, topics }, 200, allowed);
    }

    if (url.pathname === '/unsubscribe') {
      if (typeof body.endpoint !== 'string') return json({ error: 'Adresse manquante' }, 400, allowed);
      await env.KV.delete(`sub:${await hash(body.endpoint)}`);
      return json({ ok: true }, 200, allowed);
    }

    if (url.pathname === '/log') {
      // Erreurs remontées par l'app (aucune donnée personnelle) : visibles avec « wrangler tail ».
      if (origin !== env.ALLOWED_ORIGIN) return json({ ok: false }, 403, allowed);
      console.warn('app', JSON.stringify(body).slice(0, 600));
      return json({ ok: true }, 200, allowed);
    }

    if (url.pathname === '/test') {
      if (typeof body.endpoint !== 'string') return json({ error: 'Adresse manquante' }, 400, allowed);
      const key = `sub:${await hash(body.endpoint)}`;
      const sub = await env.KV.get(key, 'json');
      if (!sub) return json({ error: 'Abonnement inconnu' }, 404, allowed);
      const limit = `test:${key}`;
      if (await env.KV.get(limit)) return json({ error: 'Un test vient d\'être envoyé, réessayez dans une minute.' }, 429, allowed);
      await env.KV.put(limit, '1', { expirationTtl: 60 });
      let status;
      try {
        status = await sendPush(sub, {
          title: 'Notifications activées', body: 'Vous serez prévenu ici des matchs, des résultats et des changements d\'horaire.', url: '#app', tag: 'test'
        }, env, { ttl: 600, urgency: 'high' });
      } catch {
        return json({ error: 'Le service push n’a pas répondu.' }, 502, allowed);
      }
      if (status === 404 || status === 410) await env.KV.delete(key);
      return json({ ok: status < 300, status }, status < 300 ? 200 : 502, allowed);
    }

    return json({ error: 'Adresse inconnue' }, 404, allowed);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(run(env, ctx).then(r => console.log('passage', JSON.stringify(r)), e => console.error('passage en échec', e.message)));
  }
};
