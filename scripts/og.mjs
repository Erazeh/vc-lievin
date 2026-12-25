import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { kickoff, MATCH_STATUS, matchPhase, teamName } from '../assets/lib.js';

const fonts = ['BigShouldersDisplay-Black.ttf', 'Figtree-SemiBold.ttf', 'Figtree-ExtraBold.ttf']
  .map(name => fileURLToPath(new URL('../assets/fonts/' + name, import.meta.url)));

const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const html = value => String(value).replace(/[&<>"]/g, c => entities[c]);
const upper = value => String(value).toLocaleUpperCase('fr-FR');
const day = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full' });

export function socialPreview(data, match, now = Date.now()) {
  const club = data.config.clubShort || 'VC Liévin';
  const names = [match?.home ?? data.config.team, match?.away].filter(Boolean).map(t => teamName(t, data.config));
  const phase = match && matchPhase(match, now);
  const title = match?.played ? `${names[0]} ${match.sets.join('–')} ${names[1]}` : names.join(' – ');
  const status = match ? MATCH_STATUS[phase] : `Saison ${data.source.season}`;
  const when = match ? day.format(kickoff(match)) : '';
  const time = match?.time ? match.time.replace(':', 'h') : 'horaire à confirmer';
  const line = match?.played && match.setScores?.length ? match.setScores.map(set => set.join('–')).join('  ·  ')
    : match?.postponed ? 'Nouvelle date à confirmer'
      : match ? `${when} · ${time}` : 'Calendrier, résultats et classement';
  const venue = match && (data.venues[match.venue]?.name || match.venueName);
  const description = match
    ? [status, line.replaceAll('  ·  ', ', '), !match.played && !match.postponed && venue].filter(Boolean).join(' · ')
    : 'Calendrier, résultats et classement de Liévin 2.';
  const tag = upper(status);
  const tagWidth = Math.max(210, tag.length * 22);
  const size = Math.min(115, ...names.map(name => Math.floor((match?.played ? 850 : 1050) / (name.length * .55))));
  const rows = names.map((name, i) => {
    const y = 321 + i * 130;
    return `<text x="64" y="${y}" font-family="Big Shoulders Display" font-weight="900" font-size="${size}" fill="#FFF">${html(upper(name))}</text>
    ${match?.played ? `<text x="1136" y="${y}" text-anchor="end" font-family="Big Shoulders Display" font-weight="900" font-size="118" fill="#FFF">${match.sets[i]}</text>` : ''}`;
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">
    <rect width="1200" height="630" fill="#BB122A"/>
    <g transform="translate(860 310) rotate(-12)" fill="none" stroke="#FFF" stroke-opacity=".16" stroke-width="5">
      <rect x="-500" y="-230" width="1000" height="460"/><path d="M-166 -230v460M0 -265v530M166 -230v460"/>
    </g>
    <text x="64" y="82" font-family="Big Shoulders Display" font-weight="900" font-size="52" fill="#FFF">${html(upper(club))}</text>
    <text x="1136" y="82" text-anchor="end" font-family="Figtree" font-weight="600" font-size="23" fill="#FFF">${html(data.source.pouleLabel)}</text>
    <rect x="64" y="124" width="${tagWidth}" height="48" rx="3" fill="#FFF"/>
    <text x="80" y="157" font-family="Figtree" font-weight="800" font-size="25" fill="#A70E24">${html(tag)}</text>
    ${rows}
    <rect y="538" width="1200" height="92" fill="#19151B"/>
    <text x="64" y="595" font-family="Figtree" font-weight="800" font-size="32" fill="#FFF">${html(line)}</text>
    ${match?.journee ? `<text x="1136" y="595" text-anchor="end" font-family="Figtree" font-weight="600" font-size="24" fill="#FFF">JOURNÉE ${match.journee}</text>` : ''}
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
