import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { featuredMatch, kickoff, matchPath, matchPhase, MATCH_STATUS, prettyCity, prettyName, seasonSlug } from '../assets/lib.js';
import { html, previewTags, socialPreview } from './og.mjs';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const template = await readFile(new URL('index.html', root), 'utf8');
const readData = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const live = await readData('data/data.json');
const archive = await readdir(new URL('data/seasons/', root)).catch(e => {
  if (e.code === 'ENOENT') return [];
  throw e;
});
const seasons = await Promise.all(archive.filter(name => /^\d{4}-\d{4}\.json$/.test(name)).map(name => readData('data/seasons/' + name)));
const site = new URL(live.config.siteUrl || 'http://localhost:8080/');
const club = live.config.clubShort || 'VC Liévin';
const canonical = new Set([site.href]);
const now = Date.now();
const matchBase = '../../../';
const markers = /<!-- og:start[\s\S]*?<!-- og:end -->/;
const application = /(<main\b[^>]*\bid="app"[^>]*>)[\s\S]*?(<\/main>)/;
if (!markers.test(template) || !application.test(template)) throw new Error('Repères HTML manquants dans index.html.');

const clubMatches = data => data.matches.filter(m => [m.home, m.away].includes(data.config.team)).sort((a, b) => kickoff(a) - kickoff(b));
const page = (tags, title, description) => template
  .replace(markers, () => tags)
  .replace(/<title>[^<]*<\/title>/, () => `<title>${html(title)}</title>`)
  .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${html(description)}">`);
const nested = (source, content) => source.replace('<head>', `<head>\n<base href="${matchBase}">`)
  .replace(application, (_, open, close) => open + content + close);
const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full' });

function staticMatch(data, match, title, phase) {
  const venue = data.venues[match.venue];
  const address = [venue?.name || match.venueName, venue?.street, [venue?.postcode, prettyCity(venue?.city)].filter(Boolean).join(' ')].filter(Boolean).map(prettyName).join(', ');
  const time = match.time ? match.time.replace(':', 'h') : 'horaire à confirmer';
  const schedule = phase === 'postponed' ? 'Nouvelle date à confirmer' : `${day.format(kickoff(match))} · ${time}`;
  return `<section class="hero match-hero">
    <p class="match-hero__status">${html(MATCH_STATUS[phase])}</p>
    <h1 class="match-hero__fallback-title">${html(title)}</h1>
    <p>${html(schedule)}</p>
    ${address && phase !== 'postponed' ? `<p>${html(address)}</p>` : ''}
    ${match.played && match.setScores?.length ? `<p>Sets · ${html(match.setScores.map(set => set.join('–')).join(' · '))}</p>` : ''}
    <div class="btns">
      ${address && !match.played && phase !== 'postponed' ? `<a class="btn btn--light" href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(address)}">Itinéraire</a>` : ''}
      ${match.sheetUrl && /^https:\/\//.test(match.sheetUrl) ? `<a class="btn btn--light" href="${html(match.sheetUrl)}">Feuille FFVB</a>` : ''}
      <a class="btn btn--light" href="./#calendrier">Calendrier de Liévin 2</a>
    </div>
  </section>`;
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const inputs = ['assets', 'data', 'calendar', 'manifest.webmanifest', 'sw.js'];
await Promise.all(inputs.map(path => cp(new URL(path, root), new URL(path, dist), { recursive: true })));
const home = socialPreview(live, featuredMatch(clubMatches(live), now), now);
const homeTags = previewTags({ ...home, title: `${club} · Liévin 2`, club, url: site.href, image: new URL(`assets/og.png?v=${home.version}`, site).href });
await writeFile(new URL('assets/og.png', dist), home.png);
await writeFile(new URL('index.html', dist), page(homeTags, `${club} · Liévin 2`, home.description));

let total = 0;
for (const data of [...seasons.filter(s => s.source.season !== live.source.season), live]) {
  const season = data.source.season;
  for (const match of clubMatches(data)) {
    const path = matchPath(season, match.code);
    const url = new URL(path, site).href;
    if (canonical.has(url)) throw new Error(`Adresse de match dupliquée : ${path}`);
    canonical.add(url);
    const folder = new URL(path, dist);
    await mkdir(folder, { recursive: true });
    const preview = socialPreview(data, match, now);
    const tags = previewTags({ ...preview, club, url, image: new URL(`og.png?v=${preview.version}`, url).href });
    const content = staticMatch(data, match, preview.title, matchPhase(match, now));
    await writeFile(new URL('index.html', folder), nested(page(tags, `${preview.title} · ${club}`, preview.description), content));
    await writeFile(new URL('og.png', folder), preview.png);
    await QRCode.toFile(fileURLToPath(new URL('qr.png', folder)), url, { scale: 8 });
    total++;
  }
}
await mkdir(new URL('match/', dist), { recursive: true });
await writeFile(new URL('match/offline.html', dist), nested(page('<meta name="robots" content="noindex">', `Match · ${club}`, 'Fiche match hors connexion.'),
  '<p>Cette fiche peut être consultée avec les données disponibles sur cet appareil.</p><a href="./#calendrier">Calendrier</a>'));

const urls = [...canonical].map(url => `<url><loc>${html(url)}</loc></url>`).join('\n');
await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`• Site généré dans dist/ · ${total} fiches match · saison ${seasonSlug(live.source.season)}`);
