import {
  kickoff, resultExpectedAt, matchPhase, featuredMatch, matchPath, seasonSlug, teamName, shortName, prettyName, prettyCity, computeStandings, compareRows, applyResult, matchPoints, buildIcs, matchEvent
} from './lib.js';
import { calendarHash, calendarFilters } from './calendar.js';
import { icon } from './icons.js';
import {
  adviceActive, canNavigate, esc, googleAgendaUrl, journey, matchHero, nextTransition, publicationTime, venueFor, vName, vAddr, vCity, mapsUrl, appleUrl, wazeUrl, scheduleLabel, scoreFor, photoName
} from './match.js';
import { QR } from './qr.js';
import { makePoster } from './poster.js';

// ---------- Petits outils ----------

const TZ = 'Europe/Paris';
const siteRoot = new URL('./', document.baseURI);
const routeMatch = location.pathname.slice(siteRoot.pathname.length).match(/^match\/(\d{4}-\d{4})\/([A-Z0-9]+)\/(?:index\.html)?$/);
const fixturePath = m => matchPath(D.source.season, m.code);
const fixtureUrl = m => new URL(fixturePath(m), D.config.siteUrl || siteRoot).href;
const $ = (s, el = document) => el.querySelector(s);
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const fmt = (d, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...o }).format(d);
const longDate = m => cap(fmt(m.ko, { weekday: 'long', day: 'numeric', month: 'long' }));
const shortDate = m => fmt(m.ko, { weekday: 'short', day: 'numeric', month: 'short' });
const hour = t => { if (!t) return 'horaire à confirmer'; const [h, mi] = t.split(':'); return `${+h}h${mi}`; };
const dur = min => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
const plural = (n, one, many = one + 's') => `${n} ${n > 1 ? many : one}`;
const ord = n => (n === 1 ? '1<sup>er</sup>' : `${n}<sup>e</sup>`);
const ordTxt = n => (n === 1 ? '1er' : `${n}e`);
const coef = (a, b) => (b === 0 ? (a > 0 ? '∞' : '–') : (a / b).toFixed(3).replace('.', ','));
const store = {
  get(k) { try { return localStorage.getItem('vcl:' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('vcl:' + k, v); } catch { /* stockage indisponible */ } }
};

const VIEWS = [
  { id: 'accueil', label: 'Accueil', icon: 'home' },
  { id: 'calendrier', label: 'Calendrier', icon: 'calendar' },
  { id: 'classement', label: 'Classement', icon: 'podium' },
  { id: 'adversaires', label: 'Adversaires', icon: 'users' },
  { id: 'stats', label: 'Stats', icon: 'bars' },
  { id: 'app', label: 'Application', icon: 'phone' }
];

// Appareil, mode installé et navigateurs intégrés aux réseaux sociaux (où l'installation est impossible).
const UA = navigator.userAgent;
const IN_APP = [[/Instagram/i, 'Instagram'], [/FBAN|FBAV|FB_IAB/i, 'Facebook'], [/Messenger/i, 'Messenger'], [/Snapchat/i, 'Snapchat'],
  [/LinkedInApp/i, 'LinkedIn'], [/TikTok|musical_ly|BytedanceWebview/i, 'TikTok'], [/Line\//, 'LINE']];
const DEVICE = {
  ios: /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1),
  android: /Android/i.test(UA),
  inApp: IN_APP.find(([re]) => re.test(UA))?.[1] ?? null,
  standalone: matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
};
DEVICE.platform = DEVICE.ios ? 'ios' : DEVICE.android ? 'android' : 'desktop';
DEVICE.iosOtherBrowser = DEVICE.ios && /CriOS|FxiOS|EdgiOS|OPiOS/.test(UA);
const TOPICS = [
  ['reminders', 'Rappels de match', 'La veille à 18h et 3 h avant, avec l\'heure de départ conseillée'],
  ['results', 'Résultats', 'Le score dès que la FFVB le publie, avec la place au classement'],
  ['changes', 'Changements', 'Match déplacé, nouvel horaire ou nouvelle salle'],
  ['referee', 'Arbitrages du club', 'La veille d\'un match que le club doit arbitrer']
];
let installPrompt = null;

const RES = {
  W: { label: 'Victoire', letter: 'V', chip: 'win' },
  W2: { label: 'Victoire au tie-break', letter: 'V', chip: 'win' },
  L1: { label: 'Défaite au tie-break', letter: 'D', chip: 'bonus' },
  L: { label: 'Défaite', letter: 'D', chip: 'loss' }
};

let D; // données brutes (data/data.json)
let M; // modèle dérivé
let dataUnavailable = false;
let archivedMatch = false;
const state = {
  view: 'accueil',
  calMode: store.get('calMode') || 'team',
  calWhen: 'next',
  calWhere: 'all',
  pouleJ: null,
  pouleTeam: '',
  showAll: false,
  trackTeam: null,
  simJ: null,
  sim: {},
  installTab: DEVICE.platform,
  draftTopics: null
};
const push = { sub: null, registered: false, busy: false, error: null, topics: (() => {
  try {
    const saved = JSON.parse(store.get('topics'));
    if (Array.isArray(saved)) return saved;
  } catch { /* réglages locaux illisibles */ }
  return TOPICS.map(t => t[0]);
})() };

// ---------- Modèle ----------

const N = t => teamName(t, D.config);
const S = t => shortName(t, D.config);

function persp(m, team = M.T) {
  const home = m.home === team;
  const r = { home, opp: home ? m.away : m.home };
  if (m.played) {
    r.sf = home ? m.sets[0] : m.sets[1];
    r.sa = home ? m.sets[1] : m.sets[0];
    r.pf = m.points?.[home ? 0 : 1] ?? 0;
    r.pa = m.points?.[home ? 1 : 0] ?? 0;
    r.sets = (m.setScores || []).map(s => (home ? s : [s[1], s[0]]));
    r.win = r.sf > r.sa;
    r.pts = matchPoints(r.sf, r.sa);
    r.code = r.win ? (r.pts === 3 ? 'W' : 'W2') : (r.pts === 1 ? 'L1' : 'L');
  }
  return r;
}

function buildModel() {
  const T = D.config.team;
  const now = Date.now();
  const teams = D.standings.map(s => s.team);
  const matches = D.matches.map(m => ({ ...m, ko: kickoff(m) })).sort((a, b) => a.ko - b.ko);
  const isOurs = m => m.home === T || m.away === T;
  const ours = matches.filter(isOurs);
  const played = matches.filter(m => m.played);
  const model = {
    T, now, teams, matches, ours, played, isOurs,
    byCode: new Map(matches.map(m => [m.code, m])),
    row: t => D.standings.find(s => s.team === t),
    next: ours.find(m => ['today', 'upcoming'].includes(matchPhase(m, now))),
    transition: nextTransition(D, matches, now),
    featured: featuredMatch(ours, now),
    last: ours.filter(m => m.played).at(-1),
    journees: [...new Set(matches.map(m => m.journee))].sort((a, b) => a - b)
  };
  model.history = rankHistory(model);
  // Contrôle : notre recalcul doit retrouver l'ordre officiel (sinon pénalités, forfaits…).
  const recomputed = computeStandings(teams, played).map(r => r.team).join('|');
  model.officialMatches = recomputed === D.standings.map(s => s.team).join('|');
  return model;
}

/** Rang de chaque équipe après chaque semaine où des matchs ont été joués. */
function rankHistory(model) {
  const weekOf = iso => {
    const d = new Date(iso + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  };
  const weeks = [...new Set(model.played.map(m => weekOf(m.date)))].sort();
  return weeks.map(w => {
    const upTo = model.played.filter(m => weekOf(m.date) <= w);
    const inWeek = upTo.filter(m => weekOf(m.date) === w);
    const st = computeStandings(model.teams, upTo);
    return {
      week: w,
      label: fmt(inWeek.at(-1).ko, { day: 'numeric', month: 'short' }),
      rows: Object.fromEntries(st.map(r => [r.team, r]))
    };
  });
}

function form(team, n = 5) {
  return M.played.filter(m => m.home === team || m.away === team).slice(-n).map(m => ({ m, ...persp(m, team) }));
}

function formHTML(team, n = 5, pad = true) {
  const f = form(team, n);
  const cells = f.map(x => `<i class="${x.code}" title="${esc(`${RES[x.code].label} ${x.sf}-${x.sa} ${x.home ? 'contre' : 'à'} ${N(x.opp)} (${shortDate(x.m)})`)}">${RES[x.code].letter}</i>`);
  while (pad && cells.length < n) cells.unshift('<i class="N" title="Pas encore joué">·</i>');
  return `<span class="form" aria-label="Forme : ${esc(f.map(x => RES[x.code].letter).join(' ') || 'aucun match')}">${cells.join('')}</span>`;
}

const venueOf = m => venueFor(D, m);
const homeCity = () => prettyCity(D.venues[D.homeVenue]?.city || 'Liévin');
const floorTxt = f => (f ? cap(f.replace(/^type\s+/i, '').toLowerCase()) : null);

const travel = m => journey(D, m);

const refToken = () => D.config.refereeToken || D.config.team.replace(/\s+\d+$/, '');
const refDuties = () => M.matches.filter(m => !m.played && !m.postponed && !M.isOurs(m) && m.referee
  && new RegExp(`(^|\\s)${refToken()}(\\s|$)`, 'i').test(m.referee) && resultExpectedAt(m) > M.now);

// ---------- Couleurs des clubs ----------

const COLORS = {
  ROUGE: '#D3122B', BLANC: '#FFFFFF', BLEU: '#1D4E9E', MARINE: '#13254B', CIEL: '#5AA9E6', NOIR: '#18171B', JAUNE: '#F4C400',
  OR: '#C9A227', VERT: '#1C7C3E', ORANGE: '#EF7A14', VIOLET: '#6B3FA0', GRIS: '#8C8C8C', BORDEAUX: '#7B1E2E', GRENAT: '#7A1E2A',
  ROSE: '#E2679A', TURQUOISE: '#19A7A0', ARGENT: '#B8B8B8'
};
function clubColors(team) {
  const raw = (D.teams[team]?.colors || '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/BLEU\s+MARINE/g, 'MARINE').replace(/BLEU\s+CIEL/g, 'CIEL');
  const list = raw.split(/[^A-Z]+/).filter(w => COLORS[w]).map(w => COLORS[w]);
  const c1 = list[0] || '#77727E';
  return [c1, list[1] || (c1 === '#FFFFFF' ? '#18171B' : '#FFFFFF')];
}
function luminance(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
}
function badge(team, size = '') {
  const [c1, c2] = clubColors(team);
  const L = luminance(c1);
  const fg = (L + 0.05) / (luminance('#17151B') + 0.05) > 1.05 / (L + 0.05) ? '#17151B' : '#FFFFFF';
  return `<span class="badge${size ? ' badge--' + size : ''}" style="--c1:${c1};--c2:${c2};--fg:${fg}" aria-hidden="true">${esc(S(team))}</span>`;
}
function teamHTML(team, { size = 'sm', link = true, right = false } = {}) {
  const inner = right
    ? `<span class="team__name">${esc(N(team))}</span>${badge(team, size)}`
    : `${badge(team, size)}<span class="team__name">${esc(N(team))}</span>`;
  const cls = `team${team === M.T ? ' is-us' : ''}${right ? ' t-r' : ''}`;
  return link ? `<button type="button" class="${cls} tlink" data-team="${esc(team)}" aria-haspopup="dialog">${inner}</button>` : `<span class="${cls}">${inner}</span>`;
}

// ---------- Composants ----------

function resultChip(p) {
  const r = RES[p.code];
  const bonus = p.code === 'L1' ? ' · +1 pt' : p.code === 'W2' ? ' · 2 pts' : '';
  return `<span class="chip chip--${r.chip}">${r.letter} ${p.sf}-${p.sa}${bonus}</span>`;
}

function previousMeeting(m) {
  const p = persp(m);
  return M.ours.find(x => x !== m && x.code !== m.code && persp(x).opp === p.opp && x.ko < m.ko);
}

// ---------- Rendu général ----------

function render() {
  const match = routeMatch && M.byCode.get(routeMatch[2]);
  const v = routeMatch ? 'match' : state.view;
  document.querySelectorAll('[data-nav]').forEach(a => {
    if (match && a.dataset.nav === 'calendrier') a.setAttribute('href', calendarReturn(match));
    a.setAttribute('aria-current', a.dataset.nav === v || (v === 'match' && a.dataset.nav === 'calendrier') ? 'page' : 'false');
  });
  const views = { accueil: viewHome, calendrier: viewCalendar, classement: viewStandings, adversaires: viewOpponents, stats: viewStats, app: viewApp };
  const page = v === 'match' ? viewFixture(match) : views[v]();
  $('#app').innerHTML = `<div class="view view--${v}">${page}</div>`;
  drawCharts();
  centerRound();
  if (match) {
    const p = persp(match);
    document.title = `${N(M.T)} ${match.played ? p.sf + '–' + p.sa : '–'} ${N(p.opp)} · ${D.config.clubShort}`;
  }
  else if (v === 'accueil') document.title = `${D.config.clubShort ?? 'VC Liévin'} R1`;
  else if (v !== 'match') document.title = `${VIEWS.find(x => x.id === v).label} · ${N(M.T)}`;
  tick();
}

function renderChrome() {
  const fresh = $('#fresh');
  const stamp = publicationTime(D, Date.now(), dataUnavailable);
  fresh.dataset.state = stamp.state;
  fresh.title = stamp.title;
  fresh.innerHTML = stamp.text;
  const ab = $('#appbtn');
  const abLabel = DEVICE.standalone ? 'Notifications' : 'Installer l\'application';
  ab.innerHTML = icon(DEVICE.standalone ? 'bell' : 'phone');
  ab.setAttribute('aria-label', abLabel);
  ab.title = abLabel;
  $('#brand-sub').textContent = D.source.pouleLabel.replace('Régionale 1 Masculins', 'R1 Masculins');
  $('#brand-name').textContent = N(M.T);
  const v = D.venues[D.homeVenue];
  $('#foot').innerHTML = `
    <span>${esc(D.teams[M.T]?.clubName || '')}${D.teams[M.T]?.colors ? ' · ' + esc(cap(D.teams[M.T].colors.toLowerCase())) : ''}${v ? ' · ' + esc(vName(v)) + ', ' + esc(vCity(v)) : ''}</span>
    <span>Source officielle FFVB · <a href="${esc(D.source.calendarUrl)}" target="_blank" rel="noopener">Page FFVB de la poule</a></span>`;
}

// ---------- Accueil ----------

function dataNotice() {
  if (archivedMatch) return '';
  if (!dataUnavailable && Date.now() - Date.parse(D.generatedAt) < 36 * 3600e3) return '';
  const published = fmt(new Date(D.generatedAt), { dateStyle: 'medium', timeStyle: 'short' });
  return `<p class="publication-note">${icon('clock')} Données FFVB du ${esc(published)}${dataUnavailable ? ' · dernière publication disponible' : ''}</p>`;
}

function viewHome() {
  const featured = M.featured;
  const rank = M.row(M.T);
  const upcoming = M.ours.filter(m => !m.played && !m.postponed && m !== featured && matchPhase(m) !== 'pending').slice(0, 2);
  const last = M.last && featured !== M.last ? M.last : null;
  const finished = M.ours.length && M.ours.every(m => m.played);
  const started = Boolean(M.played.length);
  return `
    ${featured ? matchHero(D, featured, { ios: DEVICE.ios }) : '<section class="card"><h1>Liévin 2</h1><p>Le calendrier sera affiché dès sa publication par la FFVB.</p></section>'}
    ${featured && ['pending', 'postponed'].includes(matchPhase(featured)) ? '' : dataNotice()}
    <aside class="home-summary" aria-label="À suivre">
      ${last ? matchPreview(last) : ''}
      <a class="home-rank overview" href="#classement">
        <span class="overview__label">${finished ? 'Classement final' : 'Classement'}${icon('arrow')}</span>
        <span class="overview__score">${started ? ord(rank.rank) : '–'}</span>
        <span class="overview__caption"><b>${started ? plural(rank.pts, 'point') : 'Avant-saison'}</b><small>${started ? `${rank.won} V · ${rank.lost} D` : 'Aucun match joué'}</small></span>
      </a>
      ${upcoming.length ? `<section class="on-deck">
        <a class="overview__label" href="#calendrier?vue=club">À venir${icon('arrow')}</a>
        ${upcoming.map(m => {
          const p = persp(m);
          return `<a href="${esc(fixturePath(m))}"><span>${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))}</span><b>${esc(N(p.opp))}</b><span>${p.home ? 'Dom.' : 'Ext.'}</span><strong>${m.time ? esc(hour(m.time)) : 'À confirmer'}</strong></a>`;
        }).join('')}
      </section>` : `<a class="overview end-season" href="#stats"><span class="overview__label">${finished ? 'Fin de saison' : 'Notre saison'}${icon('arrow')}</span><b>Bilan de l’équipe</b></a>`}
    </aside>
    ${refCard()}
    <div class="cols cols--home">
      ${journeeCard(M.last?.journee ?? featured?.journee)}
      <div class="stack">${appPromo()}${subscribeCard()}</div>
    </div>`;
}

function matchPreview(m) {
  const p = persp(m);
  return `<a class="overview match-preview" href="${esc(fixturePath(m))}">
    <span class="overview__label">Dernier résultat${icon('arrow')}</span>
    <strong class="overview__score">${p.sf}–${p.sa}</strong>
    <span class="overview__caption"><b>${esc(N(p.opp))}</b><small>${esc(shortDate(m))}</small></span>
  </a>`;
}

function viewFixture(m) {
  if (!m || !M.isOurs(m)) return '<div class="card"><h1>Fiche match indisponible</h1><p><a class="link" href="./#calendrier">Voir le calendrier de Liévin 2</a></p></div>';
  const p = persp(m);
  const v = venueOf(m);
  const table = M.row(M.T);
  const phase = matchPhase(m);
  const prev = previousMeeting(m);
  const extra = [];
  if (v && !m.postponed) {
    if (v.note) extra.push(['Accès', esc(cap(v.note.toLowerCase()))]);
    if (v.floor || v.capacity) extra.push(['Salle', esc([floorTxt(v.floor), v.capacity && v.capacity + ' places'].filter(Boolean).join(' · '))]);
    if (m.played) extra.push(['Lieu', esc([vName(v), vCity(v)].filter(Boolean).join(' · '))]);
    if (!m.played && !p.home && !m.venueGuessed && v.driveKm != null) extra.push(['Distance depuis ' + homeCity(), Math.round(v.driveKm) + ' km']);
  }
  if (m.referee && !m.postponed) extra.push(['Arbitrage', esc(prettyName(m.referee))]);
  if (m.played && m.points?.some(Boolean)) extra.push(['Points marqués', `${p.pf} – ${p.pa}`]);
  extra.push(['Référence FFVB', esc(m.code)]);
  const back = calendarReturn(m);
  return `
    <div class="fixture-breadcrumb"><a class="fixture-back" href="${esc(back)}" data-back-calendar>${icon('back')}Calendrier</a><span>Saison ${esc(D.source.season)}</span></div>
    ${matchHero(D, m, { detail: true, ios: DEVICE.ios })}
    ${['pending', 'postponed'].includes(phase) ? '' : dataNotice()}
    <div class="cols cols--2">
      <div class="stack">
        ${prev ? `<a class="card meeting" href="${esc(fixturePath(prev))}">
          <span><b>Match aller</b><small>${prev.postponed ? 'Reporté' : esc(longDate(prev))}</small></span>
          ${prev.played ? resultChip(persp(prev)) : ''}${icon('right')}
        </a>` : ''}
        ${scoutCard(m)}
      </div>
      <div class="stack">
        <section class="card fixture-card">
          <h2 class="card__title">La rencontre</h2>
          <dl class="facts">${extra.map(([key, val]) => `<div><dt>${esc(key)}</dt><dd>${val}</dd></div>`).join('')}</dl>
          ${!archivedMatch && !m.played && !m.postponed && phase !== 'pending' ? '<a class="link" href="./#notifications">Activer les rappels et résultats</a>' : ''}
        </section>
        <section class="card fixture-card"><h2 class="card__title">Liévin au classement</h2>
          ${m.rankAtPublication && m.rankAtPublication.before !== m.rankAtPublication.after ? `<p>De la ${ordTxt(m.rankAtPublication.before)} à la ${ordTxt(m.rankAtPublication.after)} place lors de la publication du score.</p>` : ''}
          <p><b>${ord(table.rank)}</b> · ${plural(table.pts, 'point')} au dernier classement FFVB de cette saison.</p>
          ${!archivedMatch ? '<a class="link" href="./#classement">Voir le classement</a>' : ''}
        </section>
        <section class="card fixture-card"><h2 class="card__title">Lien et affiche</h2>
          <div class="btns">
            <button type="button" class="btn" data-action="copy" data-text="${esc(fixtureUrl(m))}">${icon('copy')}Copier le lien</button>
            ${!m.postponed && phase !== 'pending' ? `<button type="button" class="btn" data-action="poster" data-kind="${m.played ? 'result' : 'next'}" data-code="${esc(m.code)}">${icon('image')}Créer une affiche</button>` : ''}
          </div>
          <details class="fixture-qr">
            <summary>Afficher le QR code</summary>
            <img loading="lazy" src="${esc(fixturePath(m))}qr.png" width="160" height="160" alt="QR code de la fiche match">
            <a class="link" href="${esc(fixturePath(m))}qr.png" download="qr-${esc(m.code)}.png">Télécharger le QR code</a>
          </details>
        </section>
      </div>
    </div>
    ${archivedMatch ? `<p class="publication-note">Archive FFVB · ${esc(D.source.season)}</p>` : ''}`;
}

/** Choix de l'application de navigation, plus l'adresse à copier. */
function routeMenu(m) {
  const v = venueOf(m);
  if (!canNavigate(v) || m.venueGuessed || m.postponed) return;
  const apple = appleUrl(v);
  const t = travel(m);
  const dlg = $('#sheet');
  dlg.innerHTML = `<div class="sheet__in">
    <button type="button" class="iconbtn sheet__close" data-action="close" aria-label="Fermer">${icon('x')}</button>
    <h2 class="card__title">Itinéraire</h2>
    <p><b>${esc(vName(v))}</b><br><span class="muted">${esc(vAddr(v))}${v.note ? ' · ' + esc(cap(v.note.toLowerCase())) : ''}</span></p>
    ${t?.drive ? `<p class="small">${dur(t.drive)} de route depuis ${esc(homeCity())}${t.km == null ? '' : ` · ${Math.round(t.km)} km`}${adviceActive(t, Date.now()) ? ` · <b>départ conseillé ${scheduleLabel(t.at, m.date)}</b>` : ''}</p>` : ''}
    <div class="btns">
      <a class="btn btn--primary" href="${esc(mapsUrl(v))}" target="_blank" rel="noopener">${icon('nav')}Google Maps</a>
      ${wazeUrl(v) ? `<a class="btn" href="${esc(wazeUrl(v))}" target="_blank" rel="noopener">${icon('car')}Waze</a>` : ''}
      <a class="btn" href="${esc(apple)}" target="_blank" rel="noopener">${icon('pin')}Plans (Apple)</a>
      <button class="btn" type="button" data-action="copy" data-confirm="Adresse copiée" data-text="${esc([vName(v), vAddr(v)].filter(Boolean).join(', '))}">${icon('copy')}Copier l’adresse</button>
    </div>
  </div>`;
  presentSheet(dlg);
}

/** Ce qui départage deux équipes à égalité de points (règlement FFVB). */
function tieReason(ahead, behind) {
  if (ahead.won !== behind.won) return 'au nombre de victoires';
  const ratio = (a, b) => (b ? a / b : Infinity);
  if (ratio(ahead.setsFor, ahead.setsAgainst) !== ratio(behind.setsFor, behind.setsAgainst)) return 'au coefficient de sets';
  return 'au coefficient de points';
}

/** Course au maintien (ou à la montée) : n'apparaît que si les zones sont renseignées dans site.config.json. */
function raceCard() {
  const z = D.config.zones || {};
  const st = D.standings;
  const n = st.length;
  const r = M.row(M.T);
  const rel = z.relegation || 0, pro = z.promotion || 0;
  const mode = rel && r.rank > n - rel - 3 ? 'down' : pro && r.rank <= pro + 2 ? 'up' : null;
  if (!mode || !r.played || M.ours.every(m => m.played)) return '';
  const total = (n - 1) * 2;
  const line = mode === 'down' ? n - rel : pro; // dernière place à l'abri / dernière place qualificative
  const inZone = mode === 'down' ? r.rank > line : r.rank <= line;
  const pivot = mode === 'down' ? (inZone ? st[line - 1] : st[line]) : (inZone ? st[line] : st[line - 1]);
  if (!pivot) return '';
  const gap = Math.abs(r.pts - pivot.pts);
  const field = mode === 'down' ? st.slice(Math.max(0, n - rel - 3)) : st.slice(0, Math.min(n, pro + 3));
  const rivals = new Set(field.map(s => s.team).filter(t => t !== M.T));
  const left = M.ours.filter(m => !m.played);
  const sixPointers = left.filter(m => !m.postponed && matchPhase(m) !== 'pending' && rivals.has(persp(m).opp));
  const oppRank = team => {
    const rest = M.matches.filter(m => !m.played && (m.home === team || m.away === team));
    const ranks = rest.map(m => M.row(m.home === team ? m.away : m.home).rank);
    return ranks.length ? ranks.reduce((a, b) => a + b, 0) / ranks.length : null;
  };
  const proj = field.map(s => ({ ...s, proj: s.played ? Math.round((s.pts / s.played) * total) : 0, cal: oppRank(s.team) }))
    .sort((a, b) => b.proj - a.proj || a.rank - b.rank);
  const status = mode === 'down'
    ? (inZone ? `<span class="chip chip--bonus">En zone de descente</span> ${gap ? `à ${plural(gap, 'pt')} de la ${ordTxt(line)} place` : `à égalité de points avec le ${ordTxt(line)}, devancé ${tieReason(pivot, r)}`} (${esc(N(pivot.team))})`
      : `<span class="chip chip--win">Hors zone</span> ${gap ? `${plural(gap, 'pt')} d'avance sur la ${ordTxt(line + 1)} place` : `à égalité de points avec le ${ordTxt(line + 1)}, devant ${tieReason(r, pivot)}`} (${esc(N(pivot.team))})`)
    : (inZone ? `<span class="chip chip--win">Place qualificative</span> ${plural(gap, 'pt')} d'avance sur le ${ordTxt(line + 1)}`
      : `<span class="chip">Hors place qualificative</span> à ${plural(gap, 'pt')} de la ${ordTxt(line)} place`);
  return `<section class="card" aria-labelledby="race-t">
    <div class="card__head"><h2 class="card__title" id="race-t">${mode === 'down' ? 'Course au maintien' : 'Course à la montée'}</h2><span class="eyebrow">${mode === 'down' ? `Descente : ${rel > 1 ? `${ordTxt(n - rel + 1)} à ${ordTxt(n)}` : ordTxt(n)}` : `Montée : ${pro > 1 ? `1er à ${ordTxt(pro)}` : '1er'}`}</span></div>
    <p class="small">${status}.</p>
    <p class="small muted" style="margin-top:4px">${plural(left.length, 'match', 'matchs')} à jouer, ${left.length * 3} points en jeu.</p>
    ${sixPointers.length ? `<div class="stack" style="gap:6px;margin-top:12px"><span class="eyebrow">Confrontations directes</span>${sixPointers.map(m => {
      const pp = persp(m);
      return `<div class="result-line small"><span>${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))} · ${pp.home ? 'contre' : 'à'} ${esc(N(pp.opp))}</span><span class="muted">${ordTxt(M.row(pp.opp).rank)}</span></div>`;
    }).join('')}</div>` : ''}
    <div class="tablewrap race-table"><table>
      <thead><tr><th class="t-left">Équipe</th><th title="Points aujourd'hui">Pts</th><th title="Projection en fin de saison">Fin</th><th title="Classement moyen des adversaires restants (petit = calendrier difficile)">Adv.</th></tr></thead>
      <tbody>${proj.map(s => `<tr class="mini${s.team === M.T ? ' us' : ''}"><td class="t-left">${teamHTML(s.team)}</td><td>${s.pts}</td><td class="pts">${s.proj}</td><td>${s.cal ? s.cal.toFixed(1).replace('.', ',') + '<span class="muted">e</span>' : '–'}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note" style="margin-top:8px">Projection indicative : points par match × ${total} matchs. « Adv. » indique le rang moyen des adversaires restants. Un chiffre bas indique des adversaires mieux classés.</p>
  </section>`;
}

function drawCharts() {
  const b = $('[data-chart="bump"]');
  if (b) b.innerHTML = bumpChart(M.history, b.clientWidth);
  const r = $('[data-chart="rose"]');
  if (r) r.innerHTML = roseChart(r.clientWidth);
}
function centerRound() {
  const selected = $('.jtabs [aria-pressed="true"]');
  if (!selected) return;
  const tabs = selected.parentElement;
  tabs.scrollLeft = selected.offsetLeft - (tabs.clientWidth - selected.clientWidth) / 2;
}

let resizeT;
window.addEventListener('resize', () => {
  clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    if (!M) return;
    centerRound();
    drawCharts();
  }, 100);
});

function tick() {
  const now = Date.now();
  if (M && now >= M.transition) {
    M = buildModel();
    renderChrome();
    renderWhenReady();
    return;
  }
  const el = $('[data-count]');
  if (!el) return;
  const seconds = Math.max(0, Math.ceil((+el.dataset.count - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  const value = n => String(n).padStart(2, '0');
  const duration = minutes >= 60 ? `${Math.floor(minutes / 60)} h ${value(minutes % 60)} min`
    : minutes ? `${minutes} min ${value(seconds % 60)} s` : `${seconds} s`;
  if (el.textContent !== duration) el.textContent = duration;
}

function scoutCard(m) {
  const opp = persp(m).opp;
  const r = M.row(opp);
  const theirs = form(opp, 3).reverse();
  const common = M.teams.filter(t => t !== opp && t !== M.T).map(t => {
    const ourM = M.played.filter(x => M.isOurs(x) && persp(x).opp === t).at(-1);
    const theirM = M.played.filter(x => (x.home === opp || x.away === opp) && persp(x, opp).opp === t).at(-1);
    return ourM && theirM ? { t, us: persp(ourM), them: persp(theirM, opp) } : null;
  }).filter(Boolean);
  return `
  <section class="card" aria-labelledby="scout-t">
    <div class="card__head"><h2 class="card__title" id="scout-t">L'adversaire</h2><button class="link tlink" type="button" data-team="${esc(opp)}">Fiche complète</button></div>
    <div class="tcard__head">${badge(opp, 'lg')}<div><div class="tcard__name">${esc(N(opp))}</div><div class="tcard__club">${esc(D.teams[opp]?.clubName || '')}</div></div></div>
    <div class="kpis" style="margin-top:14px">
      <div class="kpi"><b>${ord(r.rank)}</b><span>${plural(r.pts, 'point')}</span></div>
      <div class="kpi"><b class="num">${r.won}–${r.lost}</b><span>victoires – défaites</span></div>
      <div class="kpi"><b class="num">${r.setsFor}–${r.setsAgainst}</b><span>sets</span></div>
    </div>
    <div class="stack" style="gap:8px;margin-top:14px">
      <div class="result-line"><span class="eyebrow">Forme</span>${formHTML(opp)}</div>
      ${theirs.map(x => `<div class="result-line small"><span>${x.home ? 'contre' : 'à'} ${esc(N(x.opp))}</span>${resultChip(x)}</div>`).join('')}
      ${common.length ? `<hr class="divider" style="margin:6px 0"><span class="eyebrow">Adversaires communs</span>
        ${common.map(c => `<div class="result-line small"><span>${esc(N(c.t))}</span><span class="btns" style="gap:6px"><span class="muted">nous</span>${resultChip(c.us)}<span class="muted">eux</span>${resultChip(c.them)}</span></div>`).join('')}` : ''}
    </div>
  </section>`;
}

function prowHTML(m) {
  const us = M.isOurs(m);
  const mid = m.played
    ? `<b>${m.sets[0]}<span class="muted"> - </span>${m.sets[1]}</b><span class="when">${esc(shortDate(m))}</span>`
    : m.postponed ? '<b class="small">Reporté</b>'
      : `<b class="small" style="font:700 15px var(--body)">${matchPhase(m) === 'pending' ? 'En attente' : esc(hour(m.time))}</b><span class="when">${esc(shortDate(m))}</span>`;
  const v = venueOf(m);
  return `<div class="prow${us ? ' is-us' : ''}">
    <span class="when mono">${esc(m.code)}</span>
    ${teamHTML(m.home, { right: true })}
    ${us ? `<a class="mid" data-meeting="${esc(m.code)}" href="${esc(fixturePath(m))}"><span class="sr">Fiche ${esc(N(m.home))} – ${esc(N(m.away))} · </span>${mid}</a>` : `<span class="mid">${mid}</span>`}
    ${teamHTML(m.away)}
    ${!m.played && !m.postponed && v ? `<span class="when" style="grid-column:2/-1">${icon('pin', 'i-inline')} ${esc(vName(v))}${v.city ? ', ' + esc(vCity(v)) : ''}${m.referee ? ` · Arbitrage : ${esc(prettyName(m.referee))}` : ''}</span>` : ''}
  </div>`;
}

function journeeCard(j) {
  if (!j) return '';
  const list = M.matches.filter(m => m.journee === j);
  const completed = list.filter(m => m.played).length;
  return `
  <section class="card card--flush" aria-labelledby="jt">
    <div class="card__head"><h2 class="card__title" id="jt">Le point sur la journée ${j}</h2><a class="link" href="#calendrier?vue=poule&amp;j=${j}">Toutes les journées</a></div>
    <p class="round-status small muted">${plural(completed, 'résultat publié', 'résultats publiés')} sur ${list.length} rencontres</p>
    <div class="mlist" style="margin-top:6px">${list.map(prowHTML).join('')}</div>
  </section>`;
}

function progressHTML() {
  const segs = M.ours.map(m => {
    const p = persp(m);
    const cls = m.played ? (p.win ? 'W' : p.code === 'L1' ? 'L1' : 'L') : (m === M.next ? 'next' : '');
    const tip = m.postponed ? `J${m.journee} · ${N(p.opp)} · Match reporté`
      : m.played ? `J${m.journee} · ${RES[p.code].label} ${p.sf}-${p.sa} ${p.home ? 'contre' : 'à'} ${N(p.opp)}`
        : `J${m.journee} · ${shortDate(m)} ${p.home ? 'contre' : 'à'} ${N(p.opp)}`;
    return `<i class="${cls}" title="${esc(tip)}"></i>`;
  });
  return `<div class="progress"><div class="progress__bar" role="img" aria-label="${M.ours.filter(m => m.played).length} matchs joués sur ${M.ours.length}">${segs.join('')}</div>
    <div class="legend"><span><i class="form"><i class="W">V</i></i>Victoire</span><span><i class="form"><i class="L1">D</i></i>Défaite 2-3 (1 pt)</span><span><i class="form"><i class="L">D</i></i>Défaite</span></div></div>`;
}

function refCard() {
  const list = refDuties();
  if (!list.length) return '';
  return `
  <section class="card" aria-labelledby="ref-t">
    <div class="card__head"><h2 class="card__title" id="ref-t">Arbitrages du club</h2>${icon('whistle', 'i-head')}</div>
    <p class="note" style="margin-bottom:10px">La FFVB désigne le club « ${esc(prettyName(refToken()))} » pour arbitrer ${list.length > 1 ? 'ces matchs' : 'ce match'} de la poule.</p>
    <div class="stack" style="gap:10px">${list.map(m => {
      const v = venueOf(m);
      return `<div class="vsline small"><b>${esc(N(m.home))} – ${esc(N(m.away))}</b><span class="muted">${esc(longDate(m))} · ${esc(hour(m.time))}${v ? ' · ' + esc(vName(v)) + (v.city ? ', ' + esc(vCity(v)) : '') : ''}</span></div>`;
    }).join('')}</div>
  </section>`;
}

function calUrls() {
  const slug = D.config.team.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  // L'adresse publique du site (siteUrl) sert aussi depuis un aperçu hébergé ailleurs.
  const https = new URL(`calendar/${slug}.ics`, D.config.siteUrl || location.href).href;
  return { https, webcal: https.replace(/^https?:/, 'webcal:'), google: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(https.replace(/^https?:/, 'webcal:'))}` };
}

function subscribeCard() {
  const u = calUrls();
  return `
  <section class="card" aria-labelledby="sub-t">
    <div class="card__head"><h2 class="card__title" id="sub-t">Dans votre agenda</h2>${icon('calendar', 'i-head')}</div>
    <p class="small" style="margin-bottom:12px">L’abonnement ajoute les matchs de la saison. Les changements d’horaire apparaissent à la prochaine synchronisation de votre agenda.</p>
    <div class="btns">
      <a class="btn btn--primary" href="${esc(u.webcal)}">${icon('calplus')}iPhone, Mac, Outlook</a>
      <a class="btn" href="${esc(u.google)}" target="_blank" rel="noopener">Google Agenda</a>
      <button class="btn" type="button" data-action="copy" data-text="${esc(u.https)}">Copier le lien</button>
    </div>
  </section>`;
}

// ---------- Calendrier ----------

function viewCalendar() {
  const team = state.calMode === 'team';
  return `
  <div class="pagehead">
    <div><p class="page-caption">${esc(D.source.season)} · ${team ? esc(N(M.T)) : 'Poule ' + esc(D.source.poule)}</p><h1>Calendrier</h1></div>
    <button class="btn switch-mode" type="button" data-calmode="${team ? 'poule' : 'team'}">${icon(team ? 'users' : 'ball')}${team ? 'Toute la poule' : 'Notre équipe'}</button>
  </div>
  ${team ? teamCalendar() : pouleCalendar()}`;
}

function teamCalendar() {
  const when = { next: m => !m.played, played: m => m.played, all: () => true }[state.calWhen];
  const where = { all: () => true, home: m => persp(m).home, away: m => !persp(m).home }[state.calWhere];
  const list = M.ours.filter(m => when(m) && where(m));
  if (state.calWhen === 'played') list.reverse();
  const opts = [['next', 'À venir'], ['played', 'Joués'], ['all', 'Tous']];
  const locations = [['all', 'Partout'], ['home', 'Domicile'], ['away', 'Extérieur']];
  let month = '';
  const rows = list.map(m => {
    const mo = m.postponed ? 'Nouvelle date à confirmer' : cap(fmt(m.ko, { month: 'long', year: 'numeric' }));
    const head = mo !== month ? `<h2 class="monthhead">${esc(mo)}</h2>` : '';
    month = mo;
    return head + matchRow(m);
  }).join('');
  return `
  <div class="cols cols--home">
    <section class="schedule-list" aria-label="Matchs de l’équipe">
      <div class="calendar-controls">
        <div class="seg" role="group" aria-label="Période">
          ${opts.map(([k, l]) => `<button type="button" data-cal="calWhen" data-val="${k}" aria-pressed="${state.calWhen === k}">${l}</button>`).join('')}
        </div>
        <label class="where"><span class="sr">Lieu des matchs</span>
          <select id="where">${locations.map(([k, l]) => `<option value="${k}"${state.calWhere === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
        </label>
      </div>
      <span role="status" class="sr">${plural(list.length, 'match affiché', 'matchs affichés')}</span>
      <div class="mlist">${rows || `<div class="empty"><p>Aucun match pour ces filtres.</p><button class="link tlink" type="button" data-action="reset-calendar">Voir tous les matchs</button></div>`}</div>
    </section>
    <div class="stack">
      <section class="card"><div class="card__head"><h2 class="card__title">Notre saison</h2><span class="eyebrow">${M.ours.filter(m => m.played).length} / ${M.ours.length} matchs</span></div>${progressHTML()}</section>
      ${subscribeCard()}
      ${tripsCard()}
    </div>
  </div>`;
}

function matchRow(m) {
  const p = persp(m);
  const t = travel(m);
  const phase = matchPhase(m);
  const isNext = m === M.next;
  const hint = m.postponed ? 'Reporté' : m.played ? RES[p.code].label
    : phase === 'pending' ? 'Résultat en attente'
      : !m.time ? 'Heure à confirmer'
        : adviceActive(t, M.now) ? `${p.home ? 'Arrivée' : 'Départ'} ${scheduleLabel(t.at, m.date)}` : '';
  const result = m.played ? `${p.sf}–${p.sa}` : m.postponed || !m.time ? '—' : hour(m.time);
  return `<a class="match-line${isNext ? ' is-next' : ''}" data-meeting="${esc(m.code)}" href="${esc(fixturePath(m))}">
    <span class="datebox">${m.postponed ? icon('clock') : `<span>${esc(fmt(m.ko, { weekday: 'short' }).replace('.', ''))}</span><b>${esc(fmt(m.ko, { day: '2-digit' }))}</b>`}</span>
    <span class="match-line__summary">
      <b>${esc(N(p.opp))}</b>
      <span>${p.home ? 'Domicile' : 'Extérieur'}${hint ? ' · ' + esc(hint) : ''}</span>
    </span>
    <span class="match-line__score${m.played ? ' ' + RES[p.code].chip : ''}">
      <span class="sr">${m.played ? 'Score' : m.postponed ? '' : 'Coup d’envoi'}</span>${esc(result)}
      <small>${isNext && phase !== 'pending' ? 'Prochain' : 'J' + m.journee}</small>
    </span>
    ${icon('right')}
  </a>`;
}

// Le lien de la fiche reste canonique, quels que soient les filtres choisis.
function rememberCalendar(link) {
  const filters = state.calMode === 'poule' && !state.pouleTeam
    ? { ...state, pouleJ: M.byCode.get(link.dataset.meeting)?.journee }
    : state;
  const hash = calendarHash(filters, link.dataset.meeting);
  const top = link.getBoundingClientRect().top;
  history.replaceState({ ...history.state, calendar: { hash, top } }, '', hash);
  try { sessionStorage.setItem('vcl:calendar', JSON.stringify({ hash, top, target: link.href })); } catch {}
}

function calendarReturn(m) {
  if (archivedMatch) return './#calendrier';
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem('vcl:calendar')); } catch {}
  if (saved?.target === location.href && document.referrer.split('#')[0] === siteRoot.href) {
    const params = calendarFilters(saved.hash, M);
    if (params.focus === m.code) return './' + calendarHash(params, m.code);
  }
  return './' + calendarHash({ calMode: 'team', calWhen: m.played ? 'played' : 'next', calWhere: 'all' }, m.code);
}

function readCalendar() {
  const preferred = store.get('calMode') === 'poule' ? 'poule' : 'team';
  const { focus, ...filters } = calendarFilters(location.hash, M, preferred);
  Object.assign(state, filters);
  return focus;
}

function restoreCalendar(code) {
  if (!code) return;
  const link = document.querySelector(`[data-meeting="${CSS.escape(code)}"]`);
  if (!link) return;
  let saved = history.state?.calendar;
  if (!saved) {
    try { saved = JSON.parse(sessionStorage.getItem('vcl:calendar')); } catch {}
  }
  const top = saved?.hash === location.hash ? saved.top : null;
  link.focus({ preventScroll: true });
  if (Number.isFinite(top) && top >= 0 && top < innerHeight - 80) {
    window.scrollBy(0, link.getBoundingClientRect().top - top);
  } else link.scrollIntoView({ block: 'center' });
}

function updateCalendar(selector) {
  history.replaceState(null, '', calendarHash(state));
  render();
  $(selector)?.focus({ preventScroll: true });
}

function pouleCalendar() {
  const current = M.next?.journee ?? M.journees.find(j => M.matches.some(m => m.journee === j && !m.played)) ?? M.journees.at(-1);
  const j = state.pouleJ ?? current;
  const list = M.matches.filter(m => (state.pouleTeam ? m.home === state.pouleTeam || m.away === state.pouleTeam : m.journee === j));
  return `
  <section class="card card--flush">
    <div class="toolbar" style="padding:14px 18px;border-bottom:1px solid var(--line)">
      ${state.pouleTeam ? `<span class="small"><b>${esc(N(state.pouleTeam))}</b> · ${plural(list.length, 'match', 'matchs')}</span>` : `<div class="jtabs" role="group" aria-label="Journée">${M.journees.map(x => {
        const done = M.matches.filter(m => m.journee === x).every(m => m.played);
        return `<button type="button" data-j="${x}" aria-pressed="${x === j}" class="${done ? 'done' : ''}" title="Journée ${x}">J${x}</button>`;
      }).join('')}</div>`}
      <label class="small"><span class="sr">Filtrer par équipe</span>
        <select id="poule-team"><option value="">Toutes les équipes</option>${M.teams.map(t => `<option value="${esc(t)}"${state.pouleTeam === t ? ' selected' : ''}>${esc(N(t))}</option>`).join('')}</select>
      </label>
    </div>
    <div class="mlist">${list.map(prowHTML).join('') || '<p class="empty">Calendrier de la poule en attente de publication.</p>'}</div>
  </section>`;
}

// ---------- Classement ----------

function rankBrief() {
  if (!M.played.length) return '<p class="muted">Les positions évolueront dès les premiers résultats de la poule.</p>';
  const r = M.row(M.T);
  const ahead = D.standings.filter(t => t.rank < r.rank);
  const tied = D.standings.filter(t => t.team !== M.T && t.pts === r.pts);
  const target = ahead.filter(t => t.pts > r.pts).at(-1);
  const names = list => new Intl.ListFormat('fr', { type: 'conjunction' }).format(list.map(t => N(t.team)));
  const facts = [];
  if (tied.length && r.played) facts.push('À égalité avec ' + names(tied));
  if (target) facts.push(`À ${plural(target.pts - r.pts, 'point')} de ${names(ahead.filter(t => t.pts === target.pts))}`);
  return `<section class="posbox" aria-label="Notre position">
    <strong class="posbox__rank">${ord(r.rank)}</strong>
    <div><b>${esc(N(M.T))} · ${plural(r.pts, 'point')}</b><p>${plural(r.played, 'match joué', 'matchs joués')} · ${r.won} V · ${r.lost} D</p></div>
    ${facts.length ? `<div class="gaps">${facts.map(f => `<p>${esc(f)}</p>`).join('')}</div>` : ''}
  </section>`;
}

function evolution(hist) {
  if (!hist.length) return '';
  const t = M.teams.includes(state.trackTeam) ? state.trackTeam : M.T;
  return `<section class="card" aria-labelledby="evolution-title">
    <div class="card__head">
      <h2 class="card__title" id="evolution-title">Évolution des places</h2>
      ${hist.length > 1 ? `<label class="chart-filter"><span class="sr">Équipe à suivre</span>
        <select id="track-team">${M.teams.map(team => `<option value="${esc(team)}"${team === t ? ' selected' : ''}>${esc(N(team))}</option>`).join('')}</select>
      </label>` : ''}
    </div>
    ${hist.length > 1 ? `<div class="chartbox" data-chart="bump"></div>
      <p class="note">Rangs recalculés à partir des résultats, semaine par semaine.</p>
      <details class="data-details"><summary>Parcours de ${esc(N(t))}</summary>
        <table><thead><tr><th class="t-left">Date</th><th>Place</th><th>Points</th></tr></thead>
          <tbody>${hist.map(h => `<tr><td class="t-left">${esc(h.label)}</td><td>${ord(h.rows[t].rank)}</td><td>${h.rows[t].pts}</td></tr>`).join('')}</tbody>
        </table>
      </details>` : '<p class="empty">La courbe apparaîtra après la deuxième semaine de matchs.</p>'}
  </section>`;
}

function viewStandings() {
  const hist = M.history;
  const prev = hist.length > 1 ? hist.at(-2).rows : null;
  const z = D.config.zones || {};
  const n = D.standings.length;
  const rows = D.standings.map(s => {
    const was = prev?.[s.team]?.rank;
    const delta = was ? was - s.rank : 0;
    const zone = z.promotion && s.rank <= z.promotion ? ' zone-up' : z.relegation && s.rank > n - z.relegation ? ' zone-down' : '';
    return `<tr class="${s.team === M.T ? 'us' : ''}${zone}">
      <td class="rk">${s.rank}${delta ? `<span class="delta ${delta > 0 ? 'up' : 'down'}" title="${delta > 0 ? 'Gagne' : 'Perd'} ${Math.abs(delta)} place${Math.abs(delta) > 1 ? 's' : ''} depuis la semaine précédente">${delta > 0 ? '▲' : '▼'}${Math.abs(delta)}</span>` : ''}</td>
      <td class="t-left">${teamHTML(s.team)}</td>
      <td class="pts">${s.pts}</td><td>${s.played}</td><td>${s.won}</td><td>${s.lost}</td>
      <td class="col-x">${s.r30 || '·'}</td><td class="col-x">${s.r31 || '·'}</td><td class="col-x">${s.r32 || '·'}</td><td class="col-x">${s.r23 || '·'}</td><td class="col-x">${s.r13 || '·'}</td><td class="col-x">${s.r03 || '·'}</td>
      <td class="col-x">${s.setsFor}-${s.setsAgainst}</td><td class="col-x">${s.setsRatio != null ? s.setsRatio.toFixed(3).replace('.', ',') : coef(s.setsFor, s.setsAgainst)}</td>
      <td class="col-x">${s.ptsFor}-${s.ptsAgainst}</td><td class="col-x">${s.ptsRatio != null ? s.ptsRatio.toFixed(3).replace('.', ',') : coef(s.ptsFor, s.ptsAgainst)}</td>
      <td class="col-form">${formHTML(s.team)}</td>
    </tr>`;
  }).join('');
  return `
  <div class="pagehead">
    <div><p class="page-caption">R1 · ${esc(D.source.season)} · FFVB</p><h1>Classement</h1></div>
    <button type="button" class="btn btn--sm only-mobile" data-action="showall" aria-pressed="${state.showAll}">${state.showAll ? 'Vue compacte' : 'Vue détaillée'}</button>
  </div>
  ${rankBrief()}
  <section class="card card--flush ranking">
    ${state.showAll ? '<p class="note ranking-hint">Faire défiler le tableau pour voir les coefficients et la forme.</p>' : ''}
    <div class="tablewrap${state.showAll ? ' show-all' : ''}" tabindex="0" role="region" aria-label="Classement officiel de la poule"><table>
      <caption class="sr">${esc(D.source.pouleLabel)} · ${M.played.length} matchs joués sur ${M.matches.length}</caption>
      <thead><tr><th>#</th><th class="t-left">Équipe</th><th title="Points">Pts</th><th title="Joués">J</th><th title="Victoires">V</th><th title="Défaites">D</th>
        <th class="col-x">3-0</th><th class="col-x">3-1</th><th class="col-x">3-2</th><th class="col-x">2-3</th><th class="col-x">1-3</th><th class="col-x">0-3</th>
        <th class="col-x" title="Sets pour – contre">Sets</th><th class="col-x" title="Coefficient sets">Coef S</th><th class="col-x" title="Points pour – contre">Points</th><th class="col-x" title="Coefficient points">Coef P</th><th class="col-form">Forme</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div class="legend">
      ${z.promotion ? '<span><i class="zkey zkey--up"></i>Montée</span>' : ''}${z.relegation ? '<span><i class="zkey zkey--down"></i>Descente</span>' : ''}
      <span><span class="form"><i class="W">V</i></span>3-0 / 3-1 · 3 pts</span><span><span class="form"><i class="W2">V</i></span>3-2 · 2 pts</span><span><span class="form"><i class="L1">D</i></span>2-3 · 1 pt</span><span><span class="form"><i class="L">D</i></span>1-3 / 0-3 · 0 pt</span>
    </div>
  </section>
  ${raceCard()}
  ${evolution(hist)}
  ${simCard()}
  <section class="card"><div class="card__head"><h2 class="card__title">Comment se fait le classement</h2></div>
    <dl class="facts">
      <div><dt>Points par match</dt><dd>Victoire 3-0 ou 3-1 : 3 pts · Victoire 3-2 : 2 pts · Défaite 2-3 : 1 pt · Défaite 1-3 ou 0-3 : 0 pt</dd></div>
      <div><dt>En cas d'égalité</dt><dd>1. nombre de victoires · 2. coefficient sets (gagnés ÷ perdus) · 3. coefficient points (marqués ÷ encaissés)</dd></div>
    </dl>
    ${M.officialMatches ? '' : '<p class="note" style="margin-top:10px">Le classement officiel diffère du simple calcul des résultats (pénalité ou forfait possible) : la colonne Pts reprend toujours la FFVB.</p>'}
  </section>`;
}

function bumpChart(hist, width) {
  const W = Math.max(300, Math.round(width)), narrow = W < 520;
  const H = Math.round(Math.min(340, Math.max(250, W * 0.42))), pl = 26, pr = narrow ? 46 : 140, pt = 12, pb = 30;
  const n = M.teams.length, k = hist.length;
  const x = i => pl + 8 + i * ((W - pr - pl - 16) / (k - 1));
  const y = r => pt + (r - 1) * ((H - pt - pb) / (n - 1));
  const tracked = M.teams.includes(state.trackTeam) ? state.trackTeam : M.T;
  const order = [...M.teams.filter(t => t !== tracked), tracked];
  const grid = Array.from({ length: n }, (_, i) => `<line class="grid" x1="${pl}" x2="${W - pr + 4}" y1="${y(i + 1)}" y2="${y(i + 1)}"/><text x="${pl - 8}" y="${y(i + 1) + 4}" text-anchor="end">${i + 1}</text>`).join('');
  const step = Math.max(1, Math.ceil(55 / (x(1) - x(0))));
  const xl = hist.map((h, i) => i !== k - 1 && (i % step || k - 1 - i < step) ? '' : `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(h.label)}</text>`).join('');
  const lines = order.map(t => {
    const pts = hist.map((h, i) => [x(i), y(h.rows[t].rank), h.rows[t]]);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    const us = t === tracked;
    const last = pts.at(-1);
    return `<g class="tl${us ? ' us' : ''}" data-hl="${esc(t)}">
      <path class="tline" d="${d}"/>
      ${pts.map((p, i) => `<circle class="tdot" cx="${p[0]}" cy="${p[1]}" r="${us ? 4.5 : 3.5}"/><circle class="hit" cx="${p[0]}" cy="${p[1]}" r="11" data-tip="${esc(`<b>${esc(N(t))}</b><br>${ordTxt(p[2].rank)} après le ${esc(hist[i].label)} · ${plural(p[2].pts, 'pt')}`)}"/>`).join('')}
      <text x="${W - pr + 12}" y="${last[1] + 4}" class="${us ? 'lbl-us' : ''}">${esc(narrow ? S(t) : N(t))}</text>
    </g>`;
  }).join('');
  return `<svg class="chart bump" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Évolution du classement de chaque équipe">${grid}${xl}${lines}</svg>`;
}

const SIM_RESULTS = ['3-0', '3-1', '3-2', '2-3', '1-3', '0-3'];

function simCard() {
  const remaining = M.matches.filter(m => !m.played && !m.postponed);
  const open = [...new Set(remaining.map(m => m.journee))].sort((a, b) => a - b);
  if (!open.length) return '';
  const j = open.includes(state.simJ) ? state.simJ : open.includes(M.next?.journee) ? M.next.journee : open[0];
  const list = remaining.filter(m => m.journee === j);
  const base = D.standings.map(s => ({ ...s }));
  const rows = new Map(base.map(r => [r.team, r]));
  const available = new Set(remaining.map(m => m.code));
  const simulated = Object.entries(state.sim).filter(([code]) => available.has(code));
  for (const [code, res] of simulated) {
    const m = M.byCode.get(code);
    const [a, b] = res.split('-').map(Number);
    applyResult(rows.get(m.home), a, b);
    applyResult(rows.get(m.away), b, a);
  }
  const proj = [...rows.values()];
  if (simulated.length) proj.sort(compareRows);
  const rank = proj.findIndex(r => r.team === M.T) + 1;
  return `
  <section class="card projection" aria-labelledby="sim-t">
    <div class="card__head"><h2 class="card__title" id="sim-t">Simulateur</h2>
      <label class="small"><span class="sr">Journée à simuler</span><select id="sim-j">${open.map(x => `<option value="${x}"${x === j ? ' selected' : ''}>Journée ${x}</option>`).join('')}</select></label>
    </div>
    <div class="projection-head${simulated.length ? ' has-score' : ''}">
      <span role="status" aria-atomic="true"><small>${simulated.length ? 'Projection' : 'Position actuelle'} · ${esc(N(M.T))}</small><b>${ord(rank)} · ${plural(rows.get(M.T).pts, 'point')}</b></span>
      ${simulated.length ? '<button type="button" class="link tlink" data-action="simreset">Réinitialiser</button>' : ''}
    </div>
    <div class="cols cols--2" style="gap:24px"><div>
    <p class="note" style="margin-bottom:6px">Choisissez les scores sur une ou plusieurs journées. Appuyez à nouveau sur un score pour l’annuler. Le classement officiel reste inchangé.</p>
    <div>${list.map(m => `<div class="simrow">${teamHTML(m.home, { right: true, link: false })}
      <div class="seg" role="group" aria-label="Score ${esc(N(m.home))} – ${esc(N(m.away))}">${SIM_RESULTS.map(r => `<button type="button" data-sim="${m.code}" data-res="${r}" aria-pressed="${state.sim[m.code] === r}">${r}</button>`).join('')}</div>
      ${teamHTML(m.away, { link: false })}</div>`).join('')}</div>
    </div><div class="projection-result">
    <div class="toolbar" style="margin-bottom:6px"><span class="eyebrow">Classement projeté · ${plural(simulated.length, 'match simulé', 'matchs simulés')}</span>
    </div>
    <div class="tablewrap"><table>
      <thead><tr><th>#</th><th class="t-left">Équipe</th><th>Pts</th><th>Écart</th></tr></thead>
      <tbody>${proj.map((r, i) => {
        const d = r.rank - (i + 1);
        return `<tr class="mini${r.team === M.T ? ' us' : ''}"><td class="rk">${i + 1}</td><td class="t-left">${teamHTML(r.team, { link: false })}</td><td class="pts">${r.pts}</td>
          <td>${d ? `<span class="delta ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span>` : '<span class="muted">=</span>'}</td></tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="note" style="margin-top:8px">Simulation sur les points, victoires et sets. Le coefficient points n'est pas simulé.</p>
    </div></div>
  </section>`;
}

// Laisser les boutons et la zone annoncée par le lecteur d’écran en place.
function updateProjection() {
  const view = document.createElement('template');
  view.innerHTML = simCard();
  const header = $('.projection-head');
  const next = $('.projection-head', view.content);
  header.className = next.className;
  $('[role="status"]', header).innerHTML = $('[role="status"]', next).innerHTML;
  $('button', header)?.remove();
  if ($('button', next)) header.append($('button', next));
  $('.projection-result').replaceWith($('.projection-result', view.content));
  for (const button of document.querySelectorAll('[data-sim]')) {
    button.setAttribute('aria-pressed', state.sim[button.dataset.sim] === button.dataset.res);
  }
}

// ---------- Adversaires ----------

function viewOpponents() {
  const opps = M.teams.filter(t => t !== M.T);
  const ahead = M.ours.filter(m => !m.played && !m.postponed && matchPhase(m) !== 'pending');
  const nextVs = t => ahead.find(m => persp(m).opp === t);
  opps.sort((a, b) => (nextVs(a)?.ko ?? Infinity) - (nextVs(b)?.ko ?? Infinity));
  return `
  <div class="pagehead">
    <div><p class="page-caption">${esc(D.source.season)} · ${opps.length} équipes</p><h1>Adversaires</h1></div>
    <button class="btn" type="button" data-action="trips">${icon('route')}Trajets</button>
  </div>
  <div class="teams-grid">${opps.map(t => teamCard(t, nextVs(t), nextVs(t) === ahead[0] && !!ahead.length)).join('')}</div>
  <div class="cols cols--2" id="trips" tabindex="-1">
    <section class="card"><div class="card__head"><h2 class="card__title">Rose des déplacements</h2><span class="eyebrow">Depuis ${esc(homeCity())}</span></div>
      <div class="chartbox" data-chart="rose"></div>
      <p class="note">Les cercles indiquent la distance à vol d’oiseau par pas de 25 km. Les durées correspondent aux trajets en voiture.</p>
      <details class="data-details"><summary>Liste des salles principales</summary>
        <dl class="venue-list">${opps.map(t => {
          const v = D.venues[D.teams[t]?.mainVenue];
          return `<div><dt>${esc(S(t))} · ${esc(N(t))}</dt><dd>${v ? esc([vName(v), vCity(v), v.driveMin ? dur(v.driveMin) : ''].filter(Boolean).join(' · ')) : 'Salle à confirmer'}</dd></div>`;
        }).join('')}</dl>
      </details>
    </section>
    ${tripsCard()}
  </div>`;
}

function teamCard(t, next, featured) {
  const r = M.row(t);
  const v = D.venues[D.teams[t]?.mainVenue];
  const meet = M.ours.filter(m => persp(m).opp === t);
  const previous = meet.filter(m => m.played).at(-1);
  const pending = meet.find(m => !m.played);
  const target = next || pending || previous;
  const label = next ? `${cap(shortDate(next))} · ${persp(next).home ? 'Domicile' : 'Extérieur'}`
    : pending ? pending.postponed ? 'Match reporté' : 'Résultat en attente' : 'Dernière rencontre';
  return `
  <article class="card tcard${featured ? ' next-team' : ''}">
    <button type="button" class="tcard__open" data-team="${esc(t)}" aria-haspopup="dialog"><span class="sr">Fiche de </span>
      <span class="tcard__head">${badge(t, 'lg')}
        <span><span class="tcard__name">${esc(N(t))}</span><span class="tcard__club">${esc(D.teams[t]?.clubName || '')}</span></span>
        <span class="tcard__rank"><b>${ord(r.rank)}</b><span>${plural(r.pts, 'pt')}</span></span>
      </span>
      <span class="tcard__row"><span class="eyebrow">Forme</span>${formHTML(t)}</span>
      ${previous ? `<span class="tcard__row"><span class="eyebrow">Notre ${next ? 'aller' : 'dernier match'}</span>${resultChip(persp(previous))}</span>` : ''}
      ${v ? `<span class="tcard__row small"><span class="muted">${icon('pin', 'i-inline')} ${esc(vCity(v))}</span>${v.driveMin ? `<span class="num">${dur(v.driveMin)} de route</span>` : ''}</span>` : ''}
    </button>
    ${target ? `<a class="tcard__match" href="${esc(fixturePath(target))}">${featured ? '<b>Prochain</b>' : ''}<span>${esc(label)}</span>${icon('arrow')}</a>` : ''}
  </article>`;
}

function tripsCard() {
  const trips = M.ours.filter(m => !m.postponed && !persp(m).home).map(m => ({ m, v: venueOf(m) })).filter(x => x.v);
  if (!trips.length) return '';
  const km = trips.reduce((s, x) => s + (x.v.driveKm || 0) * 2, 0);
  const min = trips.reduce((s, x) => s + (x.v.driveMin || 0) * 2, 0);
  const left = trips.filter(x => !x.m.played && matchPhase(x.m) !== 'pending');
  return `
  <section class="card card--flush" aria-labelledby="trip-t">
    <div class="card__head"><h2 class="card__title" id="trip-t">Déplacements</h2><span class="eyebrow">${trips.length} à l'extérieur</span></div>
    <div class="kpis" style="margin:12px 18px 6px">
      <div class="kpi"><b class="num">${Math.round(km).toLocaleString('fr-FR')}<small>km</small></b><span>aller-retour sur la saison</span></div>
      <div class="kpi"><b class="num">${Math.round(min / 60)}<small>h</small></b><span>de route au total</span></div>
    </div>
    <div class="tablewrap"><table class="t-wrap">
      <thead><tr><th class="t-left">Date</th><th class="t-left">Chez</th><th>Route</th><th>Départ</th></tr></thead>
      <tbody>${(left.length ? left : trips).map(({ m, v }) => {
        const t = travel(m);
        return `<tr><td class="t-left">${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))}</td><td class="t-left">${teamHTML(persp(m).opp)}</td><td>${v.driveMin ? dur(v.driveMin) : '–'}</td><td><b>${adviceActive(t, M.now) ? scheduleLabel(t.at, m.date) : '–'}</b></td></tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="note" style="padding:10px 18px 14px">Départ calculé pour arriver ${D.config.arrivalBufferMinutes ?? 60} min avant le coup d'envoi, trajet depuis ${esc(vName(D.venues[D.homeVenue] || { name: homeCity() }))}.</p>
  </section>`;
}

function roseChart(width) {
  const o = D.venues[D.homeVenue];
  if (o?.lat == null || o.lon == null) return '<p class="empty">Coordonnées des salles indisponibles.</p>';
  const pts = M.teams.filter(t => t !== M.T).map(t => {
    const v = D.venues[D.teams[t]?.mainVenue];
    if (v?.lat == null || v.lon == null) return null;
    const kx = (v.lon - o.lon) * 111.32 * Math.cos((o.lat * Math.PI) / 180), ky = (v.lat - o.lat) * 110.57;
    return { t, v, kx, ky, d: Math.hypot(kx, ky) };
  }).filter(Boolean);
  if (!pts.length) return '<p class="empty">Aucune salle géolocalisée pour le moment.</p>';
  // Les points restent géographiques. Les légendes ont leurs propres couloirs,
  // triés du nord au sud, même quand les salles sont très proches.
  const sides = [pts.filter(p => p.kx < 0), pts.filter(p => p.kx >= 0)];
  const W = Math.max(270, Math.round(width));
  const H = Math.max(290, Math.min(440, W), ...sides.map(side => 44 * side.length + 36));
  const cx = W / 2, cy = H / 2, R = Math.min(cx - 62, cy - 25);
  const max = Math.max(25, Math.ceil(Math.max(...pts.map(p => p.d)) / 25) * 25);
  const sc = R / max;
  const rings = [];
  for (let d = 25; d <= max; d += 25) rings.push(`<circle class="ring" cx="${cx}" cy="${cy}" r="${d * sc}"/>`);
  const dots = [], lines = [];
  sides.forEach((side, index) => {
    const lx = index ? W - 3 : 3;
    const anchor = index ? 'end' : 'start';
    const spacing = Math.min(58, (H - 46) / Math.max(1, side.length - 1));
    side.sort((a, b) => b.ky - a.ky).forEach(({ t, v, kx, ky }, i) => {
      const x = cx + kx * sc, y = cy - ky * sc;
      const ly = cy + (i - (side.length - 1) / 2) * spacing;
      const tip = `<b>${esc(N(t))}</b><br>${esc(vName(v))}, ${esc(vCity(v))}`;
      lines.push(`<path d="M${x},${y} L${index ? W - 54 : 54},${ly}" stroke="var(--line-strong)" fill="none"/>`);
      dots.push(`<g><circle cx="${x}" cy="${y}" r="4" fill="var(--ink)" stroke="var(--card)" stroke-width="1.5"/>
        <text x="${lx}" y="${ly - 1}" text-anchor="${anchor}" class="lbl-strong">${esc(S(t))}</text>
        <text x="${lx}" y="${ly + 13}" text-anchor="${anchor}">${v.driveMin ? dur(v.driveMin) : '–'}</text>
        <circle class="hit" cx="${x}" cy="${y}" r="10" data-tip="${esc(tip)}"/></g>`);
    });
  });
  return `<svg class="chart rose" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Salles principales autour de ${esc(homeCity())}, nord en haut. Détail disponible dans la liste des salles.">
    ${rings.join('')}
    <path class="axis" d="M${cx},${cy - R - 6}V${cy + R + 6}M${cx - R - 6},${cy}H${cx + R + 6}" stroke-dasharray="1 5"/>
    <text x="${cx}" y="14" text-anchor="middle" class="lbl-strong">N</text>
    ${lines.join('')}${dots.join('')}
    <circle cx="${cx}" cy="${cy}" r="5" fill="var(--red)" stroke="var(--card)" stroke-width="1.5"/>
    <text x="${cx + 9}" y="${cy + 19}" class="lbl-us">${esc(homeCity())}</text>
    <text x="${cx}" y="${H - 6}" text-anchor="middle">${max} km</text>
  </svg>`;
}

function openTeam(t) {
  const r = M.row(t);
  const info = D.teams[t] || {};
  const list = M.matches.filter(m => m.home === t || m.away === t);
  const venues = [info.mainVenue, info.backupVenue].filter(Boolean).map(k => D.venues[k]).filter(Boolean);
  const meet = M.ours.filter(m => persp(m).opp === t);
  const dlg = $('#sheet');
  dlg.innerHTML = `<div class="sheet__in">
    <button type="button" class="iconbtn sheet__close" data-action="close" aria-label="Fermer">${icon('x')}</button>
    <div class="tcard__head">${badge(t, 'lg')}<div><h2 class="tcard__name" style="font-size:30px">${esc(N(t))}</h2><div class="tcard__club">${esc(info.clubName || '')}${info.colors ? ' · ' + esc(cap(info.colors.toLowerCase())) : ''}</div></div></div>
    <div class="kpis">
      <div class="kpi"><b>${ord(r.rank)}</b><span>${plural(r.pts, 'point')}</span></div>
      <div class="kpi"><b class="num">${r.won}–${r.lost}</b><span>V – D</span></div>
      <div class="kpi"><b class="num">${r.setsFor}–${r.setsAgainst}</b><span>sets</span></div>
      <div class="kpi"><b class="num">${r.ptsFor}–${r.ptsAgainst}</b><span>points</span></div>
    </div>
    <div class="result-line"><span class="eyebrow" aria-hidden="true">Forme</span>${formHTML(t)}</div>
    ${t !== M.T && meet.length ? `<div class="stack" style="gap:8px"><span class="eyebrow">Nos matchs contre ${esc(N(t))}</span>${meet.map(m => {
      const p = persp(m);
      return `<a class="result-line small" href="${esc(fixturePath(m))}"><span>${m.postponed ? 'Match reporté' : esc(longDate(m))} · ${p.home ? 'chez nous' : 'chez eux'}</span>${m.played ? resultChip(p) : m.postponed ? '' : `<span>${esc(hour(m.time))}</span>`}</a>`;
    }).join('')}</div>` : ''}
    ${venues.length ? `<div class="stack" style="gap:10px"><span class="eyebrow">Salles</span>${venues.map((v, i) => `
      <div class="vsline small"><b>${esc(vName(v))}${i ? ' <span class="muted">(repli)</span>' : ''}</b><span class="muted">${esc(vAddr(v))}${[floorTxt(v.floor), v.capacity && v.capacity + ' places'].filter(Boolean).map(x => ' · ' + esc(x)).join('')}</span>
      <span class="btns">${canNavigate(v) ? `<a class="btn btn--sm" href="${esc(DEVICE.ios ? appleUrl(v) : mapsUrl(v))}" target="_blank" rel="noopener">${icon('nav')}Itinéraire</a>` : 'Adresse à confirmer'}${v.driveMin && t !== M.T ? `<span class="small muted" style="align-self:center">${dur(v.driveMin)} depuis ${esc(homeCity())}</span>` : ''}</span></div>`).join('')}</div>` : ''}
    <div class="card card--flush"><div class="card__head"><h3 class="card__title" style="font-size:18px">${t === M.T ? 'Notre saison' : 'Leur saison'}</h3></div><div class="mlist" style="margin-top:6px">${list.map(prowHTML).join('')}</div></div>
    ${info.website ? `<a class="btn" href="${esc(info.website)}" target="_blank" rel="noopener">${icon('ext')}Site du club</a>` : ''}
  </div>`;
  presentSheet(dlg, true);
}

// ---------- Statistiques ----------

function viewStats() {
  const ours = M.ours.filter(m => m.played).map(m => ({ m, ...persp(m) }));
  if (!ours.length) return `<div class="pagehead"><div><h1>Statistiques</h1></div></div><section class="card"><p class="empty">Les statistiques apparaîtront après le premier match.</p></section>`;
  const sets = ours.flatMap(x => x.sets.map((s, i) => ({ s, i, x })));
  const sw = ours.reduce((a, x) => a + x.sf, 0), sl = ours.reduce((a, x) => a + x.sa, 0);
  const pf = sets.reduce((a, x) => a + x.s[0], 0), pa = sets.reduce((a, x) => a + x.s[1], 0);
  const average = p => sets.length ? (p / sets.length).toFixed(1).replace('.', ',') : '–';
  const tb = ours.filter(x => x.sf + x.sa === 5);
  const close = sets.filter(z => Math.abs(z.s[0] - z.s[1]) === 2);
  const split = home => { const l = ours.filter(x => x.home === home); return { n: l.length, w: l.filter(x => x.win).length, pts: l.reduce((a, x) => a + x.pts, 0), sf: l.reduce((a, x) => a + x.sf, 0), sa: l.reduce((a, x) => a + x.sa, 0) }; };
  const H = split(true), A = split(false);
  const bySet = [0, 1, 2, 3, 4].map(i => { const l = sets.filter(z => z.i === i); return { i, n: l.length, w: l.filter(z => z.s[0] > z.s[1]).length }; }).filter(b => b.n);
  const r = M.row(M.T);
  const tieWins = tb.filter(x => x.win).length;
  const closeWins = close.filter(z => z.s[0] > z.s[1]).length;
  const featuredCount = tb.length || r.won;
  const featuredLabel = tb.length ? 'matchs en cinq sets' : 'matchs gagnés';
  return `
  <div class="pagehead">
    <div><p class="page-caption">${esc(N(M.T))} · ${esc(D.source.season)}</p><h1>Statistiques</h1></div>
    <a class="btn" href="#calendrier?vue=club&amp;periode=played">Résultats ${icon('arrow')}</a>
  </div>
  <div class="stats-lead">
    <section class="stat-photo">
      <img src="assets/photos/result-800.webp" width="800" height="533" alt="">
      <h2><strong>${featuredCount} <span>sur</span> ${ours.length}</strong>${featuredLabel}</h2>
      <p>${tb.length ? `${plural(tieWins, 'tie-break gagné', 'tie-breaks gagnés')} · ${plural(tb.length - tieWins, 'perdu', 'perdus')}` : 'Aucun tie-break cette saison'}</p>
    </section>
    <div class="kpis season-kpis">
      <div class="kpi"><b>${r.won} <small>sur</small> ${ours.length}</b><span>matchs gagnés</span></div>
      <div class="kpi"><b>${r.pts}</b><span>points au classement</span></div>
      <div class="kpi"><b>${sw + sl ? Math.round(sw / (sw + sl) * 100) + ' %' : '–'}</b><span>de sets gagnés · ${sw} sur ${sw + sl}</span></div>
      <div class="kpi"><b>${close.length ? `${closeWins} <small>sur</small> ${close.length}` : '–'}</b><span>sets serrés gagnés</span></div>
      <div class="kpi"><b>${average(pf)}</b><span>points marqués par set</span></div>
      <div class="kpi"><b>${average(pa)}</b><span>points encaissés par set</span></div>
    </div>
  </div>
  <p class="note stat-note">Un set serré se termine avec deux points d’écart, tie-break compris. ${sets.length !== sw + sl ? `Les moyennes portent sur les ${sets.length} sets dont le détail est disponible.` : ''}</p>
  <div class="cols cols--2">
    <section class="card"><div class="card__head"><h2 class="card__title">Domicile et extérieur</h2></div>
      <div class="tablewrap"><table class="split-table"><thead><tr><th class="t-left">Lieu</th><th title="Matchs joués">J</th><th title="Victoires">V</th><th>Pts</th><th>Sets</th></tr></thead><tbody>
        <tr><td class="t-left">Domicile</td><td>${H.n}</td><td>${H.w}</td><td>${H.pts}</td><td>${H.sf}–${H.sa}</td></tr>
        <tr><td class="t-left">Extérieur</td><td>${A.n}</td><td>${A.w}</td><td>${A.pts}</td><td>${A.sf}–${A.sa}</td></tr>
      </tbody></table></div>
    </section>
    <section class="card"><div class="card__head"><h2 class="card__title">Sets gagnés</h2></div>
      <div class="bars by-set">${bySet.map(b => `<div class="bar"><span>${b.i === 4 ? 'Tie-break' : `Set ${b.i + 1}`}</span><span class="bar__track"><span class="bar__fill" style="width:${(b.w / b.n) * 100}%"></span></span><span class="bar__val">${b.w}/${b.n}</span></div>`).join('') || '<p class="note">Détail des sets indisponible.</p>'}</div>
    </section>
  </div>
  <section class="card">
    <div class="card__head"><h2 class="card__title">Écart de points par set</h2><span class="eyebrow">Au-dessus de zéro · set gagné</span></div>
    ${sets.length ? `<div class="tablewrap" tabindex="0" role="region" aria-label="Écarts par match, graphique défilant"><div class="chartbox" id="margins">${marginChart(ours.filter(x => x.sets.length))}</div></div>
      <details class="data-details"><summary>Scores de chaque set</summary>
        <div class="set-list">${ours.map(x => `<a href="${esc(fixturePath(x.m))}"><b>J${x.m.journee} · ${esc(N(x.opp))}</b><span>${x.sets.map(set => set.join('–')).join(' · ') || 'Indisponible'}</span></a>`).join('')}</div>
      </details>` : '<p class="empty">Détail des sets indisponible.</p>'}
  </section>
  ${recordsCard(true)}
  <div class="cols cols--2">
    ${rankBars('Attaque', 'Points marqués par set', s => s.ptsFor / Math.max(1, s.setsFor + s.setsAgainst), true)}
    ${rankBars('Défense', 'Points encaissés par set (moins = mieux)', s => s.ptsAgainst / Math.max(1, s.setsFor + s.setsAgainst), false)}
  </div>
  ${recordsCard(false)}`;
}

function marginChart(list) {
  const bw = 16, gap = 4, mg = 26, pl = 30, pt = 10, pb = 44, H = 230;
  let maxAbs = 10;
  for (const x of list) for (const s of x.sets) maxAbs = Math.max(maxAbs, Math.abs(s[0] - s[1]));
  maxAbs = Math.ceil(maxAbs / 5) * 5;
  const y0 = pt + (H - pt - pb) / 2, k = (H - pt - pb) / 2 / maxAbs;
  const yv = v => y0 - v * k;
  let cx = pl + 6;
  const groups = list.map(x => {
    const start = cx;
    const bars = x.sets.map((s, i) => {
      const v = s[0] - s[1];
      const bx = cx; cx += bw + gap;
      const y1 = yv(v), r = Math.min(4, Math.abs(y1 - y0));
      const d = v >= 0
        ? `M${bx},${y0}V${y1 + r}Q${bx},${y1} ${bx + r},${y1}H${bx + bw - r}Q${bx + bw},${y1} ${bx + bw},${y1 + r}V${y0}Z`
        : `M${bx},${y0}V${y1 - r}Q${bx},${y1} ${bx + r},${y1}H${bx + bw - r}Q${bx + bw},${y1} ${bx + bw},${y1 - r}V${y0}Z`;
      const tip = `<b>${i === 4 ? 'Tie-break' : 'Set ' + (i + 1)} · ${s[0]}-${s[1]}</b><br>${x.home ? 'contre' : 'à'} ${esc(N(x.opp))}, ${esc(shortDate(x.m))}`;
      return `<path d="${d}" fill="${v > 0 ? 'var(--win)' : 'var(--loss)'}"/><rect class="hit" x="${bx - 2}" y="${pt}" width="${bw + 4}" height="${H - pt - pb}" data-tip="${esc(tip)}"/>`;
    }).join('');
    const mid = (start + cx - gap) / 2;
    cx += mg - gap;
    return `${bars}<text x="${mid}" y="${H - pb + 18}" text-anchor="middle" class="lbl-strong">${esc(S(x.opp))}</text><text x="${mid}" y="${H - pb + 32}" text-anchor="middle">${RES[x.code].letter} ${x.sf}-${x.sa}</text>`;
  }).join('');
  const W = Math.max(cx, 320);
  const ticks = [];
  for (let v = -maxAbs; v <= maxAbs; v += 5) ticks.push(`<line class="${v === 0 ? 'axis' : 'grid'}" x1="${pl}" x2="${W}" y1="${yv(v)}" y2="${yv(v)}"/><text x="${pl - 6}" y="${yv(v) + 4}" text-anchor="end">${v > 0 ? '+' + v : v}</text>`);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="width:${W}px;max-width:none" role="img" aria-label="Écart de points de chaque set joué">${ticks.join('')}${groups}</svg>`;
}

function rankBars(title, sub, val, highIsGood) {
  const rows = D.standings.filter(s => s.played).map(s => ({ t: s.team, v: val(s) })).sort((a, b) => (highIsGood ? b.v - a.v : a.v - b.v));
  if (!rows.length) return '';
  const max = Math.max(...rows.map(r => r.v));
  return `<section class="card"><div class="card__head"><h2 class="card__title">${esc(title)}</h2><span class="eyebrow">${esc(sub)}</span></div>
    <div class="bars">${rows.map((r, i) => `<div class="bar${r.t === M.T ? ' is-us' : ''}"><span class="team__name">${i + 1}. ${esc(N(r.t))}</span><span class="bar__track"><span class="bar__fill" style="width:${(r.v / (max || 1)) * 100}%"></span></span><span class="bar__val">${r.v.toFixed(1).replace('.', ',')}</span></div>`).join('')}</div>
  </section>`;
}

function bigWin(m) {
  const homeWon = m.sets[0] > m.sets[1];
  const [w, l] = homeWon ? [m.home, m.away] : [m.away, m.home];
  const [sw, sl] = homeWon ? m.sets : [m.sets[1], m.sets[0]];
  const [pw, pl] = m.points ? homeWon ? m.points : [m.points[1], m.points[0]] : [0, 0];
  return ['Plus large victoire', `${sw}-${sl}`, `${N(w)} ${homeWon ? 'contre' : 'à'} ${N(l)} · J${m.journee} (${pw}-${pl})`];
}

function recordsCard(ours) {
  const pool = ours ? M.played.filter(M.isOurs).map(m => {
    if (m.home === M.T) return m;
    const p = persp(m);
    return { ...m, home: M.T, away: p.opp, points: [p.pf, p.pa], sets: [p.sf, p.sa], setScores: p.sets };
  }) : M.played;
  if (!pool.length) return '';
  const allSets = pool.flatMap(m => (m.setScores || []).map((s, i) => ({ m, s, i })));
  const longest = allSets.reduce((a, b) => (!a || b.s[0] + b.s[1] > a.s[0] + a.s[1] ? b : a), null);
  const margin = m => m.points ? Math.abs(m.points[0] - m.points[1]) : 0;
  const closest = pool.filter(m => m.points?.some(p => p > 0)).reduce((a, b) => (!a || margin(b) < margin(a) ? b : a), null);
  const big = pool.reduce((a, b) => (Math.abs(b.sets[0] - b.sets[1]) * 1000 + margin(b) > Math.abs(a.sets[0] - a.sets[1]) * 1000 + margin(a) ? b : a));
  const five = pool.filter(m => m.sets[0] + m.sets[1] === 5).length;
  const lbl = m => `${N(m.home)} – ${N(m.away)} · J${m.journee}`;
  const items = [
    ...(longest ? [['Set le plus long', `${longest.s[0]}-${longest.s[1]}`, `${lbl(longest.m)}, ${longest.i === 4 ? 'tie-break' : 'set ' + (longest.i + 1)}`]] : []),
    ...(closest ? [['Match le plus serré', `${closest.points[0]}-${closest.points[1]}`, `${lbl(closest)} (${closest.sets[0]}-${closest.sets[1]})`]] : []),
    ...(ours ? [] : [bigWin(big)]),
    ['Matchs en 5 sets', `${five}/${pool.length}`, ours ? 'matchs de Liévin allés au tie-break' : 'matchs de la poule allés au tie-break']
  ];
  return `<section class="card"><div class="card__head"><h2 class="card__title">${ours ? 'Nos records' : 'Records de la poule'}</h2></div>
    <div class="records">${items.map(([k, v, s]) => `<div class="record"><span class="eyebrow">${esc(k)}</span><b class="num">${esc(v)}</b><span class="small muted">${esc(s)}</span></div>`).join('')}</div></section>`;
}

// ---------- Actions ----------

function presentSheet(dlg, team = false) {
  const heading = $('h2', dlg);
  heading.id = 'sheet-title';
  dlg.setAttribute('aria-labelledby', heading.id);
  dlg.classList.toggle('team-sheet', team);
  dlg.insertAdjacentHTML('beforeend', '<div class="toast" role="status" aria-live="polite"></div>');
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  $('.sheet__close', dlg).focus({ preventScroll: true });
}

function toast(msg) {
  const el = $('dialog[open] .toast') || $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(el.timer);
  el.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

async function copy(text, done = 'Lien copié') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { window.prompt?.('Copiez ce texte :', text); }
}

function shareText(m) {
  const phase = matchPhase(m);
  const p = persp(m);
  const v = venueOf(m);
  const t = travel(m);
  const teams = `${N(M.T)} ${m.played ? p.sf + '–' + p.sa : '–'} ${N(p.opp)}`;
  const header = `🏐 ${teams} · ${p.home ? 'Domicile' : 'Extérieur'} · J${m.journee}`;
  const lines = [header];
  if (m.postponed) lines.push('Match reporté · nouvelle date à confirmer');
  else if (m.played) {
    lines.push(`${scoreFor(D, m).label} · ${longDate(m)}`, p.sets.map(set => set.join('–')).join(' · '));
  } else if (phase === 'pending') lines.push(`${longDate(m)} · Résultat en attente`);
  else {
    lines.push(`${m.rescheduled ? 'Nouvel horaire · ' : ''}${longDate(m)} · ${m.time ? 'Coup d’envoi à ' + hour(m.time) : 'Heure à confirmer'}`);
    if (adviceActive(t, Date.now())) lines.push(`${t.label} à ${scheduleLabel(t.at, m.date)}`);
    lines.push(v && !m.venueGuessed ? [vName(v), vAddr(v)].filter(Boolean).join(', ') : 'Salle à confirmer');
  }
  return [...lines, fixtureUrl(m)].filter(Boolean).join('\n');
}

async function share(m) {
  const text = shareText(m);
  if (navigator.share) {
    try { await navigator.share({ title: `${N(M.T)} – ${N(persp(m).opp)}`, text: text.slice(0, text.lastIndexOf('\n')), url: fixtureUrl(m) }); return; }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  copy(text, 'Infos du match copiées');
}

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

function agendaMenu(m) {
  if (!['upcoming', 'today'].includes(matchPhase(m))) return;
  const g = googleAgendaUrl(D, m);
  const dlg = $('#sheet');
  dlg.innerHTML = `<div class="sheet__in">
    <button type="button" class="iconbtn sheet__close" data-action="close" aria-label="Fermer">${icon('x')}</button>
    <h2 class="card__title">${m.rescheduled ? 'Mettre à jour l’agenda' : 'Ajouter à l’agenda'}</h2>
    <p><b>${esc(N(M.T))} – ${esc(N(persp(m).opp))}</b><br><span class="muted">${esc(longDate(m))} · ${esc(hour(m.time))}</span></p>
    ${m.rescheduled ? '<p class="agenda-change">La rencontre a changé. Vérifiez ou remplacez l’ancien événement si vous l’aviez déjà importé.</p>' : ''}
    ${!m.time ? '<p class="small">Sans horaire confirmé, le match est ajouté sur la journée entière.</p>' : ''}
    <div class="btns">
      <a class="btn btn--primary" href="${esc(g)}" target="_blank" rel="noopener">Google Agenda</a>
      <button class="btn" type="button" data-action="ics" data-code="${m.code}">${icon('download')}Apple, Outlook (.ics)</button>
    </div>
    <hr class="divider">
    <p class="small">Pour suivre toute la saison, abonnez-vous au calendrier. Les changements seront repris à la prochaine synchronisation.</p>
    <div class="btns"><a class="btn" href="${esc(calUrls().webcal)}">${icon('calplus')}S'abonner au calendrier</a><a class="btn" href="${esc(calUrls().google)}" target="_blank" rel="noopener">Abonnement Google</a></div>
  </div>`;
  presentSheet(dlg);
}

// ---------- Affiches (réseaux sociaux) ----------

async function poster(kind, m, format = 'post') {
  const dlg = $('#poster');
  const request = Symbol();
  dlg._request = request;
  const story = kind !== 'app' && format === 'story';
  const swap = dlg.open;
  if (!swap) {
    dlg.innerHTML = `<div class="poster__in"><p role="status">Préparation de l’affiche…</p>
      <button type="button" class="btn" data-action="close">Fermer</button></div>`;
    dlg.showModal();
  }
  let c, url;
  try {
    c = await makePoster(D, m, story);
    if (!dlg.open || dlg._request !== request) return;
    url = c.toDataURL('image/png');
  } catch {
    if (dlg.open && dlg._request === request) {
      dlg.innerHTML = `<div class="poster__in"><p role="alert">Impossible de préparer l’affiche sur cet appareil.</p>
        <button type="button" class="btn" data-action="close">Fermer</button></div>`;
    }
    return;
  }
  const file = m ? `affiche-${m.code}-${kind}${story ? '-story' : ''}.png` : 'affiche-app-vc-lievin.png';
  const formats = m ? `<div class="seg" role="group" aria-label="Format de l'affiche">
    <button type="button" data-action="poster" data-kind="${kind}" data-code="${esc(m.code)}" data-format="post" aria-pressed="${!story}">Publication</button>
    <button type="button" data-action="poster" data-kind="${kind}" data-code="${esc(m.code)}" data-format="story" aria-pressed="${story}">Story</button>
  </div>` : '';
  dlg.innerHTML = `<div class="poster__in">
    ${formats}
    <img src="${url}" alt="${m ? `Affiche ${esc(shareText(m).split('\n').slice(0, -1).join(' · '))}` : 'Affiche : installez l\'app VC Liévin'}" width="${c.width}" height="${c.height}">
    <div class="btns">
      <a class="btn btn--primary" href="${url}" download="${file}">${icon('download')}Télécharger</a>
      <button class="btn" type="button" data-action="poster-share" data-file="${file}">${icon('share')}Partager</button>
      <button class="btn" type="button" data-action="close">Fermer</button>
    </div>
    <p class="note">PNG · ${c.width} × ${c.height}</p>
  </div>`;
  dlg._canvas = c;
  ($('[aria-pressed="true"]', dlg) || $('a[download]', dlg))?.focus({ preventScroll: true });
}

async function sharePoster(file) {
  const c = $('#poster')._canvas;
  if (!c) return;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  if (!blob) return toast('Image indisponible sur cet appareil');
  const f = new File([blob], file, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); } catch (e) { if (e.name !== 'AbortError') download(file, blob); }
  } else download(file, blob);
}

// ---------- Application mobile : installation et notifications ----------

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installPrompt = e;
  if (M && state.view === 'app') render();
});
window.addEventListener('appinstalled', () => { installPrompt = null; toast('Application installée'); });

const pushReady = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushConfigured = () => Boolean(D.config.pushApi && D.config.vapidPublicKey);
const appUrl = () => new URL('#app', D.config.siteUrl || location.href).href;

function appPromo() {
  if (!DEVICE.standalone && (DEVICE.ios || DEVICE.android) && !store.get('promoHidden')) {
    return `<aside class="promo" aria-label="Installer l'application">
      <img src="assets/icon-180.png" alt="" width="48" height="48">
      <div><b>Liévin 2 sur votre téléphone</b><span>Rappels de match et résultats en notification.</span></div>
      <a class="btn btn--primary btn--sm" href="#app">Installer</a>
      <button type="button" class="iconbtn promo__x" data-action="promo-hide" data-key="promoHidden" aria-label="Masquer">${icon('x')}</button>
    </aside>`;
  }
  if (DEVICE.standalone && pushReady() && pushConfigured() && !push.sub && Notification.permission === 'default' && !store.get('pushPromoHidden')) {
    return `<aside class="promo" aria-label="Notifications">
      <span class="promo__icon">${icon('bell')}</span>
      <div><b>Soyez prévenu avant chaque match</b><span>Rappels, résultats et changements d'horaire.</span></div>
      <a class="btn btn--primary btn--sm" href="#app">Activer</a>
      <button type="button" class="iconbtn promo__x" data-action="promo-hide" data-key="pushPromoHidden" aria-label="Masquer">${icon('x')}</button>
    </aside>`;
  }
  return '';
}

function viewApp() {
  return `
  <div class="pagehead"><div><h1>L'application</h1><p>${DEVICE.standalone
    ? 'VC Liévin est installée sur cet appareil. Réglez ici vos notifications.'
    : 'Retrouvez les horaires, les salles et les résultats de Liévin 2 directement depuis l’écran d’accueil de votre téléphone.'}</p></div></div>
  <div class="cols cols--home">
    <div class="stack">
      ${DEVICE.standalone ? installedCard() : installCard()}
      ${notifCard()}
    </div>
    <div class="stack">
      ${notificationPreview()}
      ${shareAppCard()}
    </div>
  </div>`;
}

function installedCard() {
  return `<section class="card"><div class="card__head"><h2 class="card__title">Application installée</h2><span class="chip chip--win">${icon('check', 'i-inline')} Active</span></div>
    <p class="small">Elle se met à jour toute seule, comme le site. Touchez la pastille « Mis à jour » en haut pour recharger les données à tout moment.</p></section>`;
}

const ichip = (name, label = '') => `<span class="ichip">${icon(name)}${label ? `<span>${esc(label)}</span>` : ''}</span>`;

function installCard() {
  const tab = state.installTab;
  const tabs = [['ios', 'iPhone'], ['android', 'Android'], ['desktop', 'Ordinateur']];
  const steps = list => `<ol class="steps">${list.map((x, i) => `<li><span class="steps__n">${i + 1}</span><div>${x}</div></li>`).join('')}</ol>`;
  let body = '';
  if (tab === 'ios') {
    body = `
      ${DEVICE.ios && DEVICE.inApp ? `<div class="alert">${icon('alert')}<div><b>Vous êtes dans l'appli ${esc(DEVICE.inApp)}.</b> L'installation n'y est pas possible : touchez ${ichip('dotsH')} puis « Ouvrir dans le navigateur », et suivez ces étapes dans Safari.</div></div>` : ''}
      ${DEVICE.iosOtherBrowser ? '<p class="note">Vous utilisez un autre navigateur que Safari : l\'étape « Partager » se trouve dans son menu. Safari reste le plus simple.</p>' : ''}
      ${steps([
        `<b>Touchez Partager</b> ${ichip('iosShare')}<br><span class="muted small">Dans Safari, ouvrez le menu ${ichip('dotsH')} si le bouton est masqué.</span>`,
        `<b>« Sur l’écran d’accueil »</b> ${ichip('addSquare')}<br><span class="muted small">Faites défiler la liste si nécessaire.</span>`,
        `<b>Touchez « Ajouter »</b><br><span class="muted small">Laissez « Ouvrir en tant qu'app web » activé s'il est proposé.</span>`,
        `<b>Ouvrez VC Liévin depuis l'écran d'accueil</b><br><span class="muted small">Puis activez les notifications sur cette même page.</span>`
      ])}`;
  } else if (tab === 'android') {
    body = `
      ${DEVICE.android && DEVICE.inApp ? `<div class="alert">${icon('alert')}<div><b>Vous êtes dans l'appli ${esc(DEVICE.inApp)}.</b> Touchez ${ichip('dotsV')} puis « Ouvrir dans Chrome », et revenez sur cette page.</div></div>` : ''}
      ${installPrompt ? `<button type="button" class="btn btn--primary btn--big" data-action="install">${icon('download')}Installer l'application</button><p class="note">Un seul geste : l'icône VC Liévin rejoint vos applis.</p>` : steps([
        '<b>Ouvrez ce lien dans Chrome</b><br><span class="muted small">Ou Samsung Internet, Edge, Firefox.</span>',
        `<b>Touchez le menu</b> ${ichip('dotsV')}<br><span class="muted small">En haut à droite dans Chrome, en bas dans Samsung Internet.</span>`,
        '<b>« Installer l\'application »</b><br><span class="muted small">Ou « Ajouter à l\'écran d\'accueil » selon le téléphone.</span>',
        '<b>Confirmez</b><br><span class="muted small">L\'icône apparaît avec vos applis. Ouvrez-la et activez les notifications.</span>'
      ])}`;
  } else {
    body = `
      <div class="qrline">${qrSVG('qr--md')}<div><b>Scannez avec l'appareil photo du téléphone</b><p class="small muted">La page d'installation s'ouvre directement, avec les bonnes étapes pour iPhone ou Android.</p></div></div>
      ${installPrompt ? `<button type="button" class="btn" data-action="install">${icon('download')}Installer aussi sur cet ordinateur</button>` : ''}`;
  }
  return `<section class="card" aria-labelledby="inst-t">
    <div class="card__head"><h2 class="card__title" id="inst-t">Installer l’application</h2></div>
    <div class="seg" role="group" aria-label="Appareil" style="margin-bottom:16px">${tabs.map(([k, l]) => `<button type="button" data-action="installtab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
    ${body}
  </section>`;
}

function notifCard() {
  const selected = state.draftTopics ?? push.topics;
  const conf = pushConfigured();
  const ready = pushReady();
  const perm = 'Notification' in window ? Notification.permission : 'default';
  const usable = conf && ready && perm !== 'denied' && !push.busy;
  let status = '';
  if (!conf) status = '<p class="note">Les notifications sont indisponibles pour le moment.</p>';
  else if (!ready) status = DEVICE.ios && !DEVICE.standalone
    ? '<p class="note">Sur iPhone, les notifications s\'activent depuis l\'app installée (iOS 16.4 ou plus récent) : installez-la, ouvrez-la depuis l\'écran d\'accueil, puis revenez ici.</p>'
    : '<p class="note">Ce navigateur ne gère pas les notifications. Essayez Chrome, Safari ou Firefox.</p>';
  else if (perm === 'denied') status = `<div class="alert">${icon('alert')}<div>Les notifications sont bloquées pour VC Liévin. Autorisez-les dans les réglages ${DEVICE.ios ? '(Réglages › Notifications › VC Liévin)' : 'du téléphone ou du navigateur'}, puis revenez ici.</div></div>`;
  const actions = !usable ? '' : push.registered
    ? `<button type="button" class="btn btn--primary" data-action="push-save">Enregistrer mes choix</button>
       <button type="button" class="btn" data-action="push-test">${icon('bell')}Envoyer un test</button>
       <button type="button" class="btn" data-action="push-off">Désactiver</button>`
    : `<button type="button" class="btn btn--primary btn--big" data-action="push-on">${icon('bell')}Activer les notifications</button>`;
  return `<section class="card" id="notifications" aria-labelledby="notif-t">
    <div class="card__head"><h2 class="card__title" id="notif-t">Notifications</h2>${push.registered ? `<span class="chip chip--win">${icon('check', 'i-inline')} Activées</span>` : '<span class="chip">Inactives</span>'}</div>
    ${usable && !push.registered ? '<p class="note">Choisissez les alertes à recevoir, puis activez les notifications.</p>' : ''}
    ${status}
    <div class="switches">${TOPICS.map(([k, label, desc]) => `
      <label class="switch${usable ? '' : ' is-off'}"><input type="checkbox" data-topic="${k}"${selected.includes(k) ? ' checked' : ''}${usable ? '' : ' disabled'}>
        <span class="switch__ui" aria-hidden="true"></span><span class="switch__txt"><b>${label}</b><small>${desc}</small></span></label>`).join('')}
    </div>
    ${actions ? `<div class="btns" style="margin-top:14px">${actions}</div>` : ''}
    ${push.busy ? '<p class="note" style="margin-top:8px">Un instant…</p>' : ''}
    ${push.error ? `<div class="alert" style="margin-top:12px">${icon('alert')}<div>${esc(push.error)}</div></div>` : ''}
    <details class="diag"><summary>Infos techniques</summary>
      <dl>${[
        ['Appareil', `${{ ios: 'iPhone / iPad', android: 'Android', desktop: 'Ordinateur' }[DEVICE.platform]} ${osVersion()}`],
        ['App installée', DEVICE.standalone ? 'oui' : 'non (ouverte dans le navigateur)'],
        ['Notifications possibles', ready ? 'oui' : 'non'],
        ['Autorisation', { granted: 'accordée', denied: 'refusée', default: 'pas encore demandée' }[perm] || perm],
        ['Service hors connexion', swReg?.active ? 'actif' : 'pas encore actif'],
        ['Abonnement', push.registered ? 'enregistré' : push.sub ? 'en attente de confirmation' : 'aucun']
      ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${push.registered ? `<label class="switch" style="margin-top:8px"><input type="checkbox" data-topic="admin" data-autosave${selected.includes('admin') ? ' checked' : ''}${usable ? '' : ' disabled'}>
        <span class="switch__ui" aria-hidden="true"></span><span class="switch__txt"><b>Alertes techniques</b><small>Pour l'administrateur du site : panne de mise à jour, jeton expiré.</small></span></label>` : ''}
    </details>
  </section>`;
}

function notificationPreview() {
  const m = M.next || M.last;
  if (!m) return '';
  const p = persp(m);
  const t = travel(m);
  const v = venueOf(m);
  const title = m.played ? `${N(M.T)} ${p.sf}–${p.sa} ${N(p.opp)}` : `${N(M.T)} – ${N(p.opp)}`;
  const info = m.played ? scoreFor(D, m).label : [
    hour(m.time), v && !m.venueGuessed ? vName(v) : 'Salle à confirmer',
    adviceActive(t, Date.now()) && `${t.label} à ${scheduleLabel(t.at, m.date)}`
  ].filter(Boolean).join(' · ');
  return `<section class="notification-preview card" aria-labelledby="sample-title">
    <img alt="" loading="lazy" width="800" height="533" src="assets/photos/${photoName(D, m)}-800.webp">
    <h2 class="card__title" id="sample-title">Aperçu d’une notification</h2>
    <div><img src="assets/icon-180.png" width="42" height="42" alt="">
      <div><small>${esc(longDate(m))}</small><b>${esc(title)}</b><p>${esc(info)}</p></div>
    </div>
  </section>`;
}

function qrSVG(cls = '') {
  return `<svg class="qr ${cls}" viewBox="-4 -4 ${QR.size + 8} ${QR.size + 8}" role="img" aria-label="QR code vers ${esc(QR.url)}" shape-rendering="crispEdges">
    <rect x="-4" y="-4" width="${QR.size + 8}" height="${QR.size + 8}" fill="#FFFFFF"/><path d="${QR.path}" fill="#17151B"/></svg>`;
}

function shareAppCard() {
  const showQr = DEVICE.standalone || state.installTab !== 'desktop';
  return `<section class="card" aria-labelledby="share-t">
    <div class="card__head"><h2 class="card__title" id="share-t">Partager avec l’équipe</h2></div>
    <div class="qrline">${showQr ? qrSVG('qr--lg') : ''}<div class="stack" style="gap:10px">
      <p class="small">${showQr ? 'Montrez le QR code à l’entraînement ou envoyez le lien au groupe.' : 'Envoyez le lien au groupe ou imprimez l’affiche pour la salle.'}</p>
      <div class="btns">
        <a class="btn btn--primary btn--sm" href="https://wa.me/?text=${encodeURIComponent(inviteText())}" target="_blank" rel="noopener">${icon('share')}Inviter sur WhatsApp</a>
        <button type="button" class="btn btn--sm" data-action="copy" data-confirm="Message copié" data-text="${esc(inviteText())}">Copier le message</button>
        <button type="button" class="btn btn--sm" data-action="share-app">Autre appli</button>
        <button type="button" class="btn btn--sm" data-action="poster" data-kind="app">${icon('image')}Affiche pour le gymnase</button>
      </div>
    </div></div>
  </section>`;
}

/** Message d'invitation pour le groupe de l'équipe. */
function inviteText() {
  const m = M.next;
  return [
    `🏐 Tous les horaires, les salles et les résultats de ${N(M.T)}.`,
    m ? `On joue ${persp(m).home ? 'contre' : 'à'} ${N(persp(m).opp)} le ${longDate(m).toLowerCase()}${m.time ? ' à ' + hour(m.time) : ', horaire à confirmer'}.` : '',
    '📲 Ajoutez le site à votre écran d’accueil pour recevoir les rappels de match.',
    appUrl()
  ].filter(Boolean).join('\n');
}

async function installApp() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch { /* fermé */ }
  installPrompt = null;
  render();
}

async function shareApp() {
  const url = appUrl();
  const text = `Les horaires, les salles et les résultats de ${N(M.T)} sur votre téléphone.`;
  if (navigator.share) {
    try { await navigator.share({ title: 'VC Liévin', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  copy(`${text} ${url}`, 'Lien d\'installation copié');
}

// ----- Notifications push -----

const urlBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
const chosenTopics = () => [...document.querySelectorAll('[data-topic]')].filter(i => i.checked).map(i => i.dataset.topic);

async function pushCall(path, body) {
  const res = await fetch(D.config.pushApi.replace(/\/$/, '') + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Le service de notifications a répondu ${res.status}.`);
  return json;
}

let swReg = null; // gardé sous la main : sur iPhone, l'abonnement doit partir sans attente du geste
const osVersion = () => (UA.match(/OS (\d+)[._](\d+)/) || UA.match(/Android (\d+)/) || []).slice(1).join('.');

/** Envoie au service de notifications ce qui a échoué sur l'appareil, pour pouvoir diagnostiquer à distance. */
function report(where, e) {
  if (!D?.config.pushApi) return;
  const body = JSON.stringify({
    where, name: e?.name || null, message: String(e?.message || e || '').slice(0, 300),
    device: DEVICE.platform, os: osVersion(), standalone: DEVICE.standalone,
    permission: 'Notification' in window ? Notification.permission : 'absent', sw: Boolean(swReg?.active), push: 'PushManager' in window
  });
  fetch(D.config.pushApi.replace(/\/$/, '') + '/log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
}

async function pushInit(reg) {
  if (reg) swReg = reg;
  if (!pushReady() || !D || !pushConfigured()) return;
  swReg = await navigator.serviceWorker.ready;
  push.sub = await swReg.pushManager.getSubscription();
  // Une fois par semaine, on rappelle au service que cet appareil est abonné.
  const last = +store.get('pushSync') || 0;
  push.registered = Boolean(push.sub && Notification.permission === 'granted' && store.get('pushEndpoint') === push.sub.endpoint);
  if (push.sub && Notification.permission === 'granted' && (!push.registered || Date.now() - last > 7 * 864e5)) {
    try { await registerPush(push.topics); } catch (e) { push.error = explain(e, 'service'); }
  }
  if (state.view === 'app' || (!routeMatch && state.view === 'accueil' && DEVICE.standalone)) render();
}

async function registerPush(topics) {
  await pushCall('/subscribe', { subscription: push.sub.toJSON(), topics });
  push.registered = true;
  push.topics = topics;
  if (state.draftTopics?.join() === topics.join()) state.draftTopics = null;
  push.error = null;
  store.set('topics', JSON.stringify(topics));
  store.set('pushEndpoint', push.sub.endpoint);
  store.set('pushSync', String(Date.now()));
}

/** Réabonnement sans geste (autorisation déjà accordée), par exemple quand le navigateur a renouvelé ses clés. */
async function subscribe() {
  const reg = swReg || await navigator.serviceWorker.ready;
  const key = urlBytes(D.config.vapidPublicKey);
  return (await reg.pushManager.getSubscription()) || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

function explain(e, step) {
  if (step === 'service') return `Le service de notifications n'a pas répondu (${e.message}). Réessayez dans un instant.`;
  if (e?.name === 'NotAllowedError') {
    return DEVICE.ios
      ? 'L\'iPhone a refusé l\'autorisation. Ouvrez Réglages › Notifications › VC Liévin, activez « Autoriser les notifications », puis réessayez.'
      : 'L\'autorisation a été refusée. Autorisez les notifications pour ce site dans les réglages, puis réessayez.';
  }
  if (e?.name === 'InvalidStateError') return 'Un ancien abonnement gênait : il vient d\'être supprimé. Touchez à nouveau « Activer les notifications ».';
  return `Le téléphone n'a pas pu créer l'abonnement (${e?.name || 'erreur'} : ${e?.message || 'inconnue'}).`;
}

function enablePush() {
  const topics = chosenTopics();
  if (!topics.length) return toast('Choisissez au moins un type de notification.');
  if (!swReg) {
    push.error = 'L\'app finit de se préparer. Patientez quelques secondes, puis touchez à nouveau le bouton.';
    report('enable:no-sw', null);
    render();
    return;
  }
  // Sur iPhone, subscribe() doit être appelé immédiatement dans le geste : il affiche lui-même la demande d'autorisation.
  const pending = push.sub || swReg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBytes(D.config.vapidPublicKey) });
  push.busy = true;
  push.error = null;
  render();
  finishEnable(pending, topics);
}

async function finishEnable(pending, topics) {
  let step = 'subscribe';
  try {
    push.sub = await pending;
    step = 'service';
    await registerPush(topics);
    toast('Notifications activées');
  } catch (e) {
    if (e?.name === 'InvalidStateError') await swReg.pushManager.getSubscription().then(o => o?.unsubscribe()).catch(() => {});
    push.error = explain(e, step);
    report(`enable:${step}`, e);
  }
  push.busy = false;
  render();
}

async function savePush() {
  const topics = chosenTopics();
  if (!topics.length) return disablePush();
  push.busy = true;
  render();
  try {
    await registerPush(topics);
    toast('Choix enregistrés');
  } catch (e) { push.error = explain(e, 'service'); }
  push.busy = false;
  render();
}

async function testPush() {
  try {
    await pushCall('/test', { endpoint: push.sub.endpoint });
    push.error = null;
    toast('Notification de test envoyée');
  } catch (e) {
    push.error = `Le test n'a pas pu partir : ${e.message}`;
    report('test', e);
    render();
  }
}

async function disablePush() {
  push.busy = true;
  render();
  try {
    const endpoint = push.sub.endpoint;
    await push.sub.unsubscribe();
    push.sub = null;
    push.registered = false;
    state.draftTopics = null;
    push.error = null;
    store.set('pushEndpoint', '');
    store.set('pushSync', '');
    toast('Notifications désactivées');
    await pushCall('/unsubscribe', { endpoint });
  } catch (e) {
    push.error = push.sub ? `La désactivation a échoué : ${e.message}` : explain(e, 'service');
  }
  push.busy = false;
  render();
}

navigator.serviceWorker?.addEventListener('message', async e => {
  if (e.data?.type !== 'resubscribe' || !D || !pushConfigured() || Notification.permission !== 'granted') return;
  try {
    push.sub = await subscribe();
    push.registered = false;
    await registerPush(push.topics);
  } catch (e) { push.error = explain(e, 'service'); }
  if (state.view === 'app') render();
});

// ----- Données fraîches à chaque retour dans l'app -----

let lastFetch = 0;
let dataRequest;
let redrawAfterDialog = false;
function snapshot(data, cached) {
  if (!Number.isFinite(Date.parse(data?.generatedAt)) || !data.config || !data.source || !data.teams || !data.venues
      || !Array.isArray(data.matches) || !Array.isArray(data.standings) || !data.standings.some(s => s.team === data.config.team)) {
    throw new Error('Données FFVB invalides');
  }
  return { data, cached };
}

async function fetchSnapshot(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  return snapshot(await res.json(), res.headers.get('X-VCL-Cache') === 'fallback');
}

async function loadData(received) {
  const live = received ? snapshot(received, false) : await fetchSnapshot('data/data.json');
  if (!routeMatch || routeMatch[1] === seasonSlug(live.data.source.season)) return { ...live, archived: false };
  const archive = await fetchSnapshot(`data/seasons/${routeMatch[1]}.json`);
  if (seasonSlug(archive.data.source.season) !== routeMatch[1]) throw new Error('Saison archivée invalide');
  return { ...archive, archived: true };
}

async function refreshData(manual, received) {
  dataRequest ??= reload(received).finally(() => { dataRequest = null; });
  const msg = await dataRequest;
  if (manual) toast(msg);
}

async function reload(received) {
  try {
    const { data, cached, archived } = await loadData(received);
    const stateChanged = dataUnavailable !== cached || archivedMatch !== archived;
    dataUnavailable = cached;
    archivedMatch = archived;
    lastFetch = Date.now();
    if (!D) {
      D = data;
      M = buildModel();
      renderChrome();
      const focus = state.view === 'calendrier' && !routeMatch ? readCalendar() : null;
      render();
      if (focus) restoreCalendar(focus);
      setInterval(tick, 1000);
      if (!archivedMatch) setInterval(() => {
        if (!document.hidden) refreshData(false);
      }, 600e3);
      if ('serviceWorker' in navigator && window.isSecureContext && window.top === window) {
        navigator.serviceWorker.register('sw.js').then(pushInit).catch(e => report('sw:register', e));
      }
      navigator.clearAppBadge?.().catch(() => {});
      if (location.hash === '#notifications') $('#notifications')?.scrollIntoView();
    } else {
      const changed = data.source.season !== D.source.season || Date.parse(data.generatedAt) > Date.parse(D.generatedAt);
      const before = M.featured?.code;
      const crossed = Date.now() >= M.transition;
      if (changed) {
        if (data.source.season !== D.source.season) {
          state.sim = {};
          state.simJ = state.pouleJ = null;
          state.pouleTeam = '';
        }
        D = data;
      }
      M = buildModel();
      renderChrome();
      if (changed || crossed || stateChanged || M.featured?.code !== before) renderWhenReady();
      if (changed && !cached) return 'Nouvelles données chargées';
    }
    return cached ? 'Données enregistrées sur cet appareil' : 'Dernière publication FFVB chargée';
  } catch {
    if (!D) {
      document.documentElement.classList.remove('deep-link');
      $('#fresh').innerHTML = '<span>Réessayer</span>';
      if ($('#app .match-hero') && (routeMatch || state.view === 'accueil')) {
        if (!$('.publication-note')) $('#app').insertAdjacentHTML('afterbegin',
          '<p class="publication-note" role="status">Actualisation impossible. Vérifiez la date de cette fiche avant de partir.</p>');
      } else {
        $('#app').innerHTML = `<div class="card"><p><b>Impossible de charger les données.</b></p><button class="btn" type="button" data-action="refresh">Réessayer</button></div>`;
      }
    } else if (!dataUnavailable) {
      dataUnavailable = true;
      renderChrome();
      renderWhenReady();
    }
    return 'Impossible d’actualiser les données FFVB';
  }
}

function renderWhenReady() {
  redrawAfterDialog = Boolean(document.querySelector('dialog[open]'));
  if (redrawAfterDialog) return;
  const active = document.activeElement;
  const inView = $('#app').contains(active);
  const selector = !inView ? null : active.id ? '#' + CSS.escape(active.id) : ['meeting', 'team', 'calmode', 'val', 'j', 'action'].map(key =>
    active.dataset[key] && `[data-${key}="${CSS.escape(active.dataset[key])}"]`).find(Boolean);
  render();
  if (inView) (selector && $(selector, $('#app')) || $('#app')).focus({ preventScroll: true });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !D) return;
  navigator.clearAppBadge?.().catch(() => {});
  tick();
  if (Date.now() - lastFetch > 10 * 60e3) refreshData(false);
});
window.addEventListener('online', () => refreshData(false));
navigator.serviceWorker?.addEventListener('message', async e => {
  if (e.data?.type !== 'vcl-data' || e.source !== navigator.serviceWorker.controller) return;
  await dataRequest;
  const data = e.data.data;
  if (!D || archivedMatch || !dataUnavailable || !(Date.parse(data?.generatedAt) >= Date.parse(D.generatedAt))) return;
  refreshData(false, data);
});

// ---------- Événements ----------

document.addEventListener('click', e => {
  const section = e.target.closest('a[data-nav],a[data-nav-home]');
  if (!routeMatch && section && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey &&
      (section.dataset.nav || 'accueil') === state.view && location.hash !== '#notifications') {
    // Un nouvel appui sur la section active remonte en gardant les filtres choisis.
    e.preventDefault();
    window.scrollTo({ top: 0 });
    $('#app').focus({ preventScroll: true });
    return;
  }
  const meeting = e.target.closest('a[data-meeting]');
  if (meeting && !routeMatch && state.view === 'calendrier' && !e.metaKey && !e.ctrlKey && !e.shiftKey && !meeting.closest('dialog')) {
    rememberCalendar(meeting);
  }
  const el = e.target.closest('[data-team],[data-action],[data-cal],[data-calmode],[data-j],[data-sim]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'theme') return toggleTheme();
  if (action === 'refresh') return refreshData(true);
  if (action === 'close') return el.closest('dialog')?.close();
  if (!M) return;
  const code = el.dataset.code && M.byCode.get(el.dataset.code);
  if (el.dataset.code && !code) return;
  if (el.dataset.team && !el.dataset.action) { e.preventDefault(); openTeam(el.dataset.team); return; }
  if (el.dataset.cal) { state.calWhen = el.dataset.val; return updateCalendar(`[data-val="${state.calWhen}"]`); }
  if (el.dataset.calmode) { state.calMode = el.dataset.calmode; store.set('calMode', state.calMode); return updateCalendar('[data-calmode]'); }
  if (el.dataset.j) { state.pouleJ = +el.dataset.j; return updateCalendar(`[data-j="${state.pouleJ}"]`); }
  if (el.dataset.sim) {
    state.sim[el.dataset.sim] = state.sim[el.dataset.sim] === el.dataset.res ? undefined : el.dataset.res;
    if (!state.sim[el.dataset.sim]) delete state.sim[el.dataset.sim];
    updateProjection();
    return;
  }
  switch (action) {
    case 'trips': $('#trips').focus({ preventScroll: true }); $('#trips').scrollIntoView(); break;
    case 'reset-calendar': state.calWhere = 'all'; state.calWhen = 'all'; updateCalendar('[data-val="all"]'); break;
    case 'share': share(code); break;
    case 'agenda': agendaMenu(code); break;
    case 'route': routeMenu(code); break;
    case 'ics': download(`${code.code}.ics`, new Blob([buildIcs({ name: N(M.T), events: [matchEvent(code, D)] })], { type: 'text/calendar' })); break;
    case 'poster': poster(el.dataset.kind, code, el.dataset.format); break;
    case 'poster-share': sharePoster(el.dataset.file); break;
    case 'copy': copy(el.dataset.text, el.dataset.confirm); break;
    case 'showall': state.showAll = !state.showAll; render(); $('[data-action="showall"]').focus({ preventScroll: true }); break;
    case 'simreset': state.sim = {}; updateProjection(); $('#sim-j').focus(); break;
    case 'install': installApp(); break;
    case 'installtab': state.installTab = el.dataset.tab; render(); $(`[data-tab="${state.installTab}"]`)?.focus({ preventScroll: true }); break;
    case 'promo-hide': store.set(el.dataset.key, '1'); render(); break;
    case 'push-on': enablePush(); break;
    case 'push-save': savePush(); break;
    case 'push-test': testPush(); break;
    case 'push-off': disablePush(); break;
    case 'share-app': shareApp(); break;
  }
});

document.addEventListener('change', e => {
  if (e.target.matches('[data-topic]')) state.draftTopics = chosenTopics();
  if (e.target.id === 'poule-team') { state.pouleTeam = e.target.value; updateCalendar('#poule-team'); }
  if (e.target.id === 'where') { state.calWhere = e.target.value; updateCalendar('#where'); }
  if (e.target.id === 'sim-j') { state.simJ = +e.target.value; render(); $('#sim-j').focus({ preventScroll: true }); }
  if (e.target.id === 'track-team') { state.trackTeam = e.target.value; render(); $('#track-team').focus({ preventScroll: true }); }
  if (e.target.matches('[data-autosave]') && push.registered && !push.busy) savePush();
});

// Fermer une feuille en touchant le fond.
document.addEventListener('toggle', e => {
  if (e.target.open && e.target.matches('.fixture-qr')) e.target.scrollIntoView({ block: 'nearest' });
}, true);
document.addEventListener('click', e => { if (e.target.tagName === 'DIALOG') e.target.close(); });
document.addEventListener('close', e => {
  if (e.target.id === 'poster') {
    e.target._canvas = e.target._request = null;
    e.target.replaceChildren();
  }
  if (redrawAfterDialog) renderWhenReady();
}, true);

// Infobulles des graphiques + mise en avant d'une équipe dans la courbe.
let tipEl = null;
function showTip(target) {
  const box = target.closest('.chartbox');
  if (!box) return;
  tipEl ??= Object.assign(document.createElement('div'), { className: 'tip', role: 'tooltip' });
  box.append(tipEl);
  tipEl.innerHTML = target.dataset.tip;
  const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
  const visible = box.closest('.tablewrap')?.getBoundingClientRect() ?? b;
  const half = tipEl.offsetWidth / 2 + 3;
  const x = Math.min(Math.max(r.left + r.width / 2, visible.left + half), visible.right - half);
  tipEl.style.left = `${x - b.left}px`;
  tipEl.style.top = `${r.top - b.top + (target.tagName === 'rect' ? r.height / 2 : 0)}px`;
  const g = target.closest('[data-hl]');
  const svg = target.closest('svg.bump');
  if (svg) { svg.classList.add('hl'); svg.querySelectorAll('.tl').forEach(n => n.classList.toggle('on', n === g)); }
}
function hideTip() {
  tipEl?.remove();
  document.querySelectorAll('svg.bump.hl').forEach(s => { s.classList.remove('hl'); s.querySelectorAll('.on').forEach(n => n.classList.remove('on')); });
}
document.addEventListener('pointerover', e => { const t = e.target.closest?.('[data-tip]'); if (t) showTip(t); });
document.addEventListener('pointerout', e => { if (e.target.closest?.('[data-tip]')) hideTip(); });

function applyTheme(t) {
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  const dark = t !== 'light';
  $('meta[name="theme-color"]').content = dark ? '#101013' : '#FAF9F6';
  const btn = $('#theme');
  if (btn) { btn.innerHTML = icon(dark ? 'sun' : 'moon'); btn.setAttribute('aria-label', dark ? 'Passer en thème clair' : 'Passer en thème sombre'); }
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme || 'dark';
  const next = cur === 'dark' ? 'light' : 'dark';
  store.set('theme', next);
  applyTheme(next);
}

window.addEventListener('hashchange', () => {
  if (routeMatch) return;
  const v = location.hash.slice(1).split('?')[0];
  const view = v === 'notifications' ? 'app' : VIEWS.some(x => x.id === v) ? v : 'accueil';
  const focus = M && view === 'calendrier' ? readCalendar() : null;
  if (view !== state.view || view === 'calendrier') {
    state.view = view;
    if (M) render();
  }
  if (v === 'notifications') $('#notifications')?.scrollIntoView();
  else if (focus) restoreCalendar(focus);
  else { window.scrollTo({ top: 0 }); $('#app').focus({ preventScroll: true }); }
});

// ---------- Démarrage ----------

async function start() {
  applyTheme(store.get('theme'));
  document.querySelectorAll('[data-nav]').forEach(a => {
    const v = VIEWS.find(x => x.id === a.dataset.nav);
    if (a.closest('.tabbar')) a.innerHTML = `${icon(v.icon)}<span>${v.label}</span>`;
  });
  const hv = location.hash.slice(1).split('?')[0];
  if (hv === 'notifications') state.view = 'app';
  else if (VIEWS.some(x => x.id === hv)) state.view = hv;
  await refreshData(false);
}

start();
