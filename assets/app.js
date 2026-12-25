import {
  kickoff, resultExpectedAt, matchPhase, featuredMatch, matchPath, seasonSlug, MATCH_STATUS, teamName, shortName, prettyName, prettyCity, computeStandings, compareRows, applyResult, matchPoints, buildIcs, matchEvent
} from './lib.js';
import { QR } from './qr.js';

// ---------- Petits outils ----------

const TZ = 'Europe/Paris';
const siteRoot = new URL('./', document.baseURI);
const routeMatch = location.pathname.slice(siteRoot.pathname.length).match(/^match\/(\d{4}-\d{4})\/([A-Z0-9]+)\/(?:index\.html)?$/);
const fixturePath = m => matchPath(D.source.season, m.code);
const fixtureUrl = m => new URL(fixturePath(m), D.config.siteUrl || siteRoot).href;
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const fmt = (d, o) => new Intl.DateTimeFormat('fr-FR', { timeZone: TZ, ...o }).format(d);
const isoParis = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const longDate = m => cap(fmt(m.ko, { weekday: 'long', day: 'numeric', month: 'long' }));
const shortDate = m => fmt(m.ko, { weekday: 'short', day: 'numeric', month: 'short' });
const hour = t => { if (!t) return 'horaire à confirmer'; const [h, mi] = t.split(':'); return `${+h}h${mi}`; };
const clock = t => fmt(new Date(t), { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const dur = min => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`);
const plural = (n, one, many = one + 's') => `${n} ${n > 1 ? many : one}`;
const ord = n => (n === 1 ? '1<sup>er</sup>' : `${n}<sup>e</sup>`);
const ordTxt = n => (n === 1 ? '1er' : `${n}e`);
const coef = (a, b) => (b === 0 ? (a > 0 ? '∞' : '–') : (a / b).toFixed(3));
const store = {
  get(k) { try { return localStorage.getItem('vcl:' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('vcl:' + k, v); } catch { /* stockage indisponible */ } }
};

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  calplus: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
  podium: '<path d="M3 21h18M5 21v-6h4v6M10 21V8h4v13M15 21v-9h4v9"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2a5 5 0 0 1 5.5 4.8"/>',
  bars: '<path d="M4 20V11M10 20V5M16 20v-6M2 20h20"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  nav: '<path d="M3 11l18-8-8 18-2-8z"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="M21 15l-5-5L5 21"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  ext: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  car: '<path d="M5 16l1.5-5a2 2 0 0 1 2-1.5h7a2 2 0 0 1 2 1.5L19 16M3 16h18v3H3zM7 19v2M17 19v2"/>',
  sheet: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  whistle: '<circle cx="8" cy="14" r="5"/><path d="M11.5 10.5L21 7v4l-6.5 1.8"/><circle cx="8" cy="14" r="1.2"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10.5 18.5h3"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  iosShare: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M7 11H5.5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1H17"/>',
  addSquare: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8v8M8 12h8"/>',
  dotsV: '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>',
  dotsH: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>'
};
const icon = (n, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;

const COURT = `<svg viewBox="0 0 200 112" fill="none" stroke="#fff" stroke-width="1.4"><rect x="10" y="11" width="180" height="90"/><path d="M100 3v106" stroke-width="3"/><path d="M70 11v90M130 11v90"/><path d="M70 101v9M130 101v9M70 2v9M130 2v9" stroke-dasharray="2 2"/><circle cx="148" cy="40" r="9"/><path d="M139.5 37c5 2 12 2 17-1M141 46c4-4 11-6 16-5M146 31c-1 5 1 13 6 17"/></svg>`;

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
  simJ: null,
  sim: {},
  installTab: DEVICE.platform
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
    r.pf = home ? m.points[0] : m.points[1];
    r.pa = home ? m.points[1] : m.points[0];
    r.sets = m.setScores.map(s => (home ? s : [s[1], s[0]]));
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
    next: ours.find(m => !m.played && !m.postponed && resultExpectedAt(m) > now),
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

const venueOf = m => (m.venue && D.venues[m.venue]) || (m.venueName ? { name: m.venueName } : null);
const vName = v => prettyName(v.name);
const vAddr = v => [v.street && prettyName(v.street), v.postcode && `${v.postcode} ${prettyCity(v.city)}`].filter(Boolean).join(', ');
const vCity = v => (v.city ? prettyCity(v.city) : '');
const mapsUrl = v => (v.lat != null
  ? `https://www.google.com/maps/dir/?api=1&destination=${v.lat},${v.lon}`
  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${vName(v)} ${vAddr(v)}`)}`);
const wazeUrl = v => (v.lat != null ? `https://waze.com/ul?ll=${v.lat},${v.lon}&navigate=yes` : null);
const homeCity = () => prettyCity(D.venues[D.homeVenue]?.city || 'Liévin');
const floorTxt = f => (f ? cap(f.replace(/^type\s+/i, '').toLowerCase()) : null);

function travel(m) {
  if (!m.time || m.postponed) return null;
  const v = venueOf(m);
  const buf = D.config.arrivalBufferMinutes ?? 60;
  if (persp(m).home) return { label: 'Arrivée conseillée', at: m.ko.getTime() - buf * 60e3, buf };
  if (v?.driveMin == null) return null;
  const at = Math.floor((m.ko.getTime() - (buf + v.driveMin) * 60e3) / 300e3) * 300e3;
  return { label: `Départ de ${homeCity()} conseillé`, at, buf, drive: v.driveMin, km: v.driveKm, est: v.routeSource !== 'osrm' };
}

const refToken = () => D.config.refereeToken || D.config.team.replace(/\s+\d+$/, '');
const refDuties = () => M.matches.filter(m => !m.played && !m.postponed && !M.isOurs(m) && m.referee
  && new RegExp(`(^|\\s)${refToken()}(\\s|$)`, 'i').test(m.referee) && resultExpectedAt(m) > M.now);

function daysFromToday(m) {
  return Math.round((Date.parse(m.date) - Date.parse(isoParis(new Date()))) / 864e5);
}
/** « Ce samedi 24 octobre », « Demain, samedi 24 octobre » ou « Samedi 24 octobre ». */
function whenText(m) {
  const rd = relDay(m);
  const day = fmt(m.ko, { day: 'numeric', month: 'long' });
  if (rd.startsWith('Ce ')) return `${rd} ${day}`;
  return rd ? `${rd}, ${longDate(m).toLowerCase()}` : longDate(m);
}
function relDay(m) {
  const d = daysFromToday(m);
  if (d === 0) return 'Aujourd\'hui';
  if (d === 1) return 'Demain';
  if (d === -1) return 'Hier';
  if (d > 1 && d < 7) return 'Ce ' + fmt(m.ko, { weekday: 'long' });
  return '';
}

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
  return link ? `<button type="button" class="${cls} tlink" data-team="${esc(team)}">${inner}</button>` : `<span class="${cls}">${inner}</span>`;
}

// ---------- Composants ----------

function setsHTML(p) {
  return `<div class="sets" role="list" aria-label="Score des sets">${p.sets.map((s, i) => `
    <span class="set${s[0] > s[1] ? ' set--won' : ''}" role="listitem" title="Set ${i + 1} : ${s[0]}-${s[1]}"><b>${s[0]}</b><span>${s[1]}</span><small>${i === 4 ? 'TB' : 'S' + (i + 1)}</small></span>`).join('')}
  </div>`;
}

function resultChip(p) {
  const r = RES[p.code];
  const bonus = p.code === 'L1' ? ' · +1 pt' : p.code === 'W2' ? ' · 2 pts' : '';
  return `<span class="chip chip--${r.chip}">${r.letter} ${p.sf}-${p.sa}${bonus}</span>`;
}

function ha(m) {
  return persp(m).home ? '<span class="chip chip--home">Domicile</span>' : '<span class="chip">Extérieur</span>';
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
    a.setAttribute('aria-current', a.dataset.nav === v || (v === 'match' && a.dataset.nav === 'calendrier') ? 'page' : 'false');
  });
  const views = { accueil: viewHome, calendrier: viewCalendar, classement: viewStandings, adversaires: viewOpponents, stats: viewStats, app: viewApp };
  const page = v === 'match' ? viewFixture(match) : views[v]();
  $('#app').innerHTML = `<div class="view">${page}</div>`;
  drawCharts();
  if (match) document.title = `${N(match.home)} ${match.played ? match.sets.join('–') : '–'} ${N(match.away)} · ${D.config.clubShort}`;
  else if (v === 'accueil') document.title = `${D.config.clubShort ?? 'VC Liévin'} R1`;
  else if (v !== 'match') document.title = `${VIEWS.find(x => x.id === v).label} · ${N(M.T)}`;
  tick();
}

function renderChrome() {
  const fresh = $('#fresh');
  const age = (Date.now() - Date.parse(D.generatedAt)) / 36e5;
  const ago = age < 1 ? 'il y a moins d\'1 h' : age < 24 ? `il y a ${Math.floor(age)} h` : `le ${fmt(new Date(D.generatedAt), { day: 'numeric', month: 'short' })}`;
  fresh.dataset.state = dataUnavailable || age > 36 ? 'late' : 'ok';
  fresh.title = `Données FFVB récupérées le ${fmt(new Date(D.generatedAt), { dateStyle: 'full', timeStyle: 'short' })}. Touchez pour actualiser.`;
  const ab = $('#appbtn');
  const abLabel = DEVICE.standalone ? 'Notifications' : 'Installer l\'application';
  ab.innerHTML = icon(DEVICE.standalone ? 'bell' : 'phone');
  ab.setAttribute('aria-label', abLabel);
  ab.title = abLabel;
  const short = age < 24 ? fmt(new Date(D.generatedAt), { hour: '2-digit', minute: '2-digit' }).replace(':', 'h') : fmt(new Date(D.generatedAt), { day: 'numeric', month: 'short' });
  fresh.innerHTML = dataUnavailable ? '<span>Données en cache</span>'
    : `<span class="fresh__long">Mis à jour ${ago}</span><span class="fresh__short">MAJ ${short}</span>`;
  $('#brand-sub').textContent = D.source.pouleLabel.replace('Régionale 1 Masculins', 'R1 Masculins');
  $('#brand-name').textContent = N(M.T);
  const v = D.venues[D.homeVenue];
  $('#foot').innerHTML = `
    <span>${esc(D.teams[M.T]?.clubName || '')}${D.teams[M.T]?.colors ? ' · ' + esc(cap(D.teams[M.T].colors.toLowerCase())) : ''}${v ? ' · ' + esc(vName(v)) + ', ' + esc(vCity(v)) : ''}</span>
    <span>Données officielles FFVB, mises à jour chaque jour · <a href="${esc(D.source.calendarUrl)}" target="_blank" rel="noopener">Page FFVB de la poule</a></span>`;
}

// ---------- Accueil ----------

function dataNotice() {
  if (archivedMatch) return '';
  if (!dataUnavailable && Date.now() - Date.parse(D.generatedAt) <= 36 * 3600e3) return '';
  const published = fmt(new Date(D.generatedAt), { dateStyle: 'medium', timeStyle: 'short' });
  return `<p class="publication-note">${icon('clock')} Données FFVB du ${esc(published)}${dataUnavailable ? ' · dernière publication disponible' : ''}</p>`;
}

function viewHome() {
  const featured = M.featured;
  const rank = M.row(M.T);
  const related = featured?.played || featured?.postponed ? M.next : M.last;
  const other = related && related.code !== featured?.code ? related : null;
  return `
    ${dataNotice()}
    <div class="home-lead">
      ${featured ? matchHero(featured) : '<section class="card"><h1>Liévin 2</h1><p>Le calendrier sera affiché dès sa publication par la FFVB.</p></section>'}
      <aside class="home-sidebar" aria-label="À suivre">
        ${other ? matchPreview(other, other.played ? 'Dernier résultat' : 'Prochain match') : ''}
        <a class="home-rank card" href="#classement">
          <span class="home-rank__value">${ord(rank.rank)}</span>
          <span><b>Au classement</b><small>${plural(rank.pts, 'point')} · ${rank.won} V – ${rank.lost} D</small></span>
          <span class="home-rank__arrow" aria-hidden="true">→</span>
        </a>
        ${refCard()}
      </aside>
    </div>
    ${journeeCard(M.last?.journee ?? featured?.journee)}
    ${appPromo() || subscribeCard()}`;
}

function matchPreview(m, label) {
  const p = persp(m);
  return `<a class="match-preview card" href="${esc(fixturePath(m))}">
    <span class="eyebrow">${esc(label)}</span>
    <strong>${m.played ? esc(p.sf + '–' + p.sa) : esc(hour(m.time))}</strong>
    <span>${p.home ? 'contre' : 'chez'} <b>${esc(N(p.opp))}</b></span>
    <small>${esc(shortDate(m))}</small>
  </a>`;
}

function matchHero(m, detail = false) {
  const phase = matchPhase(m);
  const p = persp(m);
  const v = venueOf(m);
  const schedulable = phase === 'today' || phase === 'upcoming';
  const t = schedulable ? travel(m) : null;
  const label = phase === 'upcoming' && !detail ? 'Prochain match' : MATCH_STATUS[phase];
  const timing = phase === 'postponed' ? 'Nouvelle date à confirmer'
    : m.played ? longDate(m)
      : `${whenText(m)} · ${hour(m.time)}`;
  const button = (action, ic, text, main = false, extra = '') => `<button class="btn${main ? ' btn--light' : ''}" type="button" data-action="${action}" data-code="${esc(m.code)}"${extra}>${icon(ic)}${text}</button>`;
  const link = (href, text, main = false) => `<a class="btn${main ? ' btn--light' : ''}" href="${esc(href)}">${text}</a>`;
  const primary = schedulable
    ? (phase === 'today' && v ? button('route', 'nav', 'Itinéraire', true) : button('agenda', 'calplus', 'Ajouter à l’agenda', true))
    : detail ? button('share', 'share', 'Partager le match', true)
      : link(fixturePath(m), m.played ? 'Voir le résultat' : 'Voir la fiche match', true);
  const secondary = detail
    ? (schedulable ? (phase === 'today' && v ? button('agenda', 'calplus', 'Agenda') : v ? button('route', 'nav', 'Itinéraire') : '') + button('share', 'share', 'Partager') : '')
    : (schedulable ? link(fixturePath(m), 'Fiche match') : M.next && M.next !== m ? link(fixturePath(M.next), 'Prochain match') : '');
  const countdown = phase === 'today' && m.time && m.ko - Date.now() <= 90 * 60e3;
  return `<section class="hero match-hero" data-match-phase="${phase}" aria-labelledby="match-title">
    <div class="hero__court" aria-hidden="true">${COURT}</div>
    <div class="match-hero__meta">
      <span class="match-hero__status">${esc(label)}</span><span>J${m.journee} · ${p.home ? 'Domicile' : 'Extérieur'}</span>
      ${m.rescheduled && !m.played ? '<span>Nouvelle date</span>' : ''}
    </div>
    <h1 class="match-hero__teams" id="match-title">
      <span><span>${esc(N(m.home))}</span>${m.played ? `<strong>${m.sets[0]}</strong>` : ''}</span>
      <span><span>${esc(N(m.away))}</span>${m.played ? `<strong>${m.sets[1]}</strong>` : ''}</span>
    </h1>
    <div class="match-hero__info">
      <p class="match-hero__when">${esc(timing)}</p>
      ${v && phase !== 'postponed' && !m.played ? `<p class="match-hero__place">${icon('pin')}<span><b>${esc(vName(v))}</b>${v.city ? ' · ' + esc(vCity(v)) : ''}</span></p>` : ''}
      ${phase === 'pending' ? '<p class="small">Le score sera affiché dès sa publication par la FFVB.</p>' : ''}
    </div>
    <div class="btns match-hero__actions">${primary}${secondary}</div>
    ${t && !p.home ? `<p class="match-hero__travel">${icon('car')} ${esc(t.label)} à <b>${clock(t.at)}</b> · ${dur(t.drive)} de route${t.est ? ' estimée' : ''}</p>` : ''}
    ${countdown ? `<div class="match-count"><span>Coup d’envoi dans</span><span class="num" data-count="${m.ko.getTime()}"></span></div>` : ''}
  </section>`;
}

function viewFixture(m) {
  if (!m || !M.isOurs(m)) return '<div class="card"><h1>Fiche match indisponible</h1><p><a class="link" href="./#calendrier">Voir le calendrier de Liévin 2</a></p></div>';
  const p = persp(m);
  const v = venueOf(m);
  const table = M.row(M.T);
  const published = fmt(new Date(D.generatedAt), { dateStyle: 'medium', timeStyle: 'short' });
  const canPlay = !m.played && !m.postponed;
  const score = m.played ? `<section class="card fixture-card">
    <div class="card__head"><h2 class="card__title">Le match set par set</h2>${resultChip(p)}</div>
    ${p.sets.length ? `<p class="small fixture-set-key">${esc(N(M.T))} <span>–</span> ${esc(N(p.opp))}</p>${setsHTML(p)}` : '<p class="muted small">Détail des sets indisponible.</p>'}
    <p class="fixture-score-note">${m.forfeit ? 'Résultat sur forfait.' : `${RES[p.code].label} · ${plural(p.pts, 'point')} au classement`}</p>
    ${m.sheetUrl ? `<a class="btn" href="${esc(m.sheetUrl)}" target="_blank" rel="noopener">${icon('sheet')}Feuille officielle FFVB</a>` : ''}
  </section>` : '';
  const practical = canPlay ? `<section class="card fixture-card">
    <h2 class="card__title">Infos pratiques</h2>
    ${v ? `<dl class="facts">
      <div><dt>Salle</dt><dd><b>${esc(vName(v))}</b>${vAddr(v) ? '<br>' + esc(vAddr(v)) : ''}</dd></div>
      ${v.note ? `<div><dt>Accès</dt><dd>${esc(cap(v.note.toLowerCase()))}</dd></div>` : ''}
      ${m.referee ? `<div><dt>Arbitrage</dt><dd>${esc(prettyName(m.referee))}</dd></div>` : ''}
    </dl>` : '<p>La salle reste à confirmer.</p>'}
  </section>` : '';
  const standings = `<section class="card fixture-card"><h2 class="card__title">Au classement</h2>
    ${m.rankAtPublication ? `<p>De la ${ordTxt(m.rankAtPublication.before)} à la ${ordTxt(m.rankAtPublication.after)} place lors de la publication du score.</p>` : ''}
    <p><b>${ordTxt(table.rank)}</b> · ${plural(table.pts, 'point')} au dernier classement FFVB de cette saison.</p>
    ${!archivedMatch ? '<a class="link" href="./#classement">Voir le classement</a>' : ''}
  </section>`;
  return `
    <div class="fixture-breadcrumb"><a href="./#calendrier">← Calendrier</a><span>Saison ${esc(D.source.season)}</span></div>
    ${dataNotice()}
    ${matchHero(m, true)}
    <div class="cols cols--2">
      <div class="stack">${score || practical}${canPlay ? scoutCard(m) : ''}</div>
      <div class="stack">
        ${standings}
        <section class="card fixture-card"><h2 class="card__title">Partager la rencontre</h2>
          <div class="btns">
            ${canPlay ? `<button type="button" class="btn" data-action="share" data-code="${esc(m.code)}">${icon('share')}Partager</button>` : ''}
            <button type="button" class="btn" data-action="copy" data-text="${esc(fixtureUrl(m))}">Copier le lien</button>
            ${!m.postponed ? `<button type="button" class="btn" data-action="poster" data-kind="${m.played ? 'result' : 'next'}" data-code="${esc(m.code)}">${icon('image')}Créer une affiche</button>` : ''}
          </div>
          <details class="fixture-qr">
            <summary>Afficher le QR code</summary>
            <img loading="lazy" src="${esc(fixturePath(m))}qr.png" width="160" height="160" alt="QR code de la fiche match">
            <a class="link" href="${esc(fixturePath(m))}qr.png" download="qr-${esc(m.code)}.png">Télécharger le QR code</a>
          </details>
        </section>
        ${!archivedMatch && !m.played ? '<a class="btn fixture-follow" href="./#notifications">Activer les rappels et résultats</a>' : ''}
      </div>
    </div>
    <p class="publication-note">Données officielles FFVB · ${esc(published)}</p>`;
}

/** Choix de l'application de navigation, plus l'adresse à copier. */
function routeMenu(m) {
  const v = venueOf(m);
  if (!v) return;
  const apple = v.lat != null ? `https://maps.apple.com/?daddr=${v.lat},${v.lon}` : `https://maps.apple.com/?daddr=${encodeURIComponent(`${vName(v)} ${vAddr(v)}`)}`;
  const t = travel(m);
  const dlg = $('#sheet');
  dlg.innerHTML = `<div class="sheet__in">
    <button type="button" class="iconbtn sheet__close" data-action="close" aria-label="Fermer">${icon('x')}</button>
    <h2 class="card__title" style="font-size:28px">Itinéraire</h2>
    <p><b>${esc(vName(v))}</b><br><span class="muted">${esc(vAddr(v))}${v.note ? ' · ' + esc(cap(v.note.toLowerCase())) : ''}</span></p>
    ${t?.drive ? `<p class="small">${dur(t.drive)} de route depuis ${esc(homeCity())} · ${Math.round(t.km)} km · <b>départ conseillé ${clock(t.at)}</b></p>` : ''}
    <div class="btns">
      <a class="btn btn--primary" href="${esc(mapsUrl(v))}" target="_blank" rel="noopener">${icon('nav')}Google Maps</a>
      ${wazeUrl(v) ? `<a class="btn" href="${esc(wazeUrl(v))}" target="_blank" rel="noopener">${icon('car')}Waze</a>` : ''}
      <a class="btn" href="${esc(apple)}" target="_blank" rel="noopener">${icon('pin')}Plans (Apple)</a>
      <button class="btn" type="button" data-action="copy" data-text="${esc(`${vName(v)}, ${vAddr(v)}`)}">Copier l'adresse</button>
    </div>
  </div>`;
  if (!dlg.open) dlg.showModal();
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
  if (!mode) return '';
  const total = (n - 1) * 2;
  const line = mode === 'down' ? n - rel : pro; // dernière place à l'abri / dernière place qualificative
  const inZone = mode === 'down' ? r.rank > line : r.rank <= line;
  const pivot = mode === 'down' ? (inZone ? st[line - 1] : st[line]) : (inZone ? st[line] : st[line - 1]);
  const gap = Math.abs(r.pts - pivot.pts);
  const field = mode === 'down' ? st.slice(Math.max(0, n - rel - 3)) : st.slice(0, Math.min(n, pro + 3));
  const rivals = new Set(field.map(s => s.team).filter(t => t !== M.T));
  const left = M.ours.filter(m => !m.played);
  const sixPointers = left.filter(m => rivals.has(persp(m).opp));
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
    ${sixPointers.length ? `<div class="stack" style="gap:6px;margin-top:12px"><span class="eyebrow">Matchs à 6 points</span>${sixPointers.map(m => {
      const pp = persp(m);
      return `<div class="result-line small"><span>${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))} · ${pp.home ? 'contre' : 'à'} ${esc(N(pp.opp))}</span><span class="muted">${ordTxt(M.row(pp.opp).rank)}</span></div>`;
    }).join('')}</div>` : ''}
    <div class="tablewrap" style="margin:12px -18px 0"><table>
      <thead><tr><th class="t-left">Au rythme actuel</th><th title="Points aujourd'hui">Pts</th><th title="Projection en fin de saison">Fin</th><th title="Classement moyen des adversaires restants (petit = calendrier difficile)">Calendrier</th></tr></thead>
      <tbody>${proj.map(s => `<tr class="mini${s.team === M.T ? ' us' : ''}"><td class="t-left">${teamHTML(s.team)}</td><td>${s.pts}</td><td class="pts">${s.proj}</td><td>${s.cal ? s.cal.toFixed(1).replace('.', ',') + '<span class="muted">e</span>' : '–'}</td></tr>`).join('')}</tbody>
    </table></div>
    <p class="note" style="margin-top:8px">Projection indicative : points par match × ${total} matchs. « Calendrier » : classement moyen des adversaires restants, plus c'est petit, plus c'est dur.</p>
  </section>`;
}

function drawCharts() {
  const b = $('[data-chart="bump"]');
  if (b) b.innerHTML = bumpChart(M.history, b.clientWidth);
  const r = $('[data-chart="rose"]');
  if (r) r.innerHTML = roseChart(r.clientWidth);
}
let resizeT;
window.addEventListener('resize', () => { clearTimeout(resizeT); resizeT = setTimeout(() => M && drawCharts(), 150); });

function tick() {
  const el = $('[data-count]');
  if (!el) return;
  const time = +el.dataset.count;
  if (Date.now() >= time && !document.querySelector('dialog[open]')) {
    M = buildModel();
    render();
  } else {
    const seconds = Math.max(0, Math.ceil((time - Date.now()) / 1000));
    const minutes = Math.floor(seconds / 60);
    const value = n => String(n).padStart(2, '0');
    el.textContent = `${minutes >= 60 ? value(Math.floor(minutes / 60)) + ':' : ''}${value(minutes % 60)}:${value(seconds % 60)}`;
  }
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
      : `<b class="small" style="font:700 15px var(--body)">${esc(hour(m.time))}</b><span class="when">${esc(shortDate(m))}</span>`;
  const v = venueOf(m);
  return `<div class="prow${us ? ' is-us' : ''}">
    <span class="when mono">${esc(m.code)}</span>
    ${teamHTML(m.home, { right: true })}
    ${us ? `<a class="mid" href="${esc(fixturePath(m))}" aria-label="Fiche ${esc(N(m.home))} – ${esc(N(m.away))}">${mid}</a>` : `<span class="mid">${mid}</span>`}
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
    <div class="card__head"><h2 class="card__title" id="jt">Le point sur la journée ${j}</h2><a class="link" href="#calendrier" data-goto-poule="${j}">Toutes les journées</a></div>
    <p class="round-status small muted">${plural(completed, 'résultat publié', 'résultats publiés')} sur ${list.length} rencontres</p>
    <div class="mlist" style="margin-top:6px">${list.map(prowHTML).join('')}</div>
  </section>`;
}

function progressHTML() {
  const segs = M.ours.map(m => {
    const p = persp(m);
    const cls = m.played ? (p.win ? 'W' : p.code === 'L1' ? 'L1' : 'L') : (m === M.next ? 'next' : '');
    const tip = m.played ? `J${m.journee} · ${RES[p.code].label} ${p.sf}-${p.sa} ${p.home ? 'contre' : 'à'} ${N(p.opp)}` : `J${m.journee} · ${shortDate(m)} ${p.home ? 'contre' : 'à'} ${N(p.opp)}`;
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
    <p class="small" style="margin-bottom:12px">Abonnez-vous une fois : les ${M.ours.length} matchs s'ajoutent à votre téléphone et les changements d'horaire se mettent à jour tout seuls.</p>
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
    <div><h1>Calendrier</h1><p>${team ? `Les ${M.ours.length} matchs de ${esc(N(M.T))}. Touchez un match pour la salle, l'itinéraire et le détail des sets.` : `Les ${M.matches.length} matchs de la poule, journée par journée.`}</p></div>
    <div class="seg" role="group" aria-label="Affichage">
      <button type="button" data-calmode="team" aria-pressed="${team}">${esc(N(M.T))}</button>
      <button type="button" data-calmode="poule" aria-pressed="${!team}">Toute la poule</button>
    </div>
  </div>
  ${team ? teamCalendar() : pouleCalendar()}`;
}

function teamCalendar() {
  const when = { next: m => !m.played, played: m => m.played, all: () => true }[state.calWhen];
  const where = { all: () => true, home: m => persp(m).home, away: m => !persp(m).home }[state.calWhere];
  const list = M.ours.filter(m => when(m) && where(m));
  if (state.calWhen === 'played') list.reverse(); // le plus récent d'abord
  const seg = (key, opts, label) => `<div class="seg" role="group" aria-label="${label}">${opts.map(([k, l]) => `<button type="button" data-cal="${key}" data-val="${k}" aria-pressed="${state[key] === k}">${l}</button>`).join('')}</div>`;
  let month = '';
  const rows = list.map(m => {
    const mo = cap(fmt(m.ko, { month: 'long', year: 'numeric' }));
    const head = mo !== month ? `<div class="monthhead">${esc(mo)}</div>` : '';
    month = mo;
    return head + matchRow(m);
  }).join('');
  return `
  <div class="cols cols--home">
    <section class="card card--flush">
      <div class="toolbar" style="padding:14px 18px;border-bottom:1px solid var(--line)">
        ${seg('calWhen', [['next', 'À venir'], ['played', 'Joués'], ['all', 'Tous']], 'Période')}
        ${seg('calWhere', [['all', 'Partout'], ['home', 'Domicile'], ['away', 'Extérieur']], 'Lieu')}
      </div>
      <div class="mlist">${rows || '<p class="empty">Aucun match pour ce filtre.</p>'}</div>
    </section>
    <div class="stack">
      <section class="card"><div class="card__head"><h2 class="card__title">Progression</h2></div>${progressHTML()}</section>
      ${subscribeCard()}
      ${tripsCard()}
    </div>
  </div>`;
}

function matchRow(m) {
  const p = persp(m);
  const v = venueOf(m);
  const isNext = m === M.next;
  const right = m.played
    ? `<span class="mrow__res">${resultChip(p)}<span class="small muted num">${p.pf}-${p.pa}</span></span>`
    : m.postponed ? '<span class="chip chip--bonus">Reporté</span>'
      : `<span class="mrow__res"><b style="font-size:19px">${esc(m.time ? hour(m.time) : '–')}</b>${isNext ? '<span class="chip chip--live">Prochain</span>' : `<span class="small muted">${esc(relDay(m) || (daysFromToday(m) > 0 ? `dans ${daysFromToday(m)} j` : ''))}</span>`}</span>`;
  return `
  <details class="mrow"${isNext ? ' open' : ''}>
    <summary class="mrow__sum">
      <span class="datebox${isNext ? ' is-next' : ''}">${m.postponed ? '<b>–</b>' : `<span>${esc(fmt(m.ko, { weekday: 'short' }).replace('.', ''))}</span><b>${esc(fmt(m.ko, { day: 'numeric' }))}</b><span>${esc(fmt(m.ko, { month: 'short' }).replace('.', ''))}</span>`}</span>
      <span class="mrow__main">
        <span class="mrow__line">${ha(m)}<span class="team">${badge(p.opp, 'sm')}<span class="team__name">${p.home ? '' : 'à '}${esc(N(p.opp))}</span></span></span>
        <span class="mrow__meta"><span>J${m.journee}</span>${v ? `<span>${esc(vName(v))}${v.city ? ', ' + esc(vCity(v)) : ''}</span>` : ''}${!p.home && v?.driveMin ? `<span>${icon('car', 'i-inline')} ${dur(v.driveMin)}</span>` : ''}</span>
      </span>
      ${right}
    </summary>
    <div class="mrow__body">${matchDetail(m)}</div>
  </details>`;
}

function matchDetail(m) {
  const p = persp(m);
  const v = m.postponed ? null : venueOf(m);
  const t = travel(m);
  const prev = previousMeeting(m);
  const facts = [];
  if (v) {
    facts.push(['Salle', `${esc(vName(v))}${m.venueGuessed ? ' <span class="muted">(salle habituelle)</span>' : ''}<br><span class="muted">${esc(vAddr(v))}${v.note ? ' · ' + esc(cap(v.note.toLowerCase())) : ''}</span>`]);
    const extra = [floorTxt(v.floor) && `Sol ${floorTxt(v.floor)}`, v.capacity && `${v.capacity} places`].filter(Boolean).join(' · ');
    if (extra) facts.push(['Infos salle', esc(extra)]);
  }
  if (!m.played && t) facts.push([t.label, `<b>${clock(t.at)}</b>${t.drive ? `<br><span class="muted">${dur(t.drive)} de route${t.est ? ' (estimation)' : ''} · ${Math.round(t.km)} km · arrivée ${t.buf} min avant</span>` : `<br><span class="muted">${t.buf} min avant le coup d'envoi</span>`}`]);
  if (m.referee) facts.push(['Arbitrage', esc(prettyName(m.referee))]);
  if (prev) {
    const pp = persp(prev);
    facts.push(['Match aller', prev.played ? `${resultChip(pp)} <span class="muted">${esc(shortDate(prev))}</span>` : esc(shortDate(prev))]);
  }
  facts.push(['Match', `<span class="mono">${esc(m.code)}</span> · ${m.postponed ? 'Nouvelle date à confirmer' : esc(longDate(m))}`]);
  return `
    ${m.played ? `<div class="stack" style="gap:8px">${setsHTML(p)}</div>` : ''}
    <dl class="facts">${facts.map(([k, val]) => `<div><dt>${esc(k)}</dt><dd>${val}</dd></div>`).join('')}</dl>
    <div class="btns">
      <a class="btn btn--primary btn--sm" href="${esc(fixturePath(m))}">Ouvrir la fiche match</a>
      ${v ? `<a class="btn btn--sm" href="${esc(mapsUrl(v))}" target="_blank" rel="noopener">${icon('nav')}Itinéraire</a>` : ''}
      ${v && wazeUrl(v) ? `<a class="btn btn--sm" href="${esc(wazeUrl(v))}" target="_blank" rel="noopener">${icon('car')}Waze</a>` : ''}
      ${!m.played && !m.postponed ? `<button class="btn btn--sm" type="button" data-action="agenda" data-code="${m.code}">${icon('calplus')}Agenda</button>
        <button class="btn btn--sm" type="button" data-action="share" data-code="${m.code}">${icon('share')}Partager</button>` : ''}
      ${m.sheetUrl ? `<a class="btn btn--sm" href="${esc(m.sheetUrl)}" target="_blank" rel="noopener">${icon('sheet')}Feuille de match</a>` : ''}
      ${!m.postponed ? `<button class="btn btn--sm" type="button" data-action="poster" data-kind="${m.played ? 'result' : 'next'}" data-code="${m.code}">${icon('image')}Affiche</button>` : ''}
    </div>`;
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
    <div class="mlist">${list.map(prowHTML).join('')}</div>
  </section>`;
}

// ---------- Classement ----------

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
      <td class="col-x">${s.setsFor}-${s.setsAgainst}</td><td class="col-x">${s.setsRatio != null ? s.setsRatio.toFixed(3) : coef(s.setsFor, s.setsAgainst)}</td>
      <td class="col-x">${s.ptsFor}-${s.ptsAgainst}</td><td class="col-x">${s.ptsRatio != null ? s.ptsRatio.toFixed(3) : coef(s.ptsFor, s.ptsAgainst)}</td>
      <td class="t-left">${formHTML(s.team)}</td>
    </tr>`;
  }).join('');
  return `
  <div class="pagehead">
    <div><h1>Classement</h1><p>${esc(D.source.pouleLabel)} · ${plural(M.played.length, 'match joué', 'matchs joués')} sur ${M.matches.length}.</p></div>
    <button type="button" class="btn btn--sm only-mobile" data-action="showall" aria-pressed="${state.showAll}">${state.showAll ? 'Vue compacte' : 'Toutes les colonnes'}</button>
  </div>
  <section class="card card--flush">
    <div class="tablewrap${state.showAll ? ' show-all' : ''}"><table>
      <thead><tr><th>#</th><th class="t-left">Équipe</th><th title="Points">Pts</th><th title="Joués">J</th><th title="Victoires">V</th><th title="Défaites">D</th>
        <th class="col-x">3-0</th><th class="col-x">3-1</th><th class="col-x">3-2</th><th class="col-x">2-3</th><th class="col-x">1-3</th><th class="col-x">0-3</th>
        <th class="col-x" title="Sets pour – contre">Sets</th><th class="col-x" title="Coefficient sets">Coef S</th><th class="col-x" title="Points pour – contre">Points</th><th class="col-x" title="Coefficient points">Coef P</th><th class="t-left">Forme</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    <div style="padding:12px 18px;border-top:1px solid var(--line)" class="legend">
      ${z.promotion ? '<span><i class="zkey zkey--up"></i>Montée</span>' : ''}${z.relegation ? '<span><i class="zkey zkey--down"></i>Descente</span>' : ''}
      <span><span class="form"><i class="W">V</i></span>3-0 / 3-1 · 3 pts</span><span><span class="form"><i class="W2">V</i></span>3-2 · 2 pts</span><span><span class="form"><i class="L1">D</i></span>2-3 · 1 pt</span><span><span class="form"><i class="L">D</i></span>1-3 / 0-3 · 0 pt</span>
    </div>
  </section>
  ${raceCard()}
  <section class="card"><div class="card__head"><h2 class="card__title">Évolution des places</h2><span class="eyebrow">Semaine après semaine</span></div>
    ${hist.length > 1 ? `<div class="chartbox" id="bump" data-chart="bump"></div><p class="note" style="margin-top:8px">Survolez ou touchez une équipe pour suivre sa courbe. Recalcul à partir des résultats officiels.</p>` : '<p class="empty">La courbe apparaîtra après la deuxième semaine de matchs.</p>'}
  </section>
  ${simCard()}
  <section class="card"><div class="card__head"><h2 class="card__title">Comment se fait le classement</h2></div>
    <div class="facts">
      <div><dt>Points par match</dt><dd>Victoire 3-0 ou 3-1 : 3 pts · Victoire 3-2 : 2 pts · Défaite 2-3 : 1 pt · Défaite 1-3 ou 0-3 : 0 pt</dd></div>
      <div><dt>En cas d'égalité</dt><dd>1. nombre de victoires · 2. coefficient sets (gagnés ÷ perdus) · 3. coefficient points (marqués ÷ encaissés)</dd></div>
    </div>
    ${M.officialMatches ? '' : '<p class="note" style="margin-top:10px">Le classement officiel diffère du simple calcul des résultats (pénalité ou forfait possible) : la colonne Pts reprend toujours la FFVB.</p>'}
  </section>`;
}

function bumpChart(hist, width) {
  const W = Math.max(300, Math.round(width)), narrow = W < 520;
  const H = Math.round(Math.min(340, Math.max(250, W * 0.42))), pl = 26, pr = narrow ? 46 : 140, pt = 12, pb = 30;
  const n = M.teams.length, k = hist.length;
  const x = i => pl + 8 + i * ((W - pr - pl - 16) / (k - 1));
  const y = r => pt + (r - 1) * ((H - pt - pb) / (n - 1));
  const order = [...M.teams.filter(t => t !== M.T), M.T];
  const grid = Array.from({ length: n }, (_, i) => `<line class="grid" x1="${pl}" x2="${W - pr + 4}" y1="${y(i + 1)}" y2="${y(i + 1)}"/><text x="${pl - 8}" y="${y(i + 1) + 4}" text-anchor="end">${i + 1}</text>`).join('');
  const xl = hist.map((h, i) => `<text x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(h.label)}</text>`).join('');
  const lines = order.map(t => {
    const pts = hist.map((h, i) => [x(i), y(h.rows[t].rank), h.rows[t]]);
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
    const us = t === M.T;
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
  const proj = [...rows.values()].sort(compareRows);
  return `
  <section class="card" aria-labelledby="sim-t">
    <div class="card__head"><h2 class="card__title" id="sim-t">Et si… ?</h2>
      <label class="small"><span class="sr">Journée à simuler</span><select id="sim-j">${open.map(x => `<option value="${x}"${x === j ? ' selected' : ''}>Journée ${x}</option>`).join('')}</select></label>
    </div>
    <div class="cols cols--2" style="gap:24px"><div>
    <p class="note" style="margin-bottom:6px">Choisissez un score pour chaque match et voyez le classement bouger. Vous pouvez enchaîner plusieurs journées.</p>
    <div>${list.map(m => `<div class="simrow">${teamHTML(m.home, { right: true, link: false })}
      <div class="seg" role="group" aria-label="Score ${esc(N(m.home))} – ${esc(N(m.away))}">${SIM_RESULTS.map(r => `<button type="button" data-sim="${m.code}" data-res="${r}" aria-pressed="${state.sim[m.code] === r}">${r}</button>`).join('')}</div>
      ${teamHTML(m.away, { link: false })}</div>`).join('')}</div>
    </div><div>
    <div class="toolbar" style="margin-bottom:6px"><span class="eyebrow">Classement projeté · ${plural(simulated.length, 'match simulé', 'matchs simulés')}</span>
      ${simulated.length ? '<button type="button" class="link tlink" data-action="simreset">Réinitialiser</button>' : ''}</div>
    <div class="tablewrap"><table>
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

// ---------- Adversaires ----------

function viewOpponents() {
  const opps = M.teams.filter(t => t !== M.T);
  const nextVs = t => M.ours.find(m => !m.played && persp(m).opp === t)?.ko ?? Infinity;
  opps.sort((a, b) => nextVs(a) - nextVs(b));
  return `
  <div class="pagehead"><div><h1>Adversaires</h1><p>Les ${opps.length} équipes de la poule, dans l'ordre de nos prochaines rencontres.</p></div></div>
  <div class="cols cols--2">
    <section class="card"><div class="card__head"><h2 class="card__title">Rose des déplacements</h2><span class="eyebrow">Depuis ${esc(homeCity())}</span></div>
      <div class="chartbox" id="rose" data-chart="rose"></div>
      <p class="note" style="margin-top:6px">Position réelle des salles (nord en haut), à vol d'oiseau. Le temps indiqué est le trajet en voiture.</p>
    </section>
    ${tripsCard()}
  </div>
  <div class="teams-grid">${opps.map(teamCard).join('')}</div>`;
}

function teamCard(t) {
  const r = M.row(t);
  const v = D.venues[D.teams[t]?.mainVenue];
  const meet = M.ours.filter(m => persp(m).opp === t);
  return `
  <button type="button" class="card tcard" data-team="${esc(t)}">
    <span class="tcard__head">${badge(t, 'lg')}<span><span class="tcard__name">${esc(N(t))}</span><br><span class="tcard__club">${esc(D.teams[t]?.clubName || '')}</span></span>
      <span class="tcard__rank"><b>${ord(r.rank)}</b><span>${plural(r.pts, 'pt')}</span></span></span>
    <span class="tcard__row"><span class="eyebrow">Forme</span>${formHTML(t)}</span>
    <span class="tcard__row"><span class="eyebrow">Face à nous</span><span class="h2h">${meet.map(m => {
      const p = persp(m);
      return m.played ? resultChip(p) : `<span class="chip${p.home ? ' chip--home' : ''}">${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))} · ${p.home ? 'dom.' : 'ext.'}</span>`;
    }).join('')}</span></span>
    ${v ? `<span class="tcard__row small"><span class="muted">${icon('pin', 'i-inline')} ${esc(vName(v))}, ${esc(vCity(v))}</span>${v.driveMin ? `<span class="num" style="white-space:nowrap">${dur(v.driveMin)}</span>` : ''}</span>` : ''}
  </button>`;
}

function tripsCard() {
  const trips = M.ours.filter(m => !persp(m).home).map(m => ({ m, v: venueOf(m) })).filter(x => x.v);
  const km = trips.reduce((s, x) => s + (x.v.driveKm || 0) * 2, 0);
  const min = trips.reduce((s, x) => s + (x.v.driveMin || 0) * 2, 0);
  const left = trips.filter(x => !x.m.played);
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
        return `<tr><td class="t-left">${esc(fmt(m.ko, { day: 'numeric', month: 'short' }))}</td><td class="t-left">${teamHTML(persp(m).opp)}</td><td>${v.driveMin ? dur(v.driveMin) : '–'}</td><td><b>${t ? clock(t.at) : '–'}</b></td></tr>`;
      }).join('')}</tbody>
    </table></div>
    <p class="note" style="padding:10px 18px 14px">Départ calculé pour arriver ${D.config.arrivalBufferMinutes ?? 60} min avant le coup d'envoi, trajet depuis ${esc(vName(D.venues[D.homeVenue] || { name: homeCity() }))}.</p>
  </section>`;
}

function roseChart(width) {
  const o = D.venues[D.homeVenue];
  if (o?.lat == null) return '<p class="empty">Coordonnées des salles indisponibles.</p>';
  const W = Math.max(290, Math.round(width)), Hh = Math.min(W, 440), CX = W / 2, C = Hh / 2, R = C - 22;
  const pts = M.teams.filter(t => t !== M.T).map(t => {
    const v = D.venues[D.teams[t]?.mainVenue];
    if (v?.lat == null) return null;
    const kx = (v.lon - o.lon) * 111.32 * Math.cos((o.lat * Math.PI) / 180), ky = (v.lat - o.lat) * 110.57;
    return { t, v, kx, ky, d: Math.hypot(kx, ky) };
  }).filter(Boolean);
  const max = Math.max(25, Math.ceil(Math.max(...pts.map(p => p.d)) / 25) * 25);
  const sc = R / max;
  for (const p of pts) {
    p.x = CX + p.kx * sc; p.y = C - p.ky * sc; p.ly = p.y + 4;
    p.tw = (S(p.t).length + (p.v.driveMin ? dur(p.v.driveMin).length : 0)) * 7 + 12;
    p.right = p.x >= CX ? p.x + 9 + p.tw < W : p.x - 9 - p.tw < 0;
  }
  // Écarte les étiquettes qui se chevauchent, de chaque côté.
  for (const side of [true, false]) {
    const s = pts.filter(p => p.right === side).sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1], b = s[i];
      if (b.ly - a.ly < 15 && Math.abs(b.x - a.x) < 90) {
        b.ly = a.ly + 15;
        // Salles voisines : les étiquettes s'alignent à l'extérieur du groupe.
        const edge = side ? Math.max(a.lx ?? a.x, b.x) : Math.min(a.lx ?? a.x, b.x);
        a.lx = b.lx = edge;
      }
    }
  }
  const rings = [];
  for (let d = 25; d <= max; d += 25) rings.push(`<circle class="ring" cx="${CX}" cy="${C}" r="${d * sc}"/><text x="${CX + 4}" y="${C + d * sc + 13}">${d} km</text>`);
  const dots = pts.map(p => {
    const lx = (p.lx ?? p.x) + (p.right ? 10 : -10);
    const tip = `<b>${esc(N(p.t))}</b><br>${esc(vName(p.v))}, ${esc(vCity(p.v))}<br>${p.v.driveMin ? `${dur(p.v.driveMin)} · ${Math.round(p.v.driveKm)} km en voiture` : `${Math.round(p.d)} km à vol d'oiseau`}`;
    return `<g>${Math.abs(p.ly - 4 - p.y) > 3 || (p.lx ?? p.x) !== p.x ? `<path d="M${p.x},${p.y}L${lx - (p.right ? 3 : -3)},${p.ly - 4}" stroke="var(--line-strong)"/>` : ''}
      <circle cx="${p.x}" cy="${p.y}" r="5" fill="var(--ink)" stroke="var(--card)" stroke-width="2"/>
      <text x="${lx}" y="${p.ly}" text-anchor="${p.right ? 'start' : 'end'}" class="lbl-strong">${esc(S(p.t))}<tspan class="muted-t" dx="5">${p.v.driveMin ? dur(p.v.driveMin) : ''}</tspan></text>
      <circle class="hit" cx="${p.x}" cy="${p.y}" r="13" data-tip="${esc(tip)}"/></g>`;
  }).join('');
  return `<svg class="chart" viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="Carte des salles adverses autour de ${esc(homeCity())}">
    ${rings.join('')}
    <path class="axis" d="M${CX},${C - R - 6}V${C + R + 6}M${CX - R - 6},${C}H${CX + R + 6}" stroke-dasharray="1 5"/>
    <text x="${CX}" y="12" text-anchor="middle" class="lbl-strong">N</text>
    ${dots}
    <circle cx="${CX}" cy="${C}" r="7" fill="var(--red)" stroke="var(--card)" stroke-width="2.5"/>
    <text x="${CX + 11}" y="${C + 17}" class="lbl-us">${esc(homeCity())}</text>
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
    <div class="result-line"><span class="eyebrow">Forme</span>${formHTML(t)}</div>
    ${t !== M.T && meet.length ? `<div class="stack" style="gap:8px"><span class="eyebrow">Face à ${esc(N(M.T))}</span>${meet.map(m => {
      const p = persp(m);
      return `<div class="result-line small"><span>${esc(longDate(m))} · ${p.home ? 'chez nous' : 'chez eux'}</span>${m.played ? resultChip(p) : `<span>${esc(hour(m.time))}</span>`}</div>`;
    }).join('')}</div>` : ''}
    ${venues.length ? `<div class="stack" style="gap:10px"><span class="eyebrow">Salles</span>${venues.map((v, i) => `
      <div class="vsline small"><b>${esc(vName(v))}${i ? ' <span class="muted">(repli)</span>' : ''}</b><span class="muted">${esc(vAddr(v))}${[floorTxt(v.floor), v.capacity && v.capacity + ' places'].filter(Boolean).map(x => ' · ' + esc(x)).join('')}</span>
      <span class="btns"><a class="btn btn--sm" href="${esc(mapsUrl(v))}" target="_blank" rel="noopener">${icon('nav')}Itinéraire</a>${v.driveMin && t !== M.T ? `<span class="small muted" style="align-self:center">${dur(v.driveMin)} depuis ${esc(homeCity())}</span>` : ''}</span></div>`).join('')}</div>` : ''}
    <div class="card card--flush"><div class="card__head"><h3 class="card__title" style="font-size:18px">Leur saison</h3></div><div class="mlist" style="margin-top:6px">${list.map(prowHTML).join('')}</div></div>
    ${info.website ? `<a class="btn" href="${esc(info.website)}" target="_blank" rel="noopener">${icon('ext')}Site du club</a>` : ''}
  </div>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}

// ---------- Statistiques ----------

function viewStats() {
  const ours = M.ours.filter(m => m.played).map(m => ({ m, ...persp(m) }));
  if (!ours.length) return `<div class="pagehead"><div><h1>Statistiques</h1></div></div><section class="card"><p class="empty">Les statistiques apparaîtront après le premier match.</p></section>`;
  const sets = ours.flatMap(x => x.sets.map((s, i) => ({ s, i, x })));
  const sw = ours.reduce((a, x) => a + x.sf, 0), sl = ours.reduce((a, x) => a + x.sa, 0);
  const pf = sets.reduce((a, x) => a + x.s[0], 0), pa = sets.reduce((a, x) => a + x.s[1], 0);
  const average = p => sets.length ? (p / sets.length).toFixed(1) : '–';
  const tb = ours.filter(x => x.sf + x.sa === 5);
  const close = sets.filter(z => Math.abs(z.s[0] - z.s[1]) <= 2);
  const split = home => { const l = ours.filter(x => x.home === home); return { n: l.length, w: l.filter(x => x.win).length, pts: l.reduce((a, x) => a + x.pts, 0), sf: l.reduce((a, x) => a + x.sf, 0), sa: l.reduce((a, x) => a + x.sa, 0) }; };
  const H = split(true), A = split(false);
  const bySet = [0, 1, 2, 3, 4].map(i => { const l = sets.filter(z => z.i === i); return { i, n: l.length, w: l.filter(z => z.s[0] > z.s[1]).length }; }).filter(b => b.n);
  const r = M.row(M.T);
  return `
  <div class="pagehead"><div><h1>Statistiques</h1><p>${esc(N(M.T))} · ${plural(ours.length, 'match joué', 'matchs joués')} · saison ${esc(D.source.season)}</p></div></div>
  <div class="kpis">
    <div class="kpi"><b class="num">${r.won}–${r.lost}</b><span>victoires – défaites</span></div>
    <div class="kpi"><b class="num">${r.pts}</b><span>points au classement</span></div>
    <div class="kpi"><b class="num">${sw}–${sl}</b><span>sets gagnés – perdus${sw + sl ? ` (${Math.round(sw / (sw + sl) * 100)} %)` : ''}</span></div>
    <div class="kpi"><b class="num">${average(pf)}</b><span>points marqués par set</span></div>
    <div class="kpi"><b class="num">${average(pa)}</b><span>points encaissés par set</span></div>
    <div class="kpi"><b class="num">${tb.filter(x => x.win).length}–${tb.filter(x => !x.win).length}</b><span>tie-breaks gagnés – perdus</span></div>
    <div class="kpi"><b class="num">${close.filter(z => z.s[0] > z.s[1]).length}–${close.filter(z => z.s[0] < z.s[1]).length}</b><span>sets serrés (2 pts d'écart)</span></div>
  </div>
  <section class="card"><div class="card__head"><h2 class="card__title">Écart de points, set par set</h2><span class="eyebrow">Au-dessus : set gagné</span></div>
    ${sets.length ? `<div class="tablewrap"><div class="chartbox" id="margins">${marginChart(ours.filter(x => x.sets.length))}</div></div>` : '<p class="empty">Détail des sets indisponible.</p>'}
  </section>
  <div class="cols cols--3">
    <section class="card"><div class="card__head"><h2 class="card__title">Domicile / extérieur</h2></div>
      <div class="tablewrap"><table><thead><tr><th class="t-left"></th><th>Matchs</th><th>V</th><th>Pts</th><th>Sets</th></tr></thead><tbody>
        <tr><td class="t-left">Domicile</td><td>${H.n}</td><td>${H.w}</td><td>${H.pts}</td><td>${H.sf}-${H.sa}</td></tr>
        <tr><td class="t-left">Extérieur</td><td>${A.n}</td><td>${A.w}</td><td>${A.pts}</td><td>${A.sf}-${A.sa}</td></tr>
      </tbody></table></div>
    </section>
    <section class="card"><div class="card__head"><h2 class="card__title">Set par set</h2><span class="eyebrow">Sets gagnés</span></div>
      <div class="bars">${bySet.map(b => `<div class="bar"><span>${b.i === 4 ? 'Tie-break' : `Set ${b.i + 1}`}</span><span class="bar__track"><span class="bar__fill" style="width:${(b.w / b.n) * 100}%;background:var(--win)"></span></span><span class="bar__val">${b.w}/${b.n}</span></div>`).join('')}</div>
    </section>
    ${recordsCard(true)}
  </div>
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
  const min = Math.min(...rows.map(r => r.v)) * 0.9;
  return `<section class="card"><div class="card__head"><h2 class="card__title">${esc(title)}</h2><span class="eyebrow">${esc(sub)}</span></div>
    <div class="bars">${rows.map((r, i) => `<div class="bar${r.t === M.T ? ' is-us' : ''}"><span class="team__name">${i + 1}. ${esc(N(r.t))}</span><span class="bar__track"><span class="bar__fill" style="width:${((r.v - min) / (max - min || 1)) * 100}%"></span></span><span class="bar__val">${r.v.toFixed(1)}</span></div>`).join('')}</div>
  </section>`;
}

function bigWin(m) {
  const homeWon = m.sets[0] > m.sets[1];
  const [w, l] = homeWon ? [m.home, m.away] : [m.away, m.home];
  const [sw, sl] = homeWon ? m.sets : [m.sets[1], m.sets[0]];
  const [pw, pl] = homeWon ? m.points : [m.points[1], m.points[0]];
  return ['Plus large victoire', `${sw}-${sl}`, `${N(w)} ${homeWon ? 'contre' : 'à'} ${N(l)} · J${m.journee} (${pw}-${pl})`];
}

function recordsCard(ours) {
  const pool = ours ? M.played.filter(M.isOurs) : M.played;
  if (!pool.length) return '';
  const allSets = pool.flatMap(m => m.setScores.map((s, i) => ({ m, s, i })));
  const longest = allSets.reduce((a, b) => (!a || b.s[0] + b.s[1] > a.s[0] + a.s[1] ? b : a), null);
  const margin = m => Math.abs(m.points[0] - m.points[1]);
  const closest = pool.filter(m => m.points.some(p => p > 0)).reduce((a, b) => (!a || margin(b) < margin(a) ? b : a), null);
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

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2600);
}

async function copy(text, done = 'Lien copié') {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { window.prompt?.('Copiez ce texte :', text); }
}

function shareText(m) {
  const v = venueOf(m);
  const teams = `${N(m.home)} ${m.played ? m.sets.join('–') : '–'} ${N(m.away)}`;
  const detail = m.postponed ? 'Match reporté · nouvelle date à confirmer'
    : m.played ? `Résultat officiel · ${longDate(m)}` : `${longDate(m)} · ${hour(m.time)} · Journée ${m.journee}`;
  return [`🏐 ${teams}`, detail, v && !m.postponed && !m.played ? [vName(v), vAddr(v)].filter(Boolean).join(', ') : '', fixtureUrl(m)].filter(Boolean).join('\n');
}

async function share(m) {
  const text = shareText(m);
  if (navigator.share) {
    try { await navigator.share({ title: `${N(m.home)} – ${N(m.away)}`, text: text.slice(0, text.lastIndexOf('\n')), url: fixtureUrl(m) }); return; }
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
  const end = new Date(m.ko.getTime() + (D.config.matchDurationMinutes || 120) * 60e3);
  const z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ev = matchEvent(m, D);
  const dates = m.time ? `${z(m.ko)}/${z(end)}`
    : `${m.date.replace(/-/g, '')}/${z(new Date(Date.parse(m.date) + 86400e3)).slice(0, 8)}`;
  const g = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(ev.summary)}&dates=${dates}&location=${encodeURIComponent(ev.location)}&details=${encodeURIComponent(ev.description)}`;
  const dlg = $('#sheet');
  dlg.innerHTML = `<div class="sheet__in">
    <button type="button" class="iconbtn sheet__close" data-action="close" aria-label="Fermer">${icon('x')}</button>
    <h2 class="card__title" style="font-size:28px">Ajouter à l'agenda</h2>
    <p>${esc(N(m.home))} – ${esc(N(m.away))}<br><span class="muted">${esc(longDate(m))} · ${esc(hour(m.time))}</span></p>
    <div class="btns">
      <a class="btn btn--primary" href="${esc(g)}" target="_blank" rel="noopener">Google Agenda</a>
      <button class="btn" type="button" data-action="ics" data-code="${m.code}">${icon('download')}Apple, Outlook (.ics)</button>
    </div>
    <hr class="divider">
    <p class="small">Pour avoir <b>toute la saison</b> et les changements d'horaire automatiquement :</p>
    <div class="btns"><a class="btn" href="${esc(calUrls().webcal)}">${icon('calplus')}S'abonner au calendrier</a><a class="btn" href="${esc(calUrls().google)}" target="_blank" rel="noopener">Abonnement Google</a></div>
  </div>`;
  if (!dlg.open) dlg.showModal();
}

// ---------- Affiches (réseaux sociaux) ----------

async function poster(kind, m, format = 'post') {
  const dlg = $('#poster');
  const request = Symbol();
  dlg._request = request;
  dlg.innerHTML = `<div class="poster__in"><img alt="Affiche en préparation"><p class="small muted">Préparation de l'affiche…</p></div>`;
  if (!dlg.open) dlg.showModal();
  try { await Promise.all(['900 120px "Big Shoulders Display"', '800 60px "Big Shoulders Display"', '600 30px Figtree', '700 30px "JetBrains Mono"'].map(f => document.fonts.load(f))); } catch { /* polices de secours */ }
  if (!dlg.open || dlg._request !== request) return;
  const c = document.createElement('canvas');
  const story = kind !== 'app' && format === 'story';
  c.width = 1080; c.height = story ? 1920 : 1350;
  const g = c.getContext('2d');
  const RED = '#D3122B', W = '#FFFFFF';
  const disp = (w, s) => `${w} ${s}px "Big Shoulders Display", "Arial Narrow", Impact, sans-serif`;
  const body = (w, s) => `${w} ${s}px Figtree, system-ui, sans-serif`;
  const fit = (txt, font, max, size) => { let s = size; do { g.font = font(s); s -= 4; } while (g.measureText(txt).width > max && s > 20); return s + 4; };
  g.fillStyle = RED; g.fillRect(0, 0, c.width, c.height);
  // Terrain stylisé en filigrane.
  g.save(); g.globalAlpha = 0.13; g.strokeStyle = W; g.lineWidth = 6; g.translate(600, 760); g.rotate((-8 * Math.PI) / 180);
  g.strokeRect(-620, -310, 1240, 620); g.lineWidth = 14; g.beginPath(); g.moveTo(0, -360); g.lineTo(0, 360); g.stroke();
  g.lineWidth = 6; g.beginPath(); g.moveTo(-207, -310); g.lineTo(-207, 310); g.moveTo(207, -310); g.lineTo(207, 310); g.stroke(); g.restore();
  if (story) g.translate(0, 245);
  g.fillStyle = W; g.fillRect(0, 1290, 1080, 60);
  g.fillStyle = W; g.textBaseline = 'alphabetic';
  g.font = disp(900, 54); g.fillText((D.config.clubShort || 'VC Liévin').toUpperCase(), 72, 120);
  g.globalAlpha = 0.85; g.font = body(600, 28); g.fillText(D.source.pouleLabel.toUpperCase(), 72, 164); g.globalAlpha = 1;
  const p = m ? persp(m) : null;
  const tagBox = (txt, y) => { g.font = disp(900, 50); const w = g.measureText(txt).width + 44; g.fillStyle = W; g.fillRect(72, y - 50, w, 66); g.fillStyle = RED; g.fillText(txt, 94, y); g.fillStyle = W; };
  if (kind === 'app') {
    // Affiche à imprimer pour le gymnase : le QR code ouvre la page d'installation.
    tagBox('L\'APPLI DE L\'ÉQUIPE', 300);
    g.font = disp(900, 150);
    ['SCANNEZ,', 'INSTALLEZ,', 'SUIVEZ-NOUS.'].forEach((t, i) => { g.globalAlpha = i === 2 ? 1 : 0.86; g.fillText(t, 68, 470 + i * 140); });
    g.globalAlpha = 1;
    const box = 380, bx = 72, by = 830, pad = 34;
    g.fillStyle = W;
    g.beginPath(); g.roundRect(bx, by, box, box, 24); g.fill();
    g.save(); g.translate(bx + pad, by + pad); g.scale((box - 2 * pad) / QR.size, (box - 2 * pad) / QR.size);
    g.fillStyle = '#17151B'; g.fill(new Path2D(QR.path)); g.restore();
    g.fillStyle = W; g.font = body(600, 36);
    ['Rappels avant chaque match', 'Résultats en direct', 'Classement à jour', 'iPhone et Android, gratuit'].forEach((t, i) => {
      g.beginPath(); g.arc(512, by + 52 + i * 70 - 12, 7, 0, Math.PI * 2); g.fill();
      g.fillText(t, 536, by + 52 + i * 70);
    });
    g.globalAlpha = 0.85; g.font = '700 30px "JetBrains Mono", ui-monospace, monospace';
    g.fillText(QR.url.replace(/^https:\/\//, '').replace(/#app$/, ''), 500, by + box - 14);
    g.globalAlpha = 1;
  } else if (kind === 'result' && m.played) {
    tagBox(p.win ? 'VICTOIRE' : 'DÉFAITE', 330);
    const names = [N(m.home), N(m.away)].map(s => s.toUpperCase());
    const s = Math.min(fit(names[0], x => disp(900, x), 700, 130), fit(names[1], x => disp(900, x), 700, 130));
    [[names[0], m.sets[0], 560], [names[1], m.sets[1], 760]].forEach(([n, v, y], i) => {
      g.globalAlpha = (i === 0) === (m.home === M.T) ? 1 : 0.78;
      g.font = disp(900, s); g.fillText(n, 72, y);
      g.font = disp(900, 190); g.textAlign = 'right'; g.fillText(String(v), 1008, y + 10); g.textAlign = 'left';
    });
    g.globalAlpha = 1;
    g.font = '700 46px "JetBrains Mono", ui-monospace, monospace';
    const line = m.setScores.map(x => `${x[0]}-${x[1]}`).join('  ');
    g.fillText(line, 72, 905);
    g.font = body(600, 34); g.globalAlpha = 0.9;
    g.fillText(`${longDate(m)} · Journée ${m.journee} · ${m.points[0]}-${m.points[1]} pts`, 72, 970);
    g.globalAlpha = 1; g.font = disp(900, 84);
    g.fillText(p.win ? 'BRAVO LES GARS !' : p.code === 'L1' ? 'UN POINT DE PRIS.' : 'ON SE RELÈVE.', 72, 1180);
  } else {
    tagBox(daysFromToday(m) === 0 ? 'JOUR DE MATCH' : 'PROCHAIN MATCH', 300);
    const names = [N(m.home), N(m.away)].map(s => s.toUpperCase());
    const s = Math.min(fit(names[0], x => disp(900, x), 936, 236), fit(names[1], x => disp(900, x), 936, 236));
    const y1 = 330 + s * 0.86, y2 = y1 + 74 + s * 0.86;
    g.font = disp(900, s); g.globalAlpha = m.home === M.T ? 1 : 0.8; g.fillText(names[0], 68, y1);
    g.globalAlpha = 0.7; g.font = disp(800, 42); g.fillText('CONTRE', 76, y1 + 58);
    g.font = disp(900, s); g.globalAlpha = m.away === M.T ? 1 : 0.8; g.fillText(names[1], 68, y2);
    g.globalAlpha = 1;
    const yDate = 980;
    g.font = disp(900, 76); g.fillText(`${longDate(m)} · ${hour(m.time)}`.toUpperCase(), 72, yDate);
    const v = venueOf(m);
    if (v) { g.font = body(600, 36); g.globalAlpha = 0.92; g.fillText(`${vName(v)}${v.city ? ', ' + vCity(v) : ''}`, 72, yDate + 64); g.globalAlpha = 1; }
    g.font = disp(900, 84); g.fillText(p.home ? 'VENEZ NOMBREUX !' : `ALLEZ ${prettyCity(M.T.replace(/\s+\d+$/, '')).toUpperCase()} !`, 72, 1180);
  }
  g.fillStyle = RED; g.font = body(700, 26); g.fillText(`${N(M.T).toUpperCase()} · SAISON ${D.source.season}`, 72, 1330);
  const url = c.toDataURL('image/png');
  const file = m ? `affiche-${m.code}-${kind}${story ? '-story' : ''}.png` : 'affiche-app-vc-lievin.png';
  const formats = m ? `<div class="seg" role="group" aria-label="Format de l'affiche">
    <button type="button" data-action="poster" data-kind="${kind}" data-code="${esc(m.code)}" data-format="post" aria-pressed="${!story}">Publication</button>
    <button type="button" data-action="poster" data-kind="${kind}" data-code="${esc(m.code)}" data-format="story" aria-pressed="${story}">Story</button>
  </div>` : '';
  dlg.innerHTML = `<div class="poster__in">
    ${formats}
    <img src="${url}" alt="${m ? `Affiche ${esc(N(m.home))} – ${esc(N(m.away))}` : 'Affiche : installez l\'app VC Liévin'}" width="${c.width}" height="${c.height}">
    <div class="btns">
      <a class="btn btn--primary" href="${url}" download="${file}">${icon('download')}Télécharger</a>
      <button class="btn" type="button" data-action="poster-share" data-file="${file}">${icon('share')}Partager</button>
      <button class="btn" type="button" data-action="close">Fermer</button>
    </div>
    <p class="note">PNG · ${c.width} × ${c.height}</p>
  </div>`;
  dlg._canvas = c;
}

async function sharePoster(file) {
  const c = $('#poster')._canvas;
  if (!c) return;
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  const f = new File([blob], file, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f] }); } catch { /* annulé */ }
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
      <div><b>L'app VC Liévin sur votre téléphone</b><span>Rappels de match et résultats en notification, en 3 gestes.</span></div>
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
    : 'VC Liévin sur l\'écran d\'accueil de votre téléphone : gratuite, sans store ni compte, toujours à jour.'}</p></div></div>
  <div class="cols cols--home">
    <div class="stack">
      ${DEVICE.standalone ? installedCard() : installCard()}
      ${notifCard()}
    </div>
    <div class="stack">
      ${phoneMock()}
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
        `<b>Touchez Partager</b> ${ichip('iosShare')}<br><span class="muted small">En bas de Safari. Sur iOS 26, touchez d'abord ${ichip('dotsH')} puis « Partager ».</span>`,
        `<b>Choisissez « Sur l'écran d'accueil »</b> ${ichip('addSquare')}<br><span class="muted small">Faites défiler la liste si vous ne le voyez pas.</span>`,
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
    <div class="card__head"><h2 class="card__title" id="inst-t">Installer en 30 secondes</h2></div>
    <div class="seg" role="group" aria-label="Appareil" style="margin-bottom:16px">${tabs.map(([k, l]) => `<button type="button" data-action="installtab" data-tab="${k}" aria-pressed="${tab === k}">${l}</button>`).join('')}</div>
    ${body}
  </section>`;
}

function notifCard() {
  const conf = pushConfigured();
  const ready = pushReady();
  const perm = 'Notification' in window ? Notification.permission : 'default';
  const usable = conf && ready && perm !== 'denied' && !push.busy;
  let status = '';
  if (!conf) status = '<p class="note">La mise en service des notifications est en cours : ce réglage s\'activera tout seul très bientôt.</p>';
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
    <div class="card__head"><h2 class="card__title" id="notif-t">Notifications</h2>${push.registered ? `<span class="chip chip--win">${icon('check', 'i-inline')} Activées</span>` : ''}</div>
    ${status}
    <div class="switches">${TOPICS.map(([k, label, desc]) => `
      <label class="switch${usable ? '' : ' is-off'}"><input type="checkbox" data-topic="${k}"${push.topics.includes(k) ? ' checked' : ''}${usable ? '' : ' disabled'}>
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
      ${push.registered ? `<label class="switch" style="margin-top:8px"><input type="checkbox" data-topic="admin" data-autosave${push.topics.includes('admin') ? ' checked' : ''}${usable ? '' : ' disabled'}>
        <span class="switch__ui" aria-hidden="true"></span><span class="switch__txt"><b>Alertes techniques</b><small>Pour l'administrateur du site : panne de mise à jour, jeton expiré.</small></span></label>` : ''}
    </details>
  </section>`;
}

function phoneMock() {
  const m = M.next;
  let title = 'Victoire 3-1 contre Arras 1', body = '25-20 · 23-25 · 25-18 · 25-22 · +3 pts';
  if (m) {
    const v = venueOf(m), t = travel(m);
    title = `Demain ${hour(m.time)} : ${N(m.home)} – ${N(m.away)}`;
    body = [v && `${vName(v)}${v.city ? ', ' + vCity(v) : ''}`, t && `${t.drive ? 'départ' : 'arrivée'} conseillé${t.drive ? '' : 'e'} ${clock(t.at)}`].filter(Boolean).join(' · ');
  }
  const ghosts = n => Array.from({ length: n }, () => '<i></i>').join('');
  return `<section class="card mockcard" aria-labelledby="mock-t">
    <div class="card__head"><h2 class="card__title" id="mock-t">Sur votre écran</h2><span class="eyebrow">Aperçu</span></div>
    <div class="phone" role="img" aria-label="Aperçu : l'icône VC Liévin sur l'écran d'accueil et une notification de rappel de match">
      <div class="phone__screen">
        <div class="phone__bar"><span>${fmt(new Date(), { hour: '2-digit', minute: '2-digit' })}</span><span class="phone__island"></span><span>5G</span></div>
        <div class="phone__notif"><img src="assets/icon-180.png" alt=""><div><div class="phone__app"><b>VC Liévin</b><span>maintenant</span></div><p><strong>${esc(title)}</strong>${esc(body)}</p></div></div>
        <div class="phone__grid">${ghosts(5)}<span class="phone__us"><img src="assets/icon-180.png" alt=""><small>VC Liévin</small></span>${ghosts(6)}</div>
        <div class="phone__dock">${ghosts(4)}</div>
      </div>
    </div>
    <p class="note" style="text-align:center;margin-top:12px">Exemple réel : le rappel que recevront les joueurs la veille du prochain match.</p>
  </section>`;
}

function qrSVG(cls = '') {
  return `<svg class="qr ${cls}" viewBox="-4 -4 ${QR.size + 8} ${QR.size + 8}" role="img" aria-label="QR code vers ${esc(QR.url)}" shape-rendering="crispEdges">
    <rect x="-4" y="-4" width="${QR.size + 8}" height="${QR.size + 8}" fill="#FFFFFF"/><path d="${QR.path}" fill="#17151B"/></svg>`;
}

function shareAppCard() {
  return `<section class="card" aria-labelledby="share-t">
    <div class="card__head"><h2 class="card__title" id="share-t">Partager à l'équipe</h2></div>
    <div class="qrline">${qrSVG('qr--lg')}<div class="stack" style="gap:10px">
      <p class="small">Montrez ce code à l'entraînement : il ouvre directement la page d'installation, avec les étapes adaptées au téléphone.</p>
      <div class="btns">
        <a class="btn btn--primary btn--sm" href="https://wa.me/?text=${encodeURIComponent(inviteText())}" target="_blank" rel="noopener">${icon('share')}Inviter sur WhatsApp</a>
        <button type="button" class="btn btn--sm" data-action="copy" data-text="${esc(inviteText())}">Copier le message</button>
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
    `🏐 L'appli de ${N(M.T)} est en ligne : prochain match, résultats, classement, itinéraires.`,
    m ? `Prochain match : ${longDate(m).toLowerCase()} à ${hour(m.time)}, ${N(m.home)} – ${N(m.away)}.` : '',
    '📲 Installez-la en 30 secondes et activez les notifications (rappel la veille, score dès sa publication) :',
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
  const text = `L'app de ${N(M.T)} : prochain match, résultats, classement et rappels. Installez-la ici :`;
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
  if (state.view === 'app' || state.view === 'accueil') render();
}

async function registerPush(topics) {
  await pushCall('/subscribe', { subscription: push.sub.toJSON(), topics });
  push.registered = true;
  push.topics = topics;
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
async function fetchSnapshot(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  if (!Number.isFinite(Date.parse(data?.generatedAt)) || !data.config || !data.source || !data.teams || !data.venues
      || !Array.isArray(data.matches) || !Array.isArray(data.standings) || !data.standings.some(s => s.team === data.config.team)) {
    throw new Error('Données FFVB invalides');
  }
  return { data, cached: res.headers.get('X-VCL-Cache') === 'fallback' };
}

async function loadData() {
  const live = await fetchSnapshot('data/data.json');
  if (!routeMatch || routeMatch[1] === seasonSlug(live.data.source.season)) return { ...live, archived: false };
  const archive = await fetchSnapshot(`data/seasons/${routeMatch[1]}.json`);
  if (seasonSlug(archive.data.source.season) !== routeMatch[1]) throw new Error('Saison archivée invalide');
  return { ...archive, archived: true };
}

async function refreshData(manual) {
  dataRequest ??= reload().finally(() => { dataRequest = null; });
  const msg = await dataRequest;
  if (manual) toast(msg);
}

async function reload() {
  try {
    const { data, cached, archived } = await loadData();
    const stateChanged = dataUnavailable !== cached || archivedMatch !== archived;
    dataUnavailable = cached;
    archivedMatch = archived;
    lastFetch = Date.now();
    if (!D) {
      D = data;
      M = buildModel();
      renderChrome();
      render();
      setInterval(tick, 1000);
      if (!archivedMatch) setInterval(() => { M = buildModel(); renderWhenReady(); refreshData(false); }, 600e3);
      if ('serviceWorker' in navigator && window.isSecureContext && window.top === window) {
        navigator.serviceWorker.register('sw.js').then(pushInit).catch(e => report('sw:register', e));
      }
      navigator.clearAppBadge?.().catch(() => {});
      if (location.hash === '#notifications') $('#notifications')?.scrollIntoView();
    } else {
      const changed = Date.parse(data.generatedAt) > Date.parse(D.generatedAt);
      const before = M.featured?.code;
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
      if (changed || stateChanged || M.featured?.code !== before) renderWhenReady();
      if (changed && !cached) return 'Nouvelles données chargées';
    }
    return cached ? 'Données hors connexion affichées' : 'Les données sont déjà à jour';
  } catch {
    if (!D) {
      $('#fresh').innerHTML = '<span>Réessayer</span>';
      if (!routeMatch || !$('#app .match-hero')) {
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
  if (!redrawAfterDialog) render();
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !D) return;
  navigator.clearAppBadge?.().catch(() => {});
  if (Date.now() - lastFetch > 10 * 60e3) refreshData(false);
});
window.addEventListener('online', () => refreshData(false));

// ---------- Événements ----------

document.addEventListener('click', e => {
  const el = e.target.closest('[data-team],[data-action],[data-cal],[data-calmode],[data-j],[data-sim],[data-goto-poule]');
  if (!el) return;
  const action = el.dataset.action;
  if (action === 'theme') return toggleTheme();
  if (action === 'refresh') return refreshData(true);
  if (action === 'close') return el.closest('dialog')?.close();
  if (!M) return;
  const code = el.dataset.code && M.byCode.get(el.dataset.code);
  if (el.dataset.code && !code) return;
  if (el.dataset.gotoPoule) { state.calMode = 'poule'; state.pouleJ = +el.dataset.gotoPoule; state.pouleTeam = ''; return; }
  if (el.dataset.team && !el.dataset.action) { e.preventDefault(); openTeam(el.dataset.team); return; }
  if (el.dataset.cal) { state[el.dataset.cal] = el.dataset.val; render(); return; }
  if (el.dataset.calmode) { state.calMode = el.dataset.calmode; store.set('calMode', state.calMode); render(); return; }
  if (el.dataset.j) { state.pouleJ = +el.dataset.j; render(); return; }
  if (el.dataset.sim) {
    state.sim[el.dataset.sim] = state.sim[el.dataset.sim] === el.dataset.res ? undefined : el.dataset.res;
    if (!state.sim[el.dataset.sim]) delete state.sim[el.dataset.sim];
    render(); return;
  }
  switch (action) {
    case 'share': share(code); break;
    case 'agenda': agendaMenu(code); break;
    case 'route': routeMenu(code); break;
    case 'ics': download(`${code.code}.ics`, new Blob([buildIcs({ name: N(M.T), events: [matchEvent(code, D)] })], { type: 'text/calendar' })); break;
    case 'poster': poster(el.dataset.kind, code, el.dataset.format); break;
    case 'poster-share': sharePoster(el.dataset.file); break;
    case 'copy': copy(el.dataset.text); break;
    case 'showall': state.showAll = !state.showAll; render(); break;
    case 'simreset': state.sim = {}; render(); break;
    case 'install': installApp(); break;
    case 'installtab': state.installTab = el.dataset.tab; render(); break;
    case 'promo-hide': store.set(el.dataset.key, '1'); render(); break;
    case 'push-on': enablePush(); break;
    case 'push-save': savePush(); break;
    case 'push-test': testPush(); break;
    case 'push-off': disablePush(); break;
    case 'share-app': shareApp(); break;
  }
});

document.addEventListener('change', e => {
  if (e.target.id === 'poule-team') { state.pouleTeam = e.target.value; render(); }
  if (e.target.id === 'sim-j') { state.simJ = +e.target.value; render(); }
  if (e.target.matches('[data-autosave]') && push.registered && !push.busy) savePush();
});

// Fermer une feuille en touchant le fond.
document.addEventListener('click', e => { if (e.target.tagName === 'DIALOG') e.target.close(); });
document.addEventListener('close', () => { if (redrawAfterDialog) renderWhenReady(); }, true);

// Infobulles des graphiques + mise en avant d'une équipe dans la courbe.
let tipEl = null;
function showTip(target) {
  const box = target.closest('.chartbox');
  if (!box) return;
  tipEl ??= Object.assign(document.createElement('div'), { className: 'tip', role: 'tooltip' });
  box.append(tipEl);
  tipEl.innerHTML = target.dataset.tip;
  const r = target.getBoundingClientRect(), b = box.getBoundingClientRect();
  const x = Math.min(Math.max(r.left + r.width / 2 - b.left, 70), b.width - 70);
  tipEl.style.left = `${x}px`;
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
  const dark = t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  const btn = $('#theme');
  if (btn) { btn.innerHTML = icon(dark ? 'sun' : 'moon'); btn.setAttribute('aria-label', dark ? 'Passer en thème clair' : 'Passer en thème sombre'); }
}
function toggleTheme() {
  const cur = document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const next = cur === 'dark' ? 'light' : 'dark';
  store.set('theme', next);
  applyTheme(next);
}

window.addEventListener('hashchange', () => {
  if (routeMatch) return;
  const v = location.hash.slice(1);
  const view = v === 'notifications' ? 'app' : VIEWS.some(x => x.id === v) ? v : 'accueil';
  if (view !== state.view) {
    state.view = view;
    if (M) render();
  }
  if (v === 'notifications') $('#notifications')?.scrollIntoView();
  else window.scrollTo({ top: 0 });
});

// ---------- Démarrage ----------

async function start() {
  applyTheme(store.get('theme'));
  document.querySelectorAll('[data-nav]').forEach(a => {
    const v = VIEWS.find(x => x.id === a.dataset.nav);
    if (a.closest('.tabbar')) a.innerHTML = `${icon(v.icon)}<span>${v.label}</span>`;
  });
  const hv = location.hash.slice(1);
  if (hv === 'notifications') state.view = 'app';
  else if (VIEWS.some(x => x.id === hv)) state.view = hv;
  await refreshData(false);
}

start();
