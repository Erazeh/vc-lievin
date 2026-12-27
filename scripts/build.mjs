import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import QRCode from 'qrcode';
import { featuredMatch, kickoff, matchPath, seasonSlug } from '../assets/lib.js';
import { icon } from '../assets/icons.js';
import { matchHero, publicationTime } from '../assets/match.js';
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
// Les mêmes repères dès le HTML initial, y compris sur une connexion lente.
const stamp = publicationTime(live, now);
const navIcons = { accueil: 'home', calendrier: 'calendar', classement: 'podium', adversaires: 'users', stats: 'bars' };
const shell = template
  .replace('<span>FFVB</span>', () => stamp.text)
  .replace('id="fresh"', `id="fresh" data-state="${stamp.state}"`)
  .replace(/(<a class="iconbtn appbtn"[^>]+>)/, (_, tag) => tag + icon('phone'))
  .replace(/(<button class="iconbtn" id="theme"[^>]+>)/, (_, tag) => tag + icon('sun'))
  .replace(/<nav class="tabbar"[\s\S]*?<\/nav>/, nav => nav.replace(/(<a [^>]+data-nav="(\w+)">)([^<]+)/g,
    (_, tag, id, label) => tag + icon(navIcons[id]) + `<span>${label}</span>`));
const page = (tags, title, description) => shell
  .replace(markers, () => tags)
  .replace(/<title>[^<]*<\/title>/, () => `<title>${html(title)}</title>`)
  .replace(/<meta name="description" content="[^"]*">/, () => `<meta name="description" content="${html(description)}">`);
const nested = (source, content) => source.replace('<head>', `<head>\n<base href="${matchBase}">`)
  .replace(application, (_, open, close) => open + content + close);
function firstView(data, match, detail = false) {
  if (!match) return '<p>Calendrier en attente de publication.</p>';
  const returnLink = detail ? `<div class="fixture-breadcrumb"><a class="fixture-back" href="./#calendrier">${icon('back')}Calendrier</a><span>Saison ${html(data.source.season)}</span></div>` : '';
  return `<div class="view initial-game">${returnLink}${matchHero(data, match, { detail, staticView: true, now })}</div>`;
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
const inputs = ['assets', 'data', 'calendar', 'manifest.webmanifest'];
await Promise.all(inputs.map(path => cp(new URL(path, root), new URL(path, dist), { recursive: true })));
const headliner = featuredMatch(clubMatches(live), now);
const home = socialPreview(live, headliner, now);
const homeTags = previewTags({ ...home, title: `${club} · Liévin 2`, club, url: site.href, image: new URL(`assets/og.png?v=${home.version}`, site).href });
await writeFile(new URL('assets/og.png', dist), home.png);
await writeFile(new URL('index.html', dist), page(homeTags, `${club} · Liévin 2`, home.description)
  .replace(application, (_, open, close) => open + firstView(live, headliner) + close));

let total = 0;
const currentCodes = {};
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
    const content = firstView(data, match, true);
    await writeFile(new URL('index.html', folder), nested(page(tags, `${preview.title} · ${club}`, preview.description), content));
    await writeFile(new URL('og.png', folder), preview.png);
    const qr = await QRCode.toBuffer(url, { scale: 8 });
    await writeFile(new URL('qr.png', folder), qr);
    if (data === live) currentCodes[path + 'qr.png'] = qr.toString('base64');
    total++;
  }
}
await mkdir(new URL('match/', dist), { recursive: true });
// Un seul téléchargement de secours pour les QR de la saison.
await writeFile(new URL('match/qr.json', dist), JSON.stringify(currentCodes));
// Renouveler les ressources à l’installation quand le jeu de fiches change.
const serviceWorker = await readFile(new URL('sw.js', root), 'utf8');
const revision = createHash('sha256').update(JSON.stringify(currentCodes)).digest('hex').slice(0, 12);
await writeFile(new URL('sw.js', dist), `${serviceWorker}\n// QR ${seasonSlug(live.source.season)} · ${revision}\n`);
await writeFile(new URL('match/offline.html', dist), nested(page('<meta name="robots" content="noindex">', `Match · ${club}`, 'Fiche match hors connexion.'),
  '<p>Cette fiche peut être consultée avec les données disponibles sur cet appareil.</p><a href="./#calendrier">Calendrier</a>'));

const urls = [...canonical].map(url => `<url><loc>${html(url)}</loc></url>`).join('\n');
await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
console.log(`• Site généré dans dist/ · ${total} fiches match · saison ${seasonSlug(live.source.season)}`);
