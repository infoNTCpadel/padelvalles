import { Router } from 'express';
import db from '../db.js';
import { cartellSVG, cartellPNG } from '../poster.js';
import { COMARQUES, MODALITATS, TIPUS_TORNEIG, estatTorneig, nomNivell } from '../brand.js';
import { inscripcioOberta, placesCategoria, inscripcionsDe, potDesapuntar } from '../lib/inscripcions.js';
import { competicionsDe, FORMATS } from '../lib/competicions.js';
import { quadreDe } from '../lib/quadre.js';
import { estatCalendari, totalParticipacions } from '../lib/advent.js';

const r = Router();

function getTorneig(id) {
  const t = db.prepare(`
    SELECT t.*, c.name AS club_nom, c.town AS club_poble, c.comarca, c.logo_path, c.claimed AS club_claimed, c.address AS club_adreca,
      o.id AS org_id, o.name AS org_nom
    FROM tournaments t JOIN clubs c ON c.id = t.club_id
    LEFT JOIN organizers o ON o.id = t.organizer_id
    WHERE t.id = ? AND c.verified = 1`).get(id);
  if (!t) return null;
  t.categories = db.prepare('SELECT * FROM tournament_categories WHERE tournament_id = ?').all(t.id);
  t.club = { name: t.club_nom, town: t.club_poble, logo_path: t.logo_path };
  return t;
}

// SEO: dates llegibles en català i JSON-LD segur per incrustar a la plantilla.
const MESOS_L = ['gener','febrer','març','abril','maig','juny','juliol','agost','setembre','octubre','novembre','desembre'];
function dataLlarga(iso) {
  const s = String(iso || '').slice(0, 10);
  const [a, m, d] = s.split('-').map(Number);
  if (!a || !m || !d) return s;
  return `${d} de ${MESOS_L[m - 1]} de ${a}`;
}
function jsonLd(obj) { return JSON.stringify(obj).replace(/</g, '\\u003c'); }
const BASE = () => process.env.APP_URL || 'https://padelvalles.com';
// Privacitat: als llistats públics, nom + inicial del cognom («Marta G.»).
function nomCurt(nom) {
  const parts = String(nom || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return parts[0] || '';
  const nomPropi = parts[0].charAt(0).toUpperCase() + parts[0].slice(1).toLowerCase();
  return `${nomPropi} ${parts[1].charAt(0).toUpperCase()}.`;
}

// Inici
r.get('/', (req, res) => {
  const avui = new Date().toISOString().slice(0, 10);
  const propers = db.prepare(`
    SELECT t.*, c.name AS club_nom, c.town AS club_poble, c.claimed AS club_claimed
    FROM tournaments t JOIN clubs c ON c.id = t.club_id
    WHERE t.status = 'published' AND t.ends_at >= ? AND c.verified = 1
    ORDER BY t.starts_at ASC LIMIT 6`).all(avui);
  const clubs = db.prepare(`SELECT * FROM clubs WHERE verified = 1 ORDER BY name LIMIT 8`).all();
  const totalClubs = db.prepare(`SELECT COUNT(*) AS n FROM clubs WHERE verified = 1`).get().n;
  const totalTornejos = db.prepare(`SELECT COUNT(*) AS n FROM tournaments t JOIN clubs c ON c.id = t.club_id WHERE t.status = 'published' AND t.ends_at >= ? AND c.verified = 1`).get(avui).n;
  // Banda de l'Advent: si hi ha sessió i el calendari és obert, personalitza
  // (casella d'avui ja oberta o no + participacions acumulades).
  let adventUsuari = null;
  const estAdvent = estatCalendari();
  if (req.session.user && estAdvent.fase === 'durant') {
    const uid = req.session.user.id;
    const obert = db.prepare('SELECT 1 FROM advent_opens WHERE user_id = ? AND day = ?').get(uid, estAdvent.dia);
    adventUsuari = { obert: !!obert, participacions: totalParticipacions(uid) };
  }
  res.render('index', { titol: 'Tornejos de pàdel al Vallès, tots en un lloc', propers, clubs, totalClubs, totalTornejos, COMARQUES, estatTorneig, adventUsuari,
    metaDescription: "Tots els tornejos de pàdel del Vallès Occidental i Oriental en un sol lloc: dates, club, categories i inscripció. Torneos de pádel en el Vallès, actualizados cada día.",
    canonical: BASE() + '/',
    jsonLd: jsonLd({ '@context': 'https://schema.org', '@graph': [
      { '@type': 'Organization', '@id': BASE() + '/#organitzacio', name: 'PadelVallès', url: BASE() + '/',
        logo: BASE() + '/logo.png', email: 'hola@padelvalles.com',
        sameAs: ['https://www.instagram.com/padelvalles/', 'https://www.threads.net/@padelvalles'] },
      { '@type': 'WebSite', '@id': BASE() + '/#web', name: 'PadelVallès', url: BASE() + '/',
        inLanguage: 'ca', publisher: { '@id': BASE() + '/#organitzacio' } },
    ] }) });
});

// Llistat de tornejos amb filtres (inclou els finalitzats dels últims 60 dies com a historial)
r.get('/tornejos', (req, res) => {
  const { comarca = '', club = '', modalitat = '', q = '', mes = '' } = req.query;
  const avui = new Date().toISOString().slice(0, 10);
  let sql = `
    SELECT DISTINCT t.*, c.name AS club_nom, c.town AS club_poble, c.comarca, c.claimed AS club_claimed
    FROM tournaments t
    JOIN clubs c ON c.id = t.club_id
    LEFT JOIN tournament_categories tc ON tc.tournament_id = t.id
    WHERE t.status = 'published' AND t.ends_at >= date('now', '-60 days') AND c.verified = 1`;
  const p = [];
  if (comarca) { sql += ' AND c.comarca = ?'; p.push(comarca); }
  if (club) { sql += ' AND t.club_id = ?'; p.push(Number(club)); }
  if (modalitat) { sql += ' AND tc.modality = ?'; p.push(modalitat); }
  if (q) { sql += ' AND (t.name LIKE ? OR c.name LIKE ? OR c.town LIKE ?)'; p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (mes) { sql += ` AND strftime('%Y-%m', t.starts_at) = ?`; p.push(mes); }
  sql += ' ORDER BY t.starts_at ASC';
  const tots = db.prepare(sql).all(...p);
  // Primer els vigents, després l'historial recent
  const tornejos = [
    ...tots.filter(t => t.ends_at >= avui),
    ...tots.filter(t => t.ends_at < avui).reverse(),
  ];
  const clubs = db.prepare('SELECT id, name FROM clubs WHERE verified = 1 ORDER BY name').all();
  res.render('tornejos', { poblesLinks: poblesAmbClubs(), titol: 'Tornejos de pàdel al Vallès Occidental i Oriental', tornejos, clubs, filtres: { comarca, club, modalitat, q, mes }, COMARQUES, MODALITATS, estatTorneig,
    metaDescription: "Consulta què es juga al Vallès, on i quan: tots els tornejos de pàdel dels clubs del Vallès Occidental i Oriental. Torneos de pádel en Terrassa, Sabadell, Sant Cugat y todo el Vallès.",
    canonical: BASE() + '/tornejos' });
});

// Fitxa del torneig
r.get('/torneig/:id', (req, res) => {
  const t = getTorneig(req.params.id);
  if (!t || t.status !== 'published') return res.status(404).render('404', { titol: 'Torneig no trobat' });
  let interessat = false;
  const base = process.env.APP_URL || 'https://padelvalles.com';
  const canonical = `${base}/torneig/${t.id}`;
  const metaDescription = `${t.name}: torneig de pàdel al ${t.club_nom} (${t.club_poble}), del ${dataLlarga(t.starts_at)} al ${dataLlarga(t.ends_at)}${t.price_text ? ' · ' + t.price_text : ''}. Torneo de pádel en ${t.club_poble}: fechas${t.price_text ? ', precio' : ''} e inscripción.`;
  const preuNum = Number(String(t.price_text || '').replace(',', '.').match(/[0-9]+(\.[0-9]+)?/)?.[0]);
  const ldTorneig = jsonLd({
    '@context': 'https://schema.org', '@type': 'SportsEvent', name: t.name,
    alternateName: `Torneo de pádel en ${t.club_poble}`,
    startDate: String(t.starts_at).slice(0, 10), endDate: String(t.ends_at).slice(0, 10),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: canonical, image: `${base}/torneig/${t.id}/cartell.png`,
    location: { '@type': 'Place', name: t.club_nom, address: { '@type': 'PostalAddress',
      ...(t.club_adreca ? { streetAddress: t.club_adreca } : {}),
      addressLocality: t.club_poble, addressRegion: 'Barcelona', addressCountry: 'ES' } },
    organizer: { '@type': 'Organization', name: t.org_nom || t.club_nom },
    ...(Number.isFinite(preuNum) && preuNum > 0 ? { offers: { '@type': 'Offer', price: preuNum, priceCurrency: 'EUR', url: canonical } } : {}),
  });
  const ogImage = `${base}/torneig/${t.id}/cartell.png`;
  const shareText = `Mira aquest torneig de pàdel: ${t.name} (${t.starts_at} – ${t.ends_at}) al ${t.club_nom} de ${t.club_poble}`;

  // Dades d'inscripció (fase 2)
  const modePV = (t.registration_mode || 'externa') === 'padelvalles';
  const oberta = modePV && inscripcioOberta(t);
  let lesMeves = [], elMeuAnunci = null;
  const places = {};
  const cercadors = [];
  if (modePV) {
    for (const c of t.categories) places[c.id] = placesCategoria(c.id);
    const rows = db.prepare(`
      SELECT ps.*, u.name AS nom, tc.modality AS cat_modality, tc.level AS cat_level
      FROM partner_search ps JOIN users u ON u.id = ps.user_id
      LEFT JOIN tournament_categories tc ON tc.id = ps.category_id
      WHERE ps.tournament_id = ? AND ps.status = 'open' ORDER BY ps.created_at`).all(t.id);
    for (const ps of rows) {
      ps.etiqueta = (MODALITATS[ps.cat_modality || ps.modality] || (ps.cat_modality || ps.modality)) +
        ((ps.cat_level || ps.level) ? ' · ' + (ps.cat_level || ps.level) : '');
      if (req.session.user && ps.user_id === req.session.user.id) elMeuAnunci = ps;
      else cercadors.push(ps);
    }
  }
  if (req.session.user) {
    interessat = !!db.prepare('SELECT 1 FROM interests WHERE user_id = ? AND tournament_id = ?')
      .get(req.session.user.id, t.id);
    lesMeves = inscripcionsDe(t.id, req.session.user.id);
    for (const m of lesMeves) {
      m.jug1 = db.prepare('SELECT id, name FROM users WHERE id = ?').get(m.player1_id);
      m.jug2 = db.prepare('SELECT id, name FROM users WHERE id = ?').get(m.player2_id);
      m.socJo1 = m.player1_id === req.session.user.id;
      m.pucDesapuntar = ['registered', 'waitlist'].includes(m.status) && potDesapuntar(t);
      if (m.status === 'waitlist') {
        m.posicio = db.prepare(`
          SELECT COUNT(*) n FROM registrations
          WHERE tournament_id = ? AND category_id = ? AND status = 'waitlist'
            AND (decided_at < ? OR (decided_at = ? AND id <= ?))`)
          .get(t.id, m.category_id, m.decided_at, m.decided_at, m.id).n;
      }
    }
  }
  const MISS = {
    'invitacio-enviada': 'Invitació enviada. La plaça es confirmarà quan la teva parella accepti la invitació.',
    'invitacio-acceptada': 'Invitació acceptada. La vostra parella ja està inscrita al torneig!',
    'en-espera': 'Categoria plena: esteu en llista d\u2019espera. T\u2019avisarem si s\u2019allibera alguna plaça.',
    'invitacio-rebutjada': 'Has rebutjat la invitació.',
    'invitacio-cancelada': 'Invitació cancel·lada.',
    'baixa-feta': 'Us heu donat de baixa de la inscripció.',
    'anunci-publicat': 'Anunci publicat. Quan algú et proposi fer parella, rebràs la invitació aquí i per email.',
    'anunci-tret': 'Anunci retirat.',
    'proposta-enviada': 'Proposta enviada. Si l\u2019accepta, quedareu inscrits com a parella.',
  };
  // Recompte d'inscrits per categoria: només si la inscripció es fa a PadelVallès.
  // Amb inscripció externa no hi ha inscrits controlables i la secció s'amaga.
  let inscritsPerCat;
  if (modePV) {
    inscritsPerCat = {};
    for (const c of t.categories) {
      const parelles = db.prepare(`
        SELECT player1_name, player2_name FROM registrations
        WHERE category_id = ? AND status = 'registered' ORDER BY decided_at ASC, id ASC`).all(c.id);
      inscritsPerCat[c.id] = {
        n: parelles.length,
        max: c.max_pairs,
        parelles: t.mostra_inscrits ? parelles : [],
      };
    }
  }
  const estat = estatTorneig(t);
  const { perCat: competicionsPerCat } = competicionsDe(t.id);
  res.render('torneig', { titol: `${t.name} · ${t.club_poble}`, t, interessat, MODALITATS, TIPUS_TORNEIG, avis: req.query.avis, dataLlarga, jsonLd: ldTorneig,
    missatge: MISS[req.query.avis] || null, errorMsg: req.query.error || null,
    modePV, oberta, lesMeves, places, cercadors, elMeuAnunci, inscritsPerCat, estat,
    competicionsPerCat, FORMATS,
    metaDescription, canonical, ogImage, shareText, shareUrl: canonical });
});

// Cartell generat automàticament (SVG amb la marca). Accessible sempre perquè
// el club i l'admin el puguin previsualitzar abans de publicar.
// Quadre públic d'una competició
r.get('/torneig/:tid/quadre/:cid', (req, res) => {
  const t = getTorneig(req.params.tid);
  if (!t) return res.status(404).render('quadre-no-disponible', {
    titol: 'Quadre no disponible',
    motiu: 'Aquest torneig no existeix o el seu club encara no està verificat.',
  });
  if (t.status !== 'published') return res.status(404).render('quadre-no-disponible', {
    titol: 'Quadre no disponible',
    motiu: 'Aquest torneig encara no està publicat. El quadre es podrà veure quan el torneig sigui públic.',
  });
  const comp = db.prepare(`SELECT * FROM competitions WHERE id = ? AND tournament_id = ?`).get(req.params.cid, t.id);
  if (!comp) return res.status(404).render('quadre-no-disponible', {
    titol: 'Quadre no disponible', motiu: 'Aquesta competició no existeix en aquest torneig.',
  });
  const quadre = quadreDe(comp.id);
  if (!quadre || !quadre.teQuadre) return res.status(404).render('quadre-no-disponible', {
    titol: 'Quadre no disponible',
    motiu: 'Encara no s\'ha generat el quadre d\'aquesta competició. Torna-ho a provar més endavant.',
  });
  const cat = db.prepare('SELECT * FROM tournament_categories WHERE id = ?').get(comp.category_id);
  const etiquetaCat = cat ? (MODALITATS[cat.modality] || cat.modality) + (cat.level ? ' · ' + cat.level : '') : '';
  const baseUrl = process.env.APP_URL || 'https://padelvalles.com';
  const publicUrl = `${baseUrl}/torneig/${t.id}/quadre/${comp.id}`;
  res.render('quadre-public', { titol: 'Quadre: ' + comp.name, t, comp, quadre, etiquetaCat, FORMATS, publicUrl, nomCurt });
});

r.get('/torneig/:id/cartell.svg', (req, res) => {
  const t = getTorneig(req.params.id);
  if (!t) return res.sendStatus(404);
  res.type('image/svg+xml').send(cartellSVG(t, t.club));
});

// Cartell en PNG: és la imatge que veu WhatsApp en compartir l'enllaç.
r.get('/torneig/:id/cartell.png', (req, res) => {
  const t = getTorneig(req.params.id);
  if (!t) return res.sendStatus(404);
  const png = cartellPNG(t, t.club);
  if (!png) return res.redirect(302, '/logo.png');
  res.type('image/png').set('Cache-Control', 'public, max-age=86400').send(png);
});

// Directorio de clubs
r.get('/clubs', (req, res) => {
  const { comarca = '' } = req.query;
  const q = String(req.query.q || '').trim();
  const verificat = ['0', '1'].includes(req.query.verificat) ? req.query.verificat : '';
  let sql = 'SELECT * FROM clubs WHERE verified = 1';
  const p = [];
  if (comarca) { sql += ' AND comarca = ?'; p.push(comarca); }
  if (verificat !== '') { sql += ' AND claimed = ?'; p.push(Number(verificat)); }
  if (q) { sql += ' AND (name LIKE ? OR town LIKE ?)'; p.push(`%${q}%`, `%${q}%`); }
  sql += ' ORDER BY town, name';
  const clubs = db.prepare(sql).all(...p);
  const seguidors = new Map(db.prepare('SELECT club_id, COUNT(*) n FROM follows GROUP BY club_id')
    .all().map(r => [r.club_id, r.n]));
  for (const c of clubs) c.seguidors = seguidors.get(c.id) || 0;
  res.render('clubs', { poblesLinks: poblesAmbClubs(), titol: 'Clubs de pàdel del Vallès', clubs, comarca, q, verificat, COMARQUES,
    metaDescription: "Els clubs de pàdel del Vallès Occidental i Oriental, poble a poble: on jugar, quins tornejos organitzen i com contactar-hi. Clubes de pádel en Terrassa, Sabadell, Sant Cugat y todo el Vallès.",
    canonical: BASE() + '/clubs' });
});

// SEO bloc 4: pàgines per poble (/tornejos/:poble i /clubs/:poble).
function slugPoble(poble) {
  return String(poble || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}
function poblesAmbClubs() {
  return db.prepare('SELECT town, COUNT(*) AS n FROM clubs WHERE verified = 1 GROUP BY town ORDER BY n DESC, town')
    .all().map(r => ({ poble: r.town, n: r.n, slug: slugPoble(r.town) }));
}
function paginaPoble(mode) {
  return (req, res) => {
    const pobles = poblesAmbClubs();
    const trobat = pobles.find(x => x.slug === req.params.poble);
    if (!trobat) return res.status(404).render('404', { titol: 'Pàgina no trobada' });
    const poble = trobat.poble;
    const clubs = db.prepare('SELECT * FROM clubs WHERE verified = 1 AND town = ? ORDER BY claimed DESC, name').all(poble);
    const avui = new Date().toISOString().slice(0, 10);
    const tornejos = db.prepare(`
      SELECT t.*, c.name AS club_nom, c.claimed AS club_claimed
      FROM tournaments t JOIN clubs c ON c.id = t.club_id
      WHERE t.status = 'published' AND c.verified = 1 AND c.town = ? AND t.ends_at >= ?
      ORDER BY t.starts_at ASC`).all(poble, avui);
    const comarca = COMARQUES[clubs[0]?.comarca] || 'Vallès';
    const pistes = clubs.reduce((a, c) => a + (c.courts || 0), 0);
    const intro = mode === 'tornejos'
      ? `Tots els tornejos de pàdel a ${poble} (${comarca}) en un sol lloc: dates, club, preu i inscripció. ${tornejos.length ? `Ara mateix hi ha ${tornejos.length} ${tornejos.length > 1 ? 'tornejos publicats' : 'torneig publicat'}.` : 'Segueix els clubs del poble i rep un avís quan en publiquin un.'}`
      : `Els ${clubs.length} clubs de pàdel de ${poble} (${comarca})${pistes ? `, amb ${pistes} pistes en total` : ''}: on jugar, quins tornejos organitzen i com contactar-hi.`;
    const titol = mode === 'tornejos' ? `Tornejos de pàdel a ${poble}` : `Clubs de pàdel a ${poble}`;
    const metaDescription = mode === 'tornejos'
      ? `Tornejos de pàdel a ${poble}: dates, clubs, preus i inscripció. Torneos de pádel en ${poble} actualizados en PadelVallès.`
      : `Clubs de pàdel a ${poble}: pistes, adreces i tornejos de cada club. Clubes de pádel en ${poble} en el directorio de PadelVallès.`;
    const canonical = `${BASE()}/${mode}/${trobat.slug}`;
    const ldPoble = jsonLd({
      '@context': 'https://schema.org', '@type': 'ItemList', name: titol, url: canonical,
      itemListElement: (mode === 'tornejos' && tornejos.length ? tornejos : clubs).map((x, i) => ({
        '@type': 'ListItem', position: i + 1, name: x.name,
        url: `${BASE()}/${mode === 'tornejos' && tornejos.length ? 'torneig' : 'club'}/${x.id}`,
      })),
    });
    res.render('poble', { titol, mode, poble, slug: trobat.slug, clubs, tornejos, intro,
      altres: pobles.filter(x => x.slug !== trobat.slug), COMARQUES, estatTorneig,
      metaDescription, canonical, jsonLd: ldPoble });
  };
}
r.get('/tornejos/:poble', paginaPoble('tornejos'));
r.get('/clubs/:poble', paginaPoble('clubs'));

// Directori de la comunitat: nom + rol (+ nivell), sense cap altra dada personal.
// L'equip de PadelVallès (rol admin) no hi apareix. Els clubs no hi surten:
// qui busca un club, el troba al directori de clubs.
const ROLS_COMUNITAT = { player: 'Jugador', monitor: 'Monitor' };
r.get('/comunitat', (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  const rol = ['player', 'monitor'].includes(req.query.rol) ? req.query.rol : '';
  let sql = `SELECT name, role, level FROM users WHERE email_verified = 1 AND role IN ('player','monitor')`;
  const p = [];
  if (rol) { sql += ' AND role = ?'; p.push(rol); }
  if (q) { sql += ' AND name LIKE ?'; p.push(`%${q}%`); }
  sql += ' ORDER BY name';
  const jugadors = db.prepare(sql).all(...p).map(u => ({
    nom: nomCurt(u.name),
    rol: ROLS_COMUNITAT[u.role] || 'Jugador',
    rolClau: u.role,
    nivell: u.level ? nomNivell(u.level) : ''
  }));
  const recomptes = { tots: 0, player: 0, monitor: 0 };
  for (const r of db.prepare(`SELECT role, COUNT(*) n FROM users WHERE email_verified = 1 AND role IN ('player','monitor') GROUP BY role`).all()) {
    recomptes[r.role] = r.n; recomptes.tots += r.n;
  }
  const pestanyes = [
    { clau: '', nom: 'Tots', n: recomptes.tots },
    { clau: 'player', nom: 'Jugadors', n: recomptes.player },
    { clau: 'monitor', nom: 'Monitors', n: recomptes.monitor },
  ].map(t => {
    const params = new URLSearchParams();
    if (t.clau) params.set('rol', t.clau);
    if (q) params.set('q', q);
    const s = params.toString();
    return { ...t, href: '/comunitat' + (s ? '?' + s : '') };
  });
  res.render('comunitat', { titol: 'La comunitat del pàdel al Vallès', jugadors, q, rol, pestanyes,
    metaDescription: "Jugadors, monitors i clubs del Vallès en un sol lloc: perfil, tornejos jugats i els clubs que segueixes. La comunidad del pádel en el Vallès.",
    canonical: BASE() + '/comunitat' });
});

// URL antiga: redirecció permanent, conservant la cerca
r.get('/jugadors', (req, res) => {
  const qs = new URLSearchParams(req.query).toString();
  res.redirect(301, '/comunitat' + (qs ? '?' + qs : ''));
});

// Fitxa del club
// Fitxes fusionades el 2026-12-30: redirecció permanent a la fitxa bona.
const CLUBS_FUSIONATS = { 60: 12, 31: 106, 73: 109, 111: 19 };
r.get('/club/:id', (req, res, next) => {
  const desti = CLUBS_FUSIONATS[req.params.id];
  if (desti) return res.redirect(301, `/club/${desti}`);
  next();
});
r.get('/club/:id', (req, res) => {
  const club = db.prepare('SELECT * FROM clubs WHERE id = ? AND verified = 1').get(req.params.id);
  if (!club) return res.status(404).render('404', { titol: 'Club no trobat' });
  const avui = new Date().toISOString().slice(0, 10);
  const tornejos = db.prepare(`
    SELECT * FROM tournaments
    WHERE club_id = ? AND status = 'published' AND ends_at >= ?
    ORDER BY starts_at ASC`).all(club.id, avui);
  // SEO bloc 2: historial i clubs del mateix poble, perquè la fitxa no sigui un clon buit.
  const tornejosPassats = db.prepare(`
    SELECT * FROM tournaments
    WHERE club_id = ? AND status = 'published' AND ends_at < ?
    ORDER BY starts_at DESC LIMIT 12`).all(club.id, avui);
  const altresClubs = db.prepare(`
    SELECT id, name FROM clubs
    WHERE verified = 1 AND town = ? AND id != ?
    ORDER BY name`).all(club.town, club.id);
  let segueix = false;
  if (req.session.user) {
    segueix = !!db.prepare('SELECT 1 FROM follows WHERE user_id = ? AND club_id = ?').get(req.session.user.id, club.id);
  }
  const numSeguidors = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE club_id = ?').get(club.id).n;
  // Qui gestiona el club (qui el va sol·licitar/reclamar)
  const gestors = db.prepare(`SELECT u.name FROM club_users cu JOIN users u ON u.id = cu.user_id
    WHERE cu.club_id = ? ORDER BY u.name`).all(club.id).map(g => g.name);
  res.render('club', { titol: `${club.name} · pàdel a ${club.town}`, club, tornejos, tornejosPassats, altresClubs, dataLlarga, segueix, numSeguidors, gestors, COMARQUES,
    metaDescription: `${club.name}: club de pàdel a ${club.town} (${COMARQUES[club.comarca] || ''}). Consulta els seus tornejos a PadelVallès. Club de pádel en ${club.town}.`,
    canonical: `${BASE()}/club/${club.id}`,
    jsonLd: jsonLd({ '@context': 'https://schema.org', '@type': 'SportsClub', name: club.name,
      alternateName: `Club de pádel en ${club.town}`, url: `${BASE()}/club/${club.id}`,
      ...(club.website ? { sameAs: [club.website] } : {}),
      address: { '@type': 'PostalAddress', ...(club.address ? { streetAddress: club.address } : {}),
        addressLocality: club.town, addressRegion: 'Barcelona', addressCountry: 'ES' } }) });
});

// Fitxa pública de l'organitzador
r.get('/organitzador/:id', (req, res) => {
  const org = db.prepare(`SELECT * FROM organizers WHERE id = ? AND status = 'approved'`).get(req.params.id);
  if (!org) return res.status(404).render('404', { titol: 'Organitzador no trobat' });
  const avui = new Date().toISOString().slice(0, 10);
  const tornejos = db.prepare(`
    SELECT t.*, c.name AS club_nom, c.town AS club_poble
    FROM tournaments t JOIN clubs c ON c.id = t.club_id
    WHERE t.organizer_id = ? AND t.status = 'published' AND t.ends_at >= ? AND c.verified = 1
    ORDER BY t.starts_at ASC`).all(org.id, avui);
  res.render('organitzador', { titol: org.name, org, tornejos,
    metaDescription: `${org.name}: organitzador independent de tornejos de pàdel al Vallès. Consulta els seus tornejos a PadelVallès.`,
    canonical: `${process.env.APP_URL || 'https://padelvalles.com'}/organitzador/${org.id}` });
});

// SEO: sitemap.xml amb tornejos publicats i clubs verificats
r.get('/sitemap.xml', (req, res) => {
  const base = process.env.APP_URL || 'https://padelvalles.com';
  const urls = [
    { loc: base + '/', changefreq: 'daily', priority: '1.0' },
    { loc: base + '/tornejos', changefreq: 'daily', priority: '0.9' },
    { loc: base + '/clubs', changefreq: 'weekly', priority: '0.8' },
    { loc: base + '/comunitat', changefreq: 'weekly', priority: '0.6' },
    { loc: base + '/serveis', changefreq: 'monthly', priority: '0.6' },
  ];
  const tornejos = db.prepare(`SELECT t.id, COALESCE(t.published_at, t.created_at) AS lm FROM tournaments t JOIN clubs c ON c.id = t.club_id WHERE t.status = 'published' AND c.verified = 1 ORDER BY t.starts_at DESC`).all();
  for (const t of tornejos) urls.push({ loc: `${base}/torneig/${t.id}`, changefreq: 'weekly', priority: '0.9', lastmod: String(t.lm || '').slice(0, 10) });
  const clubs = db.prepare('SELECT id FROM clubs WHERE verified = 1 ORDER BY name').all();
  for (const c of clubs) urls.push({ loc: `${base}/club/${c.id}`, changefreq: 'weekly', priority: '0.7' });
  for (const p of poblesAmbClubs()) {
    urls.push({ loc: `${base}/tornejos/${p.slug}`, changefreq: 'weekly', priority: '0.8' });
    urls.push({ loc: `${base}/clubs/${p.slug}`, changefreq: 'weekly', priority: '0.8' });
  }
  const orgs = db.prepare(`SELECT id FROM organizers WHERE status = 'approved' ORDER BY name`).all();
  for (const o of orgs) urls.push({ loc: `${base}/organitzador/${o.id}`, changefreq: 'weekly', priority: '0.7' });
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map(u => `  <url><loc>${u.loc}</loc>` +
      (u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : '') +
      `<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n') +
    '\n</urlset>';
  res.type('application/xml').send(xml);
});

r.get('/robots.txt', (req, res) => {
  const base = process.env.APP_URL || 'https://padelvalles.com';
  res.type('text/plain').send(`User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
});

// Avisar l'admin d'un torneig sospitós (promoció encoberta, dades errònies...)
r.post('/torneig/:id/avis', (req, res) => {
  const t = getTorneig(req.params.id);
  if (!t) return res.sendStatus(404);
  const missatge = String(req.body.missatge || '').slice(0, 500).trim();
  if (!missatge) return res.redirect(`/torneig/${t.id}?avis=buit`);
  db.prepare('INSERT INTO reports (tournament_id, reporter_email, message) VALUES (?, ?, ?)')
    .run(t.id, req.session.user?.email || '', missatge);
  res.redirect(`/torneig/${t.id}?avis=enviat`);
});

// Serveis per a clubs: què pot contractar cada club (Dashboard / Inscripcions / Torneig)
// Si l'usuari ja gestiona un club, el CTA no li demana que torni a sol·licitar res:
// l'envia al seu panell.
r.get('/serveis', (req, res) => {
  let gestionaClubs = [];
  if (req.session.user) {
    try {
      gestionaClubs = req.session.user.role === 'admin'
        ? [{ id: 0, name: 'tots els clubs' }]
        : db.prepare(`SELECT c.id, c.name FROM club_users cu
            JOIN clubs c ON c.id = cu.club_id WHERE cu.user_id = ?`).all(req.session.user.id);
    } catch { /* usuari sense clubs */ }
  }
  res.render('serveis', { titol: 'Serveis per a clubs', gestionaClubs,
    metaDescription: 'Serveis de PadelVallès per a clubs: Dashboard gratuït, Inscripcions centralitzades i gestió completa del Torneig. Sol·licita l\u2019accés i et contactarem.',
    canonical: `${process.env.APP_URL || 'https://padelvalles.com'}/serveis` });
});

// Bústia de novetats: els clubs hi deixen notes (tornejos, canvis de dates,
// ajornaments...). Sense login, per no posar fricció; l'admin les modera.
r.get('/bustia', (req, res) => {
  const clubs = db.prepare('SELECT id, name, town FROM clubs WHERE verified = 1 ORDER BY name').all();
  res.render('bustia', { titol: 'Bústia de novetats', clubs,
    error: req.query.error ? 'Cal escriure la novetat.' : null, ok: req.query.ok });
});

r.post('/bustia', (req, res) => {
  const TIPUS = ['torneig', 'canvi-dates', 'ajornament', 'resultat', 'altra'];
  const clubId = Number(req.body.club_id) || null;
  const tipus = TIPUS.includes(req.body.tipus) ? req.body.tipus : 'altra';
  const clubNom = String(req.body.club_nom || '').trim().slice(0, 120);
  const titol = String(req.body.titol || '').trim().slice(0, 140);
  const missatge = String(req.body.missatge || '').trim().slice(0, 1000);
  const contacte = String(req.body.contacte || '').trim().slice(0, 120);
  if (!missatge) return res.redirect('/bustia?error=1');
  if (clubId && !db.prepare('SELECT id FROM clubs WHERE id = ?').get(clubId))
    return res.redirect('/bustia?error=1');
  db.prepare(`INSERT INTO club_notes (club_id, club_nom, contacte, tipus, titol, missatge)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(clubId, clubNom, contacte, tipus, titol, missatge);
  res.redirect('/bustia?ok=1');
});

// Pàgines legals (text breu de mostra; cal revisar amb assessor)
r.get('/avis-legal', (req, res) => res.render('legal', { titol: 'Avís legal', pagina: 'avis' }));
r.get('/privacitat', (req, res) => res.render('legal', { titol: 'Política de privacitat', pagina: 'privacitat' }));
r.get('/cookies', (req, res) => res.render('legal', { titol: 'Política de cookies', pagina: 'cookies' }));

export default r;
