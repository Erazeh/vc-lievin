// Même affiche sur l’accueil, les liens permanents et le premier rendu statique.
import { hasCoords, kickoff, matchEvent, matchPath, matchPhase, matchPoints, parisDay, prettyCity, prettyName, resultExpectedAt, teamName } from './lib.js';
import { icon } from './icons.js';

const COURT = `<svg viewBox="0 0 200 112" fill="none" stroke="#fff" stroke-width="1.4"><rect x="10" y="11" width="180" height="90"/><path d="M100 3v106" stroke-width="3"/><path d="M70 11v90M130 11v90"/><path d="M70 101v9M130 101v9M70 2v9M130 2v9" stroke-dasharray="2 2"/><circle cx="148" cy="40" r="9"/><path d="M139.5 37c5 2 12 2 17-1M141 46c4-4 11-6 16-5M146 31c-1 5 1 13 6 17"/></svg>`;

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (date, options) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...options }).format(date);
const clock = date => fmt(date, { hour: '2-digit', minute: '2-digit' }).replace(':', 'h');
const duration = min => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}`;

export function publicationTime(data, now = Date.now(), cached = false) {
  const date = new Date(data.generatedAt);
  const age = (now - date) / 36e5;
  const day = fmt(date, { day: 'numeric', month: 'short' });
  const ago = age < 1 ? 'il y a moins d’une heure' : age < 24 ? `il y a ${Math.floor(age)} h` : `le ${day}`;
  const short = age < 24 ? clock(date) : day;
  const title = `Données FFVB récupérées le ${fmt(date, { dateStyle: 'full', timeStyle: 'short' })}. Touchez pour actualiser.`;
  const text = cached ? '<span>En cache</span>' :
    `<span class="fresh__long">Mis à jour ${ago}</span><span class="fresh__short">FFVB · ${short}</span>`;
  return { state: cached || age >= 36 ? 'late' : 'ok', title, text: text + `<span class="sr"> · ${esc(title)}</span>` };
}

export const venueFor = (data, m) => (m.venue && data.venues[m.venue]) || (m.venueName ? { name: m.venueName } : null);
export const vName = v => prettyName(v.name || 'Salle à confirmer');
export const vCity = v => prettyCity(v.city || '');
export const vAddr = v => [v.street && prettyName(v.street), [v.postcode, vCity(v)].filter(Boolean).join(' ')].filter(Boolean).join(', ');
export const canNavigate = v => Boolean(v && (hasCoords(v) || (v.city && (v.name || v.street))));
const destination = v => hasCoords(v) ? `${v.lat},${v.lon}` : encodeURIComponent([vName(v), vAddr(v)].filter(Boolean).join(', '));
export const mapsUrl = v => `https://www.google.com/maps/dir/?api=1&destination=${destination(v)}`;
export const appleUrl = v => `https://maps.apple.com/?daddr=${destination(v)}`;
export const wazeUrl = v => hasCoords(v) ? `https://waze.com/ul?ll=${destination(v)}&navigate=yes` : null;
export const photoName = (data, m) => m.played ? 'result' : m.home === data.config.team ? 'home' : 'away';

// Les scores sont toujours lus du point de vue du club sur ses propres fiches.
export function scoreFor(data, m) {
  const away = m.away === data.config.team;
  const order = pair => away ? [pair[1], pair[0]] : pair;
  const [ours, theirs] = order(m.sets);
  const win = ours > theirs;
  const pts = matchPoints(ours, theirs);
  const label = (win ? 'Victoire' : 'Défaite') + (m.forfeit ? ' sur forfait' : ours + theirs === 5 ? ' au tie-break' : '');
  return { ours, theirs, pts, label, win, sets: (m.setScores || []).map(order) };
}

export function journey(data, m) {
  if (!m.time || m.postponed || m.played) return null;
  const buf = data.config.arrivalBufferMinutes ?? 60;
  const arrival = +kickoff(m) - buf * 60000;
  const city = prettyCity(data.venues[data.homeVenue]?.city || 'Liévin');
  if (m.home === data.config.team) return { label: 'Arrivée conseillée', at: arrival, arrival, buf };
  const v = venueFor(data, m);
  if (m.venueGuessed || !canNavigate(v) || !Number.isFinite(v.driveMin) || v.driveMin <= 0) return null;
  // Arrondir le départ vers le bas sans repousser l’heure d’arrivée visée.
  const at = Math.floor((arrival - v.driveMin * 60000) / 300000) * 300000;
  return { label: `Départ conseillé de ${city}`, at, arrival, buf, drive: v.driveMin, km: v.driveKm };
}

export const scheduleLabel = (time, date) => clock(time) + (parisDay(time) < date ? ' la veille' : '');

export function googleAgendaUrl(data, m) {
  const ev = matchEvent(m, data);
  const compact = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const ko = kickoff(m);
  const end = new Date(+ko + (data.config.matchDurationMinutes || 120) * 60000);
  const dates = m.time ? `${compact(ko)}/${compact(end)}`
    : `${m.date.replace(/-/g, '')}/${compact(new Date(Date.parse(m.date) + 86400e3)).slice(0, 8)}`;
  return 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
    action: 'TEMPLATE', text: ev.summary, dates, location: ev.location || '', details: ev.description || ''
  });
}

// Réveiller l’interface aux changements utiles, même si le réseau ne répond plus.
export function nextTransition(data, matches, now) {
  const tomorrow = new Date(Date.parse(parisDay(now)) + 86400e3).toISOString().slice(0, 10);
  let next = +kickoff({ date: tomorrow, time: '00:00' });
  const consider = time => { if (time > now && time < next) next = time; };
  consider(Date.parse(data.generatedAt) + 36 * 3600e3);
  for (const m of matches) {
    if (m.played || m.postponed || !m.time) continue;
    const ko = +kickoff(m);
    consider(ko);
    consider(resultExpectedAt(m));
    if (ko <= now || ![m.home, m.away].includes(data.config.team)) continue;
    consider(ko - 90 * 60000);
    const t = journey(data, m);
    if (t) {
      consider(t.at + 60000);
      consider(t.arrival + 60000);
    }
  }
  return next;
}

export const adviceActive = (trip, now) => Boolean(trip && now < trip.at + 60000);

function lastSync(data) {
  const time = fmt(new Date(data.generatedAt), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<p class="game-sync">Mise à jour FFVB du ${esc(time)}</p>`;
}

function poster(data, m, phase, now) {
  const home = m.home === data.config.team;
  const opp = teamName(home ? m.away : m.home, data.config);
  const full = fmt(kickoff(m), { weekday: 'long', day: 'numeric', month: 'long' });
  const date = full[0].toUpperCase() + full.slice(1);
  const tomorrow = Date.parse(m.date) - Date.parse(parisDay(now)) === 86400000;
  const intro = phase === 'today' ? 'Aujourd’hui' : phase === 'upcoming' && tomorrow ? 'Demain' : '';
  const ribbon = `${home ? 'À domicile' : 'À l’extérieur'} · J${m.journee}`;
  const variant = photoName(data, m);
  const size = opp.length > 13 ? ' long' : opp.length > 9 ? ' medium' : '';
  return `<div class="game-art">
    <img class="game-art__photo" src="assets/photos/${variant}-800.webp" srcset="assets/photos/${variant}-800.webp 800w, assets/photos/${variant}-1440.jpg 1440w" sizes="(min-width: 1280px) 682px, (min-width: 800px) 55vw, 100vw" width="1440" height="960" alt="" fetchpriority="high">
    <div class="game-art__words">
      <span class="game-art__label">${esc(ribbon)}</span>
      <h1 class="game-art__opponent${size}" id="match-title"><span class="sr">${esc(teamName(data.config.team, data.config))} contre </span>${esc(opp)}</h1>
      ${m.postponed ? '' : `<p>${intro ? intro + ' · ' : ''}<time datetime="${esc(m.date)}">${esc(date)}</time></p>`}
    </div>
    <span class="game-art__court" aria-hidden="true">${COURT}</span>
  </div>`;
}

function resultBoard(data, m) {
  const p = scoreFor(data, m);
  const teams = [data.config.team, m.home === data.config.team ? m.away : m.home];
  return `<div class="game-result">
    <p class="game-kicker">${p.label}</p>
    <p class="game-total" aria-label="${p.ours} sets à ${p.theirs}">${p.ours}<span>–</span>${p.theirs}</p>
    <p class="game-sub">${m.forfeit ? 'Résultat sur forfait' : p.pts ? `+${p.pts} point${p.pts > 1 ? 's' : ''} au classement` : 'Aucun point au classement'}</p>
    ${p.sets.length ? `<table class="game-sets"><caption class="sr">Le match set par set</caption>
        <thead><tr><th scope="col">Équipe</th>${p.sets.map((_, i) => `<th scope="col">${i === 4 ? 'TB' : 'S' + (i + 1)}</th>`).join('')}</tr></thead>
        <tbody>${teams.map((team, i) => `<tr><th scope="row">${esc(teamName(team, data.config))}</th>${p.sets.map(s => `<td>${s[i] > s[1 - i] ? `<strong>${s[i]}</strong>` : s[i]}</td>`).join('')}</tr>`).join('')}</tbody>
      </table>` : '<p class="muted">Détail des sets indisponible.</p>'}
  </div>`;
}

function timings(data, m, now, staticView) {
  const t = journey(data, m);
  const home = m.home === data.config.team;
  const time = m.time?.replace(':', 'h');
  if (!time) return '<div class="game-message"><p class="game-kicker">Coup d’envoi</p><p>Horaire à confirmer</p></div>';
  const advice = adviceActive(t, now);
  const hint = t ? home ? `${duration(t.buf)} avant le coup d’envoi` : `${duration(t.drive)} de trajet estimé` : 'Temps de trajet indisponible';
  const countdown = !staticView && +kickoff(m) - now <= 90 * 60000;
  const arrival = t && !home && now < t.arrival + 60000;
  const secondary = (label, value) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
  return `<div class="game-schedule${home && advice ? ' at-home' : ''}">
    <p class="game-kicker">${esc(advice ? t.label : 'Coup d’envoi')}</p>
    <p class="game-time">${advice ? clock(t.at) : time}${advice && parisDay(t.at) < m.date ? '<small> la veille</small>' : ''}</p>
    ${countdown && !advice ? `<p class="game-sub">Dans <span class="num" role="timer" aria-live="off" data-count="${+kickoff(m)}"></span></p>`
      : advice || !home ? `<p class="game-sub">${esc(hint)}</p>` : ''}
    ${advice || arrival ? `<dl class="game-hours">
      ${advice ? secondary('Coup d’envoi', time) : ''}
      ${arrival ? secondary('Arrivée conseillée', scheduleLabel(t.arrival, m.date)) : ''}
    </dl>` : ''}
    ${countdown && advice ? `<p class="game-count">Coup d’envoi dans <span role="timer" aria-live="off" data-count="${+kickoff(m)}"></span></p>` : ''}
  </div>`;
}

export function matchHero(data, m, { detail = false, now = Date.now(), ios = false, staticView = false } = {}) {
  const phase = matchPhase(m, now);
  const venue = m.postponed ? null : venueFor(data, m);
  const code = esc(m.code);
  const isUpcoming = phase === 'today' || phase === 'upcoming';
  const isAway = m.away === data.config.team;
  const navigable = canNavigate(venue) && !m.venueGuessed;
  const routeFirst = navigable && (phase === 'today' || isAway);
  const url = esc(matchPath(data.source.season, m.code));
  const route = navigable ? `<a class="game-link" href="${esc(ios ? appleUrl(venue) : mapsUrl(venue))}" target="_blank" rel="noopener">${icon('nav')}Itinéraire</a>` : '';
  const action = (name, glyph, label) => `<button type="button" class="game-link" data-action="${name}" data-code="${code}">${icon(glyph)}${label}</button>`;
  const agendaLabel = m.rescheduled ? 'Mettre à jour l’agenda' : 'Ajouter à l’agenda';
  const agenda = !isUpcoming ? '' : staticView
    ? `<a class="game-link" href="${esc(googleAgendaUrl(data, m))}" target="_blank" rel="noopener">${icon('calplus')}${agendaLabel}</a>`
    : action('agenda', 'calplus', agendaLabel);
  const more = detail ? (staticView ? '' : action('share', 'share', 'Partager')) : `<a class="game-link" href="${url}">Fiche match${icon('right')}</a>`;
  const sheet = m.played && /^https:\/\//.test(m.sheetUrl) ? `<a href="${esc(m.sheetUrl)}" class="game-link" target="_blank" rel="noopener">${icon('sheet')}Feuille FFVB</a>` : '';
  const primary = isUpcoming ? routeFirst ? route : agenda || route : m.played && detail ? sheet : more;
  const secondary = isUpcoming ? [routeFirst ? agenda : route, more] : [detail ? more : sheet];
  const address = venue ? `${icon('pin')}<span><b>${esc(vName(venue))}</b>${vAddr(venue) ? `<span>${esc(vAddr(venue))}</span>` : ''}${m.venueGuessed ? '<em>Salle habituelle à confirmer</em>' : ''}</span>` : '';
  const location = !venue ? '<p class="game-sub">Salle à confirmer</p>' : staticView || !navigable
    ? `<div class="game-venue">${address}${navigable ? icon('right') : ''}</div>${!navigable && !m.venueGuessed ? '<small>Adresse à confirmer</small>' : ''}`
    : `<button class="game-venue" type="button" data-action="route" data-code="${code}" aria-haspopup="dialog">${address}${icon('right')}<span class="sr">Choisir l’application de navigation ou copier l’adresse</span></button>`;
  const status = m.postponed ? 'Nouvelle date à confirmer' : 'Résultat en attente';
  return `<section class="match-hero${detail ? ' is-detail' : ''}" data-match-phase="${phase}" aria-labelledby="match-title">
    ${poster(data, m, phase, now)}
    <div class="game-panel">
      ${m.rescheduled && isUpcoming ? '<p class="game-change">Nouvelle date ou nouvel horaire</p>' : ''}
      ${m.played ? resultBoard(data, m)
        : isUpcoming ? timings(data, m, now, staticView) + location
        : `<div class="game-message"><p class="game-kicker">${m.postponed ? 'Match reporté' : 'Coup d’envoi' + (m.time ? ' · ' + m.time.replace(':', 'h') : '')}</p>
          <p>${status}</p><small>${m.postponed ? 'Les horaires et le trajet seront précisés après confirmation.' : 'Le score apparaîtra dès sa publication par la FFVB.'}</small>${lastSync(data)}</div>`}
      <div class="game-actions">
        ${primary ? `<div class="game-main">${primary}</div>` : ''}
        <div class="game-more">${secondary.filter(item => item && item !== primary).join('')}</div>
      </div>
    </div>
  </section>`;
}
