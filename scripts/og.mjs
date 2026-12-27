import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
import { kickoff, MATCH_STATUS, matchPhase, teamName } from '../assets/lib.js';
import { adviceActive, journey, photoName, scheduleLabel, scoreFor, venueFor, vCity, vName } from '../assets/match.js';

const fonts = ['Anton-Regular.ttf', 'Figtree-SemiBold.ttf', 'Figtree-ExtraBold.ttf']
  .map(name => fileURLToPath(new URL('../assets/fonts/' + name, import.meta.url)));

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const html = value => String(value).replace(/[&<>"]/g, c => entities[c]);
const upper = value => String(value).toLocaleUpperCase('fr-FR');
const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full' });

// Réutiliser les mêmes visuels que les écrans et les affiches de l’équipe.
const photos = new Map();
function background(name) {
  if (!photos.has(name)) {
    const source = new URL(`../assets/photos/${name}-1440.jpg`, import.meta.url);
    photos.set(name, readFileSync(source).toString('base64'));
  }
  return photos.get(name);
}

export function socialPreview(data, match, now = Date.now()) {
  const { config, source } = data;
  const name = teamName(config.team, config);
  const home = match?.home === config.team;
  const opp = match && teamName(home ? match.away : match.home, config);
  const phase = match && matchPhase(match, now);
  const upcoming = phase === 'today' || phase === 'upcoming';
  const p = match?.played ? scoreFor(data, match) : null;
  const score = p && `${p.ours}–${p.theirs}`;
  const title = match ? `${name} ${score || '–'} ${opp}` : name;
  const status = match ? MATCH_STATUS[phase] : `Saison ${source.season}`;
  const time = match?.time?.replace(':', 'h');
  const when = match && !match.postponed ? day.format(kickoff(match)) : '';
  const t = upcoming && journey(data, match);
  const advice = adviceActive(t, now);
  const v = upcoming && venueFor(data, match);
  const place = v && !match.venueGuessed ? [vName(v), vCity(v)].filter(Boolean).join(' · ') : 'Salle à confirmer';
  const sets = p?.sets.map(set => set.join('–')).join('  ·  ');
  const info = upcoming ? [when, time || 'Horaire à confirmer', place, advice && `${t.label} à ${scheduleLabel(t.at, match.date)}`]
    : p ? [p.label, sets, when] : match?.postponed ? ['Nouvelle date à confirmer'] : [when];
  const description = match ? [status, ...info].filter(Boolean).join(' · ') : `Calendrier, résultats et classement de ${name}.`;

  const ribbon = upper(match ? `${home ? 'À domicile' : 'À l’extérieur'} · J${match.journee}` : status);
  const headline = upper(opp || 'Notre saison');
  const label = p ? p.label : upcoming ? advice ? t.label : 'Coup d’envoi' : phase === 'pending' ? 'Résultat' : 'Saison';
  const value = p ? score : upcoming ? advice ? scheduleLabel(t.at, match.date) : time || 'À confirmer'
    : match?.postponed ? 'Match reporté' : match ? 'En attente' : source.season;
  const main = p ? sets || 'Résultat officiel' : upcoming ? `${when}${time ? ' · ' + time : ''}`
    : match?.postponed ? 'Nouvelle date à confirmer' : match ? when : 'Calendrier et classement';
  const sub = p ? `${when}${p.pts ? ` · +${p.pts} point${p.pts > 1 ? 's' : ''}` : ''}` : upcoming ? place : match ? 'Suivre la fiche match' : source.pouleLabel;
  const photo = background(match ? photoName(data, match) : 'home');
  const fit = (s, max, size, factor) => Math.min(size, Math.floor(max / (s.length * factor)));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
    <defs>
      <linearGradient id="shade"><stop stop-color="#000" stop-opacity=".65"/><stop offset=".74" stop-color="#000" stop-opacity="0"/></linearGradient>
      <linearGradient id="floor" x2="0" y2="100%"><stop stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".69"/></linearGradient>
    </defs>
    <rect width="1200" height="630" fill="#101013"/>
    <image width="1200" height="455" preserveAspectRatio="xMidYMid slice" xlink:href="data:image/jpeg;base64,${photo}"/>
    <rect width="1200" height="455" fill="url(#shade)"/>
    <rect y="170" width="1200" height="285" fill="url(#floor)"/>
    <g font-family="Anton" font-weight="400" fill="#FFFAF1">
      <rect x="52" y="46" width="65" height="65" rx="12" fill="#DB0025"/>
      <text x="84" y="95" font-size="35" text-anchor="middle">VCL</text>
      <text x="137" y="98" font-size="48">${html(upper(name))}</text>
      <g transform="translate(60 177) skewX(-9)">
        <rect width="${ribbon.length * 14 + 46}" height="60" rx="2" fill="#DB0025"/>
        <text x="20" y="44" font-size="34" letter-spacing="1">${html(ribbon)}</text>
      </g>
      <text transform="translate(48 399) skewX(-8)" font-size="${fit(headline, 1000, 166, .54)}">${html(headline)}</text>
      <text x="52" y="593" font-size="${fit(value, 387, 95, .53)}">${html(value)}</text>
    </g>
    <g font-family="Figtree" font-weight="800" fill="#FFFAF1">
      <text x="54" y="502" fill="#FF7080" font-size="${fit(label, 390, 24, .69)}">${html(upper(label))}</text>
      <text x="460" y="530" font-size="${fit(main, 685, 36, .57)}">${html(main[0].toLocaleUpperCase('fr-FR') + main.slice(1))}</text>
      <text x="460" y="580" font-size="${fit(sub, 685, 30, .54)}" font-weight="600" fill="#D7D4D0">${html(sub[0].toLocaleUpperCase('fr-FR') + sub.slice(1))}</text>
    </g>
  </svg>`;
  const png = new Resvg(svg, { font: { fontFiles: fonts, loadSystemFonts: false, defaultFontFamily: 'Figtree' } }).render().asPng();
  const version = createHash('sha256').update(png).digest('hex').slice(0, 10);
  return { title, description, png, version };
}

export function previewTags({ title, description, url, image, club }) {
  return `<!-- og:start -->
<link rel="canonical" href="${html(url)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${html(club)}">
<meta property="og:locale" content="fr_FR">
<meta property="og:url" content="${html(url)}">
<meta property="og:title" content="${html(title)}">
<meta property="og:description" content="${html(description)}">
<meta property="og:image" content="${html(image)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${html(title)}">
<meta name="twitter:card" content="summary_large_image">
<!-- og:end -->`;
}
