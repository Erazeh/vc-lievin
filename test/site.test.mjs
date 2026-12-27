import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { buildIcs, featuredMatch, matchPath, matchPhase, matchEvent } from '../assets/lib.js';

const exec = promisify(execFile);
const repo = new URL('../', import.meta.url);

test('l’accueil suit la journée en heure de Paris et ne suppose pas de score en direct', () => {
  const match = { code: '1MA045', date: '2027-01-09', time: '21:00' };
  const later = { code: '1MA052', date: '2027-01-16', time: '20:00' };
  const at = iso => Date.parse(iso);
  assert.equal(matchPhase(match, at('2027-01-09T18:00:00Z')), 'today');
  assert.equal(matchPhase(match, at('2027-01-09T20:00:00Z')), 'pending');
  assert.equal(matchPhase({ ...match, time: null }, at('2027-01-09T22:59:00Z')), 'today');
  assert.equal(matchPhase({ ...match, time: null }, at('2027-01-09T23:00:00Z')), 'pending');
  assert.equal(featuredMatch([{ ...match, played: true }, later], at('2027-01-10T10:00:00Z')).code, match.code);
  assert.equal(featuredMatch([match, later], at('2027-01-12T10:00:00Z')).code, later.code);
  assert.equal(matchPhase({ ...match, postponed: true }, at('2027-01-09T18:00:00Z')), 'postponed');
  const lateReport = { ...match, postponed: true, date: '2027-01-23' };
  assert.equal(featuredMatch([later, lateReport], at('2027-01-12T10:00:00Z')).code, later.code);
});

test('la fiche et son aperçu survivent à la publication du score et au changement de saison', async t => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'vc-lievin-test-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  for (const dir of ['assets', 'calendar', 'data', 'scripts', 'index.html', 'manifest.webmanifest', 'package.json', 'sw.js']) {
    await cp(new URL(dir, repo), path.join(tmp, dir), { recursive: true });
  }
  await symlink(fileURLToPath(new URL('node_modules/', repo)), path.join(tmp, 'node_modules'), 'junction');
  const source = path.join(tmp, 'data', 'data.json');
  const data = JSON.parse(await readFile(source, 'utf8'));
  const season = data.source.season;
  const m = data.matches.find(m => m.home === data.config.team);
  Object.assign(m, { played: false, postponed: true, sets: null, setScores: [], sheetUrl: null });
  // Limite la génération à un match témoin, y compris si la saison est terminée.
  data.matches = [m];
  await writeFile(source, JSON.stringify(data));
  const ics = buildIcs({ name: 'Test', events: [matchEvent(m, data)] });
  assert.match(ics, /STATUS:CANCELLED/);
  const route = matchPath(season, m.code);
  const url = new URL(route, data.config.siteUrl).href;
  const build = () => exec(process.execPath, ['scripts/build.mjs'], { cwd: tmp });
  const dir = path.join(tmp, 'dist', route);
  const page = () => readFile(path.join(dir, 'index.html'), 'utf8');
  await build();
  const before = await page();
  assert.ok(before.includes('Match reporté') && before.includes('Nouvelle date à confirmer'));
  assert.ok(before.includes(`<link rel="canonical" href="${url}">`));
  assert.ok(before.includes('<base href="../../../">'));
  const image = await readFile(path.join(dir, 'og.png'));
  const qr = await readFile(path.join(dir, 'qr.png'));
  const currentQr = async () => JSON.parse(await readFile(path.join(tmp, 'dist', 'match', 'qr.json'), 'utf8'));
  const worker = async () => readFile(path.join(tmp, 'dist', 'sw.js'), 'utf8');
  const installed = await worker();
  assert.deepEqual(await currentQr(), { [route + 'qr.png']: qr.toString('base64') });
  assert.ok(qr.readUInt32BE(16) > 160);
  assert.equal(image.readUInt32BE(16), 1200);
  assert.equal(image.readUInt32BE(20), 630);

  Object.assign(m, { postponed: false, played: true, sets: [3, 1], setScores: [[25, 16], [25, 19], [21, 25], [25, 18]] });
  await writeFile(source, JSON.stringify(data));
  await build();
  const result = await page();
  assert.ok(result.includes('Résultat officiel') && result.includes('3–1'));
  assert.ok(result.includes(`<link rel="canonical" href="${url}">`));
  assert.notDeepEqual(await readFile(path.join(dir, 'og.png')), image);
  assert.deepEqual(await readFile(path.join(dir, 'qr.png')), qr);
  assert.equal(await worker(), installed);
  const archive = path.join(tmp, 'data', 'seasons');
  await mkdir(archive, { recursive: true });
  await writeFile(path.join(archive, season.replace('/', '-') + '.json'), JSON.stringify(data));
  const year = Number(season.slice(0, 4)) + 1;
  data.source.season = `${year}/${year + 1}`;
  await writeFile(source, JSON.stringify(data));
  await build();
  assert.equal(await page(), result);
  assert.notEqual(await worker(), installed);
  assert.deepEqual(Object.keys(await currentQr()), [matchPath(data.source.season, m.code) + 'qr.png']);
  assert.ok((await readFile(path.join(tmp, 'dist', matchPath(data.source.season, m.code), 'index.html'), 'utf8')).includes(`${year}-${year + 1}`));
});
