import assert from 'node:assert/strict';
import test from 'node:test';
import { calendarFilters, calendarHash } from '../assets/calendar.js';
import { featuredMatch, kickoff, matchEvent, matchPhase, wasRescheduled } from '../assets/lib.js';
import {
  adviceActive, appleUrl, canNavigate, googleAgendaUrl, journey, mapsUrl, matchHero,
  nextTransition, publicationTime, scheduleLabel, scoreFor, wazeUrl
} from '../assets/match.js';
import { socialPreview } from '../scripts/og.mjs';

const team = 'LIEVIN 2';
const opp = 'OIGNIES 1';
const venue = { name: 'COMPLEXE COUBERTIN LEMAIRE', city: 'OIGNIES', street: 'AVENUE DES SPORTS', postcode: '62590',
  lat: 50.472295, lon: 2.994847, driveMin: 25, driveKm: 21.1 };
const data = {
  source: { season: '2026/2027', pouleLabel: 'Régionale 1 Masculins HDF · Poule A' },
  generatedAt: '2027-01-24T05:30:00Z',
  config: { team, siteUrl: 'https://example.org/vc-lievin/', arrivalBufferMinutes: 60 },
  homeVenue: 'lievin',
  venues: { lievin: { name: 'SALLE NOEL JOSEPHE', street: 'RUE ALBAN DU SOUICH', city: 'LIEVIN' }, oignies: venue }
};
const away = { code: '1MA046', home: opp, away: team, date: '2027-01-24', time: '15:00', journee: 10, venue: 'oignies' };
const home = { ...away, code: '1MA045', home: team, away: 'LILLERS 1', date: '2027-01-09', time: '21:00', journee: 9, venue: 'lievin' };
const result = { ...away, played: true, sets: [3, 2], setScores: [[25, 9], [25, 23], [17, 25], [20, 25], [15, 12]], sheetUrl: 'https://example.org/feuille' };
const when = time => Date.parse('2027-01-24T' + time + '+01:00');
const screen = (m, options = {}) => matchHero(data, m, { now: when('10:00'), ...options });

test('déplacement en heure de Paris, marge d’arrivée et arrondi prudent', () => {
  const trip = journey(data, away);
  assert.equal(trip.at, when('13:35'));
  assert.equal(trip.arrival, when('14:00'));
  const long = { ...data, venues: { oignies: { ...venue, driveMin: 27 } } };
  assert.equal(journey(long, away).at, when('13:30'));
  const early = { ...away, time: '01:00' };
  assert.equal(scheduleLabel(journey(data, early).at, early.date), '23h35 la veille');
  for (const date of ['2027-03-28', '2027-10-31']) {
    assert.equal(scheduleLabel(journey(data, { ...away, date }).at, date), '13h35');
  }
  assert.equal(+kickoff({ ...away, date: '2027-03-28' }), Date.parse('2027-03-28T13:00Z'));
});

test('accueil, HTML initial et fiche conservent les repères et le lien direct', () => {
  for (const options of [{}, { detail: true }, { staticView: true }, { staticView: true, detail: true }]) {
    const html = screen(away, options);
    for (const label of ['Dimanche 24 janvier', 'Départ conseillé de Liévin', '13h35', '25 min de trajet estimé', '15h00', '14h00', 'Complexe Coubertin Lemaire', '62590 Oignies']) {
      assert.ok(html.includes(label), label);
    }
    assert.match(html, /game-main[^>]*><a [^>]+google\.com\/maps/);
    assert.equal((html.match(/>Itinéraire</g) ?? []).length, 1);
    assert.equal((html.match(/>Partager</g) ?? []).length, options.detail && !options.staticView ? 1 : 0);
  }
  assert.match(screen(away, { ios: true }), /maps\.apple\.com/);
  const relabel = screen({ ...away, rescheduled: true });
  assert.match(relabel, /Nouvelle date ou nouvel horaire/);
  assert.match(relabel, /Mettre à jour l’agenda/);
});

test('un décalage d’heure seul suffit à signaler la mise à jour de l’agenda', () => {
  assert.equal(wasRescheduled(null, away), false);
  assert.equal(wasRescheduled(away, away), false);
  assert.equal(wasRescheduled({ ...away, time: '14:30' }, away), true);
  assert.equal(wasRescheduled({ ...away, time: null }, away), true);
  assert.equal(wasRescheduled({ ...away, date: '2027-01-23' }, away), true);
  assert.equal(wasRescheduled({ ...away, postponed: true }, away), true);
  assert.equal(wasRescheduled({ ...away, rescheduled: true }, away), true);
  assert.equal(wasRescheduled({ ...away, rescheduled: true }, { ...away, postponed: true }), false);
  assert.equal(wasRescheduled({ ...away, rescheduled: true }, result), false);
});

test('à domicile, arrivée et agenda en semaine, itinéraire le jour J', () => {
  const early = screen(home, { now: Date.parse('2027-01-08T10:00Z') });
  assert.match(early, /Arrivée conseillée[\s\S]*20h00[\s\S]*21h00/);
  assert.match(early, /game-main"><button [^>]*data-action="agenda"/);
  assert.match(early, /Demain/);
  const today = screen(home, { now: Date.parse('2027-01-09T12:00Z') });
  assert.match(today, /Aujourd’hui/);
  assert.match(today, /game-main"><a [^>]*google\.com/);
  assert.doesNotMatch(today, /Départ conseillé/);
});

test('aucune heure inventée, aucune consigne de trajet vers une salle incertaine', () => {
  const untimed = { ...away, time: null };
  assert.equal(journey(data, untimed), null);
  assert.match(screen(untimed), /Horaire à confirmer/);
  assert.match(screen(untimed), /Itinéraire/);
  assert.doesNotMatch(screen(untimed), /12h00|Départ conseillé|data-count/);
  for (const m of [{ ...away, venue: null }, { ...away, venue: null, venueName: 'COUBERTIN' }, { ...away, venueGuessed: true }]) {
    assert.equal(journey(data, m), null);
    assert.doesNotMatch(screen(m), /Itinéraire|Départ conseillé|data-action="route"/);
    assert.match(screen(m), /à confirmer/);
  }
  for (const driveMin of [null, 0, -1, NaN]) {
    const missing = { ...data, venues: { oignies: { ...venue, driveMin } } };
    assert.equal(journey(missing, away), null);
    assert.match(matchHero(missing, away, { now: when('10:00') }), /Itinéraire/);
  }
});

test('trois applications de guidage partagent les mêmes coordonnées, sinon recherche par adresse', () => {
  assert.equal(new URL(mapsUrl(venue)).searchParams.get('destination'), '50.472295,2.994847');
  assert.equal(new URL(appleUrl(venue)).searchParams.get('daddr'), '50.472295,2.994847');
  assert.equal(new URL(wazeUrl(venue)).searchParams.get('ll'), '50.472295,2.994847');
  const approx = { ...venue, geoPrecision: 'locality' };
  assert.equal(wazeUrl(approx), null);
  assert.match(new URL(mapsUrl(approx)).searchParams.get('destination'), /Coubertin Lemaire, Avenue des Sports, 62590 Oignies/);
  assert.equal(canNavigate({ name: 'Salle Coubertin' }), false);
  assert.equal(canNavigate({ lat: 0, lon: 0 }), false);
  for (const bad of [approx, { lat: 0, lon: 0 }, { lat: 95, lon: 185 }]) {
    const game = { ...data, venues: { oignies: { ...venue, ...bad } } };
    assert.equal(matchEvent(away, game).geo, null);
    assert.equal(wazeUrl(game.venues.oignies), null);
  }
  assert.deepEqual(matchEvent(away, data).geo, [venue.lat, venue.lon]);
});

test('bascule sans rechargement, de la dernière heure au résultat attendu', () => {
  const transition = at => nextTransition(data, [away], at);
  assert.equal(transition(when('12:00')), when('13:30'));
  assert.equal(transition(when('13:30')), when('13:36'));
  assert.equal(transition(when('13:36')), when('14:01'));
  assert.equal(transition(when('14:01')), when('15:00'));
  assert.equal(adviceActive(journey(data, away), when('13:35:59')), true);
  assert.doesNotMatch(screen(away, { now: when('13:36') }), /Départ conseillé|13h35/);
  assert.match(screen(away, { now: when('13:36') }), /14h00/);
  assert.doesNotMatch(screen(away, { now: when('14:01') }), /Arrivée conseillée/);
  assert.match(screen(away, { now: when('14:59:59') }), /data-count=/);
  const pending = screen(away, { now: when('15:00') });
  assert.match(pending, /Résultat en attente/);
  assert.match(pending, /Mise à jour FFVB/);
  assert.doesNotMatch(pending, /data-count|Départ conseillé|Itinéraire|agenda|en direct/);
  assert.equal(nextTransition(data, [], when('23:45')), Date.parse('2027-01-24T23:00Z'));
});

test('report, dernier match sans score, nouvelle saison et calendrier vide', () => {
  const postponed = { ...away, postponed: true };
  assert.equal(matchPhase(postponed, when('14:00')), 'postponed');
  assert.equal(featuredMatch([postponed], when('14:00')), postponed);
  assert.doesNotMatch(screen(postponed), /15h00|13h35|Itinéraire|agenda|Coubertin/);
  assert.match(screen(postponed), /Nouvelle date à confirmer/);
  assert.equal(featuredMatch([{ ...home, played: true }, away], Date.parse('2027-02-01')), away);
  assert.equal(featuredMatch([], when('14:00')), undefined);
  assert.equal(publicationTime(data, Date.parse(data.generatedAt) + 36 * 3600e3).state, 'late');
  assert.match(publicationTime(data, when('14:00'), true).text, /En cache/);
});

test('résultat extérieur, sets et partage dans le sens de Liévin, données originales intactes', () => {
  const saved = structuredClone(result);
  const p = scoreFor(data, result);
  assert.deepEqual([p.ours, p.theirs, p.pts], [2, 3, 1]);
  assert.deepEqual(p.sets[0], [9, 25]);
  const html = screen(result, { detail: true });
  assert.match(html, /Défaite au tie-break/);
  assert.match(html, /\+1 point au classement/);
  assert.match(html, /Liévin 2<\/th><td>9<\/td>/);
  assert.match(html, /Feuille FFVB/);
  assert.doesNotMatch(html, /Départ conseillé|Itinéraire|agenda/);
  const og = socialPreview(data, result, when('20:00'));
  assert.equal(og.title, 'Liévin 2 2–3 Oignies 1');
  assert.match(og.description, /9–25/);
  assert.deepEqual(saved, result);
});

test('agenda avec horaire UTC ou sur la journée entière, sans salle supposée', () => {
  const query = m => new URL(googleAgendaUrl(data, m)).searchParams;
  assert.equal(query(away).get('dates'), '20270124T140000Z/20270124T160000Z');
  assert.equal(query({ ...away, time: null }).get('dates'), '20270124/20270125');
  assert.match(query(away).get('details'), /\/match\/2026-2027\/1MA046\//);
  assert.equal(query({ ...away, venueGuessed: true }).get('location'), '');
  assert.equal(matchEvent({ ...away, postponed: true }, data).geo, null);
});

test('les filtres et la rencontre suivent le retour dans le calendrier du club ou de la poule', () => {
  const model = { byCode: new Map([[home.code, home], [away.code, away]]), isOurs: m => [m.home, m.away].includes(team),
    ours: [home, away], teams: [team, opp], journees: [9, 10] };
  const filter = props => calendarFilters(calendarHash(props, away.code), model);
  const club = { calMode: 'team', calWhere: 'away', calWhen: 'next' };
  assert.deepEqual(filter(club), { ...club, focus: away.code, pouleJ: null, pouleTeam: '' });
  assert.equal(filter({ calMode: 'poule', pouleJ: 10 }).pouleJ, 10);
  assert.equal(filter({ calMode: 'poule', pouleTeam: opp }).pouleTeam, opp);
  const invalid = calendarFilters('#calendrier?vue=oops&lieu=ici&match=inconnu&periode=jamais&j=49&equipe=intrus', model);
  assert.deepEqual(invalid, { calMode: 'team', focus: null, calWhen: 'next', calWhere: 'all', pouleJ: null, pouleTeam: '' });
  model.byCode.set(away.code, result);
  assert.equal(filter(club).calWhen, 'played');
  assert.equal(calendarFilters('#calendrier', { ...model, ours: [result] }).calWhen, 'played');
});

test('tout nom de salle ou d’équipe reste du texte, y compris dans les titres et les liens', () => {
  const odd = { ...data, config: { ...data.config, displayNames: { [opp]: 'Équipe <B> & "C"' } } };
  const html = matchHero(odd, { ...away, venue: null, venueName: '<RUE> & SQUARE' }, { now: when('10:00') });
  assert.match(html, /Équipe &lt;B&gt; &amp; &quot;C&quot;/);
  assert.doesNotMatch(html, /Équipe <B>|<rue>/i);
});
