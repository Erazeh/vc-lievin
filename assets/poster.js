// Exports créés sur l’appareil, à partir de la fiche consultée.
import { kickoff, teamName } from './lib.js';
import { adviceActive, journey, photoName, scheduleLabel, scoreFor, vAddr, venueFor, vName } from './match.js';
import { QR } from './qr.js';

const cream = '#fffaf1';
const red = '#db0025';
const body = size => `750 ${size}px Figtree, system-ui, sans-serif`;
const title = size => `400 ${size}px Anton, "Arial Narrow", Impact, sans-serif`;
const upper = str => str.toLocaleUpperCase('fr-FR');

export async function makePoster(data, m, story, now = Date.now()) {
  const { config, source } = data;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = story ? 1920 : 1350;
  const ctx = canvas.getContext('2d');
  const img = new Image();
  img.src = `assets/photos/${m ? photoName(data, m) : 'result'}-1440.jpg`;
  // Une police ou une photo absente ne doit pas empêcher le partage des horaires.
  await Promise.allSettled([img.decode(), document.fonts.load(title(64)), document.fonts.load(body(36))]);

  function text(value, x, y, font, max, size, color = cream, skew = false) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.translate(x, y);
    if (skew) ctx.transform(1, 0, -.13, 1, 0, 0);
    ctx.font = font(size);
    const width = ctx.measureText(value).width;
    if (width > max) ctx.font = font(Math.floor(size * max / width));
    ctx.fillText(value, 0, 0, max);
    ctx.restore();
  }

  const offset = story ? 245 : 0;
  const photoHeight = offset + 690;
  ctx.fillStyle = '#101013';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (img.naturalWidth) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, photoHeight);
    ctx.clip();
    const scale = Math.max(1080 / img.naturalWidth, photoHeight / img.naturalHeight);
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.drawImage(img, (1080 - w) * .64, (photoHeight - h) / 2, w, h);
    const shade = ctx.createLinearGradient(0, 0, 0, photoHeight);
    shade.addColorStop(0, '#0009');
    shade.addColorStop(.52, '#0003');
    shade.addColorStop(1, '#000c');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 1080, photoHeight);
    ctx.restore();
  }
  ctx.translate(0, offset);

  ctx.fillStyle = red;
  ctx.beginPath();
  ctx.roundRect(64, 64, 88, 88, 14);
  ctx.fill();
  text('VCL', 77, 131, title, 62, 48);
  text(upper(teamName(config.team, config)), 176, 138, title, 510, 68);
  text(`R1  /  ${source.season}`, 778, 123, body, 240, 32);

  const home = m?.home === config.team;
  const opp = m && teamName(home ? m.away : m.home, config);
  const label = m ? `${home ? 'À DOMICILE' : 'À L’EXTÉRIEUR'} · J${m.journee}` : 'L’APPLI DE L’ÉQUIPE';
  ctx.save();
  ctx.translate(76, 278);
  ctx.transform(1, 0, -.16, 1, 0, 0);
  ctx.font = title(44);
  ctx.fillStyle = red;
  ctx.fillRect(0, 0, ctx.measureText(label).width + 54, 80);
  text(label, 27, 60, title, 900, 44);
  ctx.restore();
  text(opp ? upper(opp) : 'LIÉVIN 2', 54, 557, title, 920, 202, cream, true);

  const date = m && new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'full' }).format(kickoff(m));
  text(m ? upper(date) : 'LES MATCHS, LES SALLES ET NOS RÉSULTATS', 64, 636, body, 952, 39);

  if (!m) {
    const unit = 11;
    ctx.fillStyle = '#fff';
    ctx.fillRect(64, 776, (QR.size + 8) * unit, (QR.size + 8) * unit);
    ctx.save();
    ctx.translate(64 + 4 * unit, 776 + 4 * unit);
    ctx.scale(unit, unit);
    ctx.fillStyle = '#101013';
    ctx.fill(new Path2D(QR.path));
    ctx.restore();
    text('SCANNER', 520, 898, title, 496, 108);
    text('POUR INSTALLER', 520, 998, title, 496, 82);
    text('iPhone et Android', 522, 1088, body, 496, 40);
    text('Sans compte', 522, 1146, body, 496, 40);
    text(QR.url.replace(/^https:\/\//, ''), 64, 1288, body, 952, 36, '#d7d4d0');
  } else if (m.played) {
    const p = scoreFor(data, m);
    text(upper(p.label), 64, 795, body, 952, 45, '#ff7080');
    text(`${p.ours}–${p.theirs}`, 54, 1054, title, 470, 266);
    text(upper(teamName(config.team, config)), 554, 924, title, 454, 84);
    text(p.forfeit ? 'Sur forfait' : p.pts ? `+${p.pts} point${p.pts > 1 ? 's' : ''} au classement` : 'Aucun point au classement', 556, 1000, body, 460, 36);
    text(p.sets.map(set => set.join('–')).join('   ·   ') || 'Détail des sets indisponible', 64, 1196, body, 952, 58);
  } else {
    const trip = journey(data, m);
    const early = adviceActive(trip, now);
    const venue = venueFor(data, m);
    const time = m.time?.replace(':', 'h') || 'À confirmer';
    text(early ? upper(trip.label) : 'COUP D’ENVOI', 64, 797, body, 563, 37, '#ff7080');
    text(early ? scheduleLabel(trip.at, m.date) : time, 56, 1006, title, 540, 204);
    if (early) {
      text('COUP D’ENVOI', 655, 797, body, 358, 37);
      text(time, 650, 1006, title, 366, 170);
    }
    text(venue && !m.venueGuessed ? vName(venue) : 'Salle à confirmer', 64, 1142, body, 952, 54);
    if (venue && !m.venueGuessed) text(vAddr(venue), 64, 1214, body, 952, 38, '#d7d4d0');
  }
  ctx.fillStyle = red;
  ctx.fillRect(0, canvas.height - offset - 20, 1080, 20);
  return canvas;
}
