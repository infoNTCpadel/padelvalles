import { Router } from 'express';
import crypto from 'node:crypto';
import multer from 'multer';
import db, { esborraUsuari } from '../db.js';
import { requireRole } from '../middleware.js';
import { sorteigDiari, publicaSorteig, abonaReferit, afegeixParticipacio } from '../lib/advent.js';
import {
  congelaLlistaFinal, llistaFinalPublicada, versionsLlistaFinal, resultatsFinals,
  registraResultatOnce, actualitzaReclamacio, destinatarisCorreuFinal,
  correusFinalsEnviats, registraCorreuFinalEnviat,
} from '../lib/advent-final.js';
import { COMARQUES } from '../brand.js';
import { dirPujades } from './club.js';
import {
  sendClaimResolta, sendOrganitzadorResolt, sendVerificationEmail, sincronitzaContacteBrevo,
  asseguraAtributButlleti, llistaSegmentsBrevo, contingutCorreuTramAdvent,
  contingutRecordatoriSorteigFinalAdvent, sendCorreuTramAdvent,
  sendRecordatoriSorteigFinalAdvent,
} from '../mail.js';

const r = Router();
r.use(requireRole('admin'));

const pujada = multer({
  dest: dirPujades(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const ok = ['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype);
    cb(ok ? null : new Error('Format no vàlid'), ok);
  }
});

function log(actorId, action, type, id, note = '') {
  db.prepare(`INSERT INTO moderation_log (actor_id, action, target_type, target_id, note)
              VALUES (?, ?, ?, ?, ?)`).run(actorId, action, type, id, note);
}

// Usuari d'Instagram: mateixa normalització que al registre i al perfil
// (sense @ inicial, en minúscules); serveix per creuar-lo amb el compte web.
function netejaInstagram(v) {
  return String(v || '').trim().replace(/^@/, '').toLowerCase().slice(0, 40);
}

// Quadre de comandament: cues de moderació
r.get('/', (req, res) => {
  const clubsPendents = db.prepare(`
    SELECT c.*, u.name AS qui, u.email AS qui_email
    FROM clubs c LEFT JOIN club_users cu ON cu.club_id = c.id
    LEFT JOIN users u ON u.id = cu.user_id
    WHERE c.verified = 0 ORDER BY c.created_at`).all();
  const tornejosPendents = db.prepare(`
    SELECT t.*, c.name AS club_nom, c.town AS club_poble, u.name AS qui, o.name AS org_nom
    FROM tournaments t JOIN clubs c ON c.id = t.club_id
    LEFT JOIN users u ON u.id = t.created_by
    LEFT JOIN organizers o ON o.id = t.organizer_id
    WHERE t.status = 'pending' ORDER BY t.created_at`).all();
  const avisos = db.prepare(`
    SELECT r.*, t.name AS torneig_nom FROM reports r
    JOIN tournaments t ON t.id = r.tournament_id
    WHERE r.status = 'open' ORDER BY r.created_at DESC`).all();
  const stats = {
    clubs: db.prepare(`SELECT COUNT(*) n FROM clubs WHERE verified = 1`).get().n,
    tornejos: db.prepare(`SELECT COUNT(*) n FROM tournaments WHERE status = 'published'`).get().n,
    usuaris: db.prepare(`SELECT COUNT(*) n FROM users`).get().n
  };
  const organitzadorsPendents = db.prepare(`
    SELECT o.*, u.name AS qui, u.email AS qui_email
    FROM organizers o JOIN users u ON u.id = o.user_id
    WHERE o.status = 'pending' ORDER BY o.created_at`).all();
  let sollicitudsServei = [];
  try {
    sollicitudsServei = db.prepare(`
      SELECT s.*, c.name AS club_nom, u.name AS qui, u.email AS qui_email, t.name AS torneig_nom
      FROM servei_sollicituds s
      JOIN clubs c ON c.id = s.club_id
      JOIN users u ON u.id = s.user_id
      LEFT JOIN tournaments t ON t.id = s.tournament_id
      WHERE s.status = 'pending' ORDER BY s.created_at DESC`).all();
  } catch { /* taula encara no creada */ }
  const notesPendents = db.prepare(`
    SELECT n.*, c.name AS club_nom_llista
    FROM club_notes n LEFT JOIN clubs c ON c.id = n.club_id
    WHERE n.status = 'pendent' ORDER BY n.created_at`).all();
  res.render('admin/index', { titol: 'Administració', clubsPendents, tornejosPendents, avisos, stats, organitzadorsPendents, sollicitudsServei, notesPendents });
});

// Bústia de novetats: aprovar / rebutjar nota
r.post('/notes/:id/aprova', (req, res) => {
  db.prepare(`UPDATE club_notes SET status = 'aprovada', resolta_at = datetime('now')
              WHERE id = ? AND status = 'pendent'`).run(req.params.id);
  log(req.session.user.id, 'nota_aprovada', 'club_notes', req.params.id);
  res.redirect('/admin');
});

r.post('/notes/:id/rebutja', (req, res) => {
  db.prepare(`UPDATE club_notes SET status = 'rebutjada', resolta_at = datetime('now')
              WHERE id = ? AND status = 'pendent'`).run(req.params.id);
  log(req.session.user.id, 'nota_rebutjada', 'club_notes', req.params.id);
  res.redirect('/admin');
});

// Marcar una sol·licitud de servei com a gestionada
r.post('/serveis/:id/gestionada', (req, res) => {
  db.prepare(`UPDATE servei_sollicituds SET status = 'gestionada', gestionada_at = datetime('now')
              WHERE id = ? AND status = 'pending'`).run(req.params.id);
  log(req.session.user.id, 'servei_gestionat', 'servei_sollicitud', req.params.id);
  res.redirect('/admin');
});

// Aprovar / rebutjar club
r.post('/clubs/:id/aprova', (req, res) => {
  db.prepare('UPDATE clubs SET verified = 1 WHERE id = ?').run(req.params.id);
  log(req.session.user.id, 'club_aprovat', 'club', req.params.id);
  res.redirect('/admin');
});

r.post('/clubs/:id/rebutja', (req, res) => {
  const motiu = String(req.body.motiu || 'Sense motiu indicat').slice(0, 300);
  db.prepare('DELETE FROM club_users WHERE club_id = ?').run(req.params.id);
  db.prepare('DELETE FROM clubs WHERE id = ?').run(req.params.id);
  log(req.session.user.id, 'club_rebutjat', 'club', req.params.id, motiu);
  res.redirect('/admin');
});

// Amagar un club verificat (p. ex. ha tancat): desapareix del web públic.
// Reversible: amb "Aprova" torna a ser visible amb tot el seu contingut.
r.post('/clubs/:id/amaga', (req, res) => {
  db.prepare('UPDATE clubs SET verified = 0 WHERE id = ?').run(req.params.id);
  log(req.session.user.id, 'club_amagat', 'club', req.params.id);
  res.redirect('/admin/clubs?' + new URLSearchParams({ estat: req.query.estat || 'tots', q: req.query.q || '' }).toString());
});

// Aprovar / rebutjar torneig
r.post('/tornejos/:id/aprova', (req, res) => {
  db.prepare(`UPDATE tournaments SET status = 'published', published_at = datetime('now'), reject_reason = '' WHERE id = ?`)
    .run(req.params.id);
  log(req.session.user.id, 'torneig_aprovat', 'tournament', req.params.id);
  res.redirect('/admin');
});

r.post('/tornejos/:id/rebutja', (req, res) => {
  const motiu = String(req.body.motiu || 'No compleix els criteris de publicació.').slice(0, 500);
  db.prepare(`UPDATE tournaments SET status = 'rejected', reject_reason = ? WHERE id = ?`).run(motiu, req.params.id);
  log(req.session.user.id, 'torneig_rebutjat', 'tournament', req.params.id, motiu);
  res.redirect('/admin');
});

// Despublicar un torneig publicat (p. ex. promoció encoberta)
r.post('/tornejos/:id/despublica', (req, res) => {
  const motiu = String(req.body.motiu || 'Despublicat per l’administrador.').slice(0, 500);
  db.prepare(`UPDATE tournaments SET status = 'rejected', reject_reason = ? WHERE id = ?`).run(motiu, req.params.id);
  log(req.session.user.id, 'torneig_despublicat', 'tournament', req.params.id, motiu);
  res.redirect('/admin/tornejos');
});

// Tornar a publicar un torneig rebutjat o despublicat
r.post('/tornejos/:id/publica', (req, res) => {
  db.prepare(`UPDATE tournaments SET status = 'published', published_at = datetime('now'), reject_reason = '' WHERE id = ?`)
    .run(req.params.id);
  log(req.session.user.id, 'torneig_republicat', 'tournament', req.params.id);
  res.redirect('/admin/tornejos');
});

// Aprovar / rebutjar un perfil d'organitzador
r.post('/organitzadors/:id/aprova', (req, res) => {
  const org = db.prepare(`SELECT * FROM organizers WHERE id = ? AND status = 'pending'`).get(req.params.id);
  if (!org) return res.redirect('/admin');
  db.prepare(`UPDATE organizers SET status = 'approved', decided_at = datetime('now') WHERE id = ?`).run(org.id);
  const usuari = db.prepare('SELECT name, email FROM users WHERE id = ?').get(org.user_id);
  log(req.session.user.id, 'organitzador_aprovat', 'organizer', org.id, usuari.email);
  sendOrganitzadorResolt(usuari.email, usuari.name, org.name, true);
  res.redirect('/admin');
});

r.post('/organitzadors/:id/rebutja', (req, res) => {
  const org = db.prepare(`SELECT * FROM organizers WHERE id = ? AND status = 'pending'`).get(req.params.id);
  if (!org) return res.redirect('/admin');
  const motiu = String(req.body.motiu || 'No compleix els criteris.').slice(0, 500);
  db.prepare(`UPDATE organizers SET status = 'rejected', reject_reason = ?, decided_at = datetime('now') WHERE id = ?`)
    .run(motiu, org.id);
  const usuari = db.prepare('SELECT name, email FROM users WHERE id = ?').get(org.user_id);
  log(req.session.user.id, 'organitzador_rebutjat', 'organizer', org.id, usuari.email);
  sendOrganitzadorResolt(usuari.email, usuari.name, org.name, false, motiu);
  res.redirect('/admin');
});

// Tancar un avís
r.post('/avisos/:id/tanca', (req, res) => {
  db.prepare(`UPDATE reports SET status = 'closed' WHERE id = ?`).run(req.params.id);
  res.redirect('/admin');
});

// Serveis per club: l'admin atorga crèdits (nº de torneos) o quota anual per servei
import { autoritzacionsDe, resumDrets } from '../lib/autoritzacions.js';

r.get('/clubs/:id/serveis', (req, res) => {
  const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(req.params.id);
  if (!club) return res.status(404).render('404', { titol: 'No trobat' });
  const autoritzacions = autoritzacionsDe(club.id);
  const tornejosPagament = db.prepare(`
    SELECT id, name, servei, starts_at, status FROM tournaments
    WHERE club_id = ? AND servei IN ('inscripcions','torneig')
    ORDER BY starts_at DESC LIMIT 50`).all(club.id);
  const sollicitud = db.prepare(`SELECT * FROM servei_sollicituds
    WHERE club_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1`).get(club.id);
  res.render('admin/club-serveis', {
    titol: `Serveis: ${club.name}`, club, autoritzacions, tornejosPagament,
    resum: resumDrets(club.id), sollicitud: sollicitud || null, error: null, ok: req.query.ok || null,
  });
});

r.post('/clubs/:id/serveis', (req, res) => {
  const club = db.prepare('SELECT * FROM clubs WHERE id = ?').get(req.params.id);
  if (!club) return res.status(404).render('404', { titol: 'No trobat' });
  const servei = req.body.servei === 'torneig' ? 'torneig' : 'inscripcions';
  const modalitat = req.body.modalitat === 'anual' ? 'anual' : 'credits';
  const quantitat = Math.max(1, Math.min(1000, parseInt(req.body.quantitat, 10) || 0));
  let validFins = String(req.body.valid_fins || '').slice(0, 10);
  if (modalitat === 'anual' && !/^\d{4}-\d{2}-\d{2}$/.test(validFins)) {
    const d = new Date(); d.setFullYear(d.getFullYear() + 1);
    validFins = d.toISOString().slice(0, 10);
  }
  if (modalitat === 'credits' && !quantitat) {
    return res.redirect(`/admin/clubs/${club.id}/serveis`);
  }
  const notes = String(req.body.notes || '').trim().slice(0, 300);
  db.prepare(`INSERT INTO club_serveis (club_id, servei, modalitat, quantitat, valid_fins, notes)
              VALUES (?, ?, ?, ?, ?, ?)`)
    .run(club.id, servei, modalitat, modalitat === 'credits' ? quantitat : 0,
         modalitat === 'anual' ? validFins : '', notes);
  log(req.session.user.id, 'servei_atorgat', 'club', club.id, `${servei} ${modalitat}`);
  res.redirect(`/admin/clubs/${club.id}/serveis?ok=1`);
});

r.post('/clubs/:id/serveis/:sid/toggle', (req, res) => {
  db.prepare(`UPDATE club_serveis SET actiu = 1 - actiu WHERE id = ? AND club_id = ?`)
    .run(req.params.sid, req.params.id);
  log(req.session.user.id, 'servei_toggle', 'club', req.params.id, `autorització ${req.params.sid}`);
  res.redirect(`/admin/clubs/${req.params.id}/serveis`);
});

// Llistats
r.get('/tornejos', (req, res) => {
  const tornejos = db.prepare(`
    SELECT t.*, c.name AS club_nom FROM tournaments t JOIN clubs c ON c.id = t.club_id
    ORDER BY t.starts_at DESC LIMIT 200`).all();
  res.render('admin/tornejos', { titol: 'Tornejos', tornejos });
});

r.get('/clubs', (req, res) => {
  const estat = ['pendents', 'verificats', 'tots'].includes(req.query.estat) ? req.query.estat : 'tots';
  const q = String(req.query.q || '').trim();
  const conds = [], params = [];
  if (estat === 'pendents') conds.push('c.verified = 0');
  if (estat === 'verificats') conds.push('c.verified = 1');
  if (q) { conds.push('(c.name LIKE ? OR c.town LIKE ? OR c.email LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const where = conds.length ? 'WHERE ' + conds.join(' AND ') : '';
  const clubs = db.prepare(`
    SELECT c.*,
      (SELECT COUNT(*) FROM tournaments t WHERE t.club_id = c.id) AS n_tornejos,
      (SELECT GROUP_CONCAT(u.id || '|' || u.name || ' <' || u.email || '>', ';;')
         FROM club_users cu JOIN users u ON u.id = cu.user_id WHERE cu.club_id = c.id) AS gestors
    FROM clubs c ${where} ORDER BY c.verified, c.name`).all(...params);
  const total = db.prepare('SELECT COUNT(*) n FROM clubs').get().n;
  const nPendents = db.prepare('SELECT COUNT(*) n FROM clubs WHERE verified = 0').get().n;
  const claims = db.prepare(`
    SELECT cc.*, u.name AS usuari_nom, u.email AS usuari_email, c.name AS club_nom, c.verified AS club_verificat
    FROM club_claims cc
    JOIN users u ON u.id = cc.user_id
    JOIN clubs c ON c.id = cc.club_id
    WHERE cc.status = 'pending'
    ORDER BY cc.created_at ASC`).all();
  const resumsServeis = {};
  for (const c of clubs) resumsServeis[c.id] = resumDrets(c.id);
  res.render('admin/clubs', { titol: 'Clubs', clubs, estat, q, total, nPendents, claims, resumsServeis,
    reclamat: req.query.reclamat || null, creat: req.query.creat || null,
    appUrl: (process.env.APP_URL || 'https://padelvalles.com').replace(/\/$/, '') });
});

// Seguidors per club: quins usuaris segueixen cada club (desplegable per club)
r.get('/clubs/seguidors', (req, res) => {
  const q = String(req.query.q || '').trim();
  const conds = ['c.verified = 1'], params = [];
  if (q) { conds.push('(c.name LIKE ? OR c.town LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const where = 'WHERE ' + conds.join(' AND ');
  const clubs = db.prepare(`
    SELECT c.id, c.name, c.town, COUNT(f.user_id) AS n
    FROM clubs c LEFT JOIN follows f ON f.club_id = c.id
    ${where} GROUP BY c.id ORDER BY n DESC, c.name`).all(...params);
  const seguidors = {};
  for (const s of db.prepare(`
    SELECT f.club_id, u.name, u.email FROM follows f
    JOIN users u ON u.id = f.user_id ORDER BY u.name`).all()) {
    (seguidors[s.club_id] ||= []).push(s);
  }
  const totalSeguidors = db.prepare('SELECT COUNT(*) n FROM follows').get().n;
  const nAmbSeguidors = clubs.filter(c => c.n > 0).length;
  res.render('admin/clubs-seguidors', { titol: 'Seguidors per club', clubs, seguidors, q, totalSeguidors, nAmbSeguidors });
});

// Formulari de nou club (l'admin el crea ja verificat)
r.get('/clubs/nou', (req, res) => {
  res.render('admin/club-nou', { titol: 'Nou club', COMARQUES, error: null, valors: {} });
});

r.post('/clubs/nou', pujada.single('logo'), (req, res) => {
  const v = {
    name: String(req.body.nom || '').trim(),
    town: String(req.body.municipi || '').trim(),
    comarca: COMARQUES[req.body.comarca] ? req.body.comarca : '',
    address: String(req.body.adreca || '').trim(),
    website: String(req.body.web || '').trim(),
    phone: String(req.body.telefon || '').trim(),
    email: String(req.body.email || '').trim(),
    courts: String(req.body.pistes || '').trim(),
    description: String(req.body.descripcio || '').trim(),
  };
  if (!v.name || !v.town || !v.comarca) {
    return res.render('admin/club-nou', { titol: 'Nou club', COMARQUES, error: 'Nom, municipi i comarca són obligatoris.', valors: v });
  }
  const logoPath = req.file ? 'uploads/' + req.file.filename : null;
  const info = db.prepare(`INSERT INTO clubs (name, town, comarca, address, website, phone, email, courts, description, logo_path, verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`).run(v.name, v.town, v.comarca, v.address, v.website, v.phone,
    v.email, v.courts === '' ? null : Number(v.courts), v.description, logoPath);
  log(req.session.user.id, 'club_creat', 'club', info.lastInsertRowid, v.name);
  res.redirect('/admin/clubs?creat=' + info.lastInsertRowid);
});

// Treure un gestor d'un club
r.post('/clubs/:id/gestor/:uid/treu', (req, res) => {
  db.prepare('DELETE FROM club_users WHERE club_id = ? AND user_id = ?').run(req.params.id, req.params.uid);
  log(req.session.user.id, 'club_gestor_tret', 'club', req.params.id, 'uid=' + req.params.uid);
  res.redirect('/admin/clubs?' + new URLSearchParams({ estat: req.query.estat || 'tots', q: req.query.q || '' }).toString());
});
// Generar enllaç de reclamació per a un club (per enviar al contacte del club)
r.post('/clubs/:id/enllac', (req, res) => {
  const token = crypto.randomBytes(20).toString('hex');
  db.prepare('UPDATE clubs SET claim_token = ? WHERE id = ?').run(token, req.params.id);
  log(req.session.user.id, 'club_enllac_reclamacio', 'club', req.params.id);
  res.redirect('/admin/clubs?reclamat=' + req.params.id);
});

// Aprovar una sol·licitud de gestió de club: l'usuari passa a ser gestor
r.post('/clubs/claims/:id/aprova', (req, res) => {
  const claim = db.prepare(`SELECT * FROM club_claims WHERE id = ? AND status = 'pending'`).get(req.params.id);
  if (!claim) return res.redirect('/admin/clubs');
  db.prepare('INSERT OR IGNORE INTO club_users (user_id, club_id) VALUES (?, ?)').run(claim.user_id, claim.club_id);
  db.prepare('UPDATE clubs SET claimed = 1 WHERE id = ?').run(claim.club_id);
  db.prepare(`UPDATE users SET role = 'club' WHERE id = ? AND role = 'player'`).run(claim.user_id);
  db.prepare(`UPDATE club_claims SET status = 'approved', decided_at = datetime('now') WHERE id = ?`).run(claim.id);
  const club = db.prepare('SELECT name FROM clubs WHERE id = ?').get(claim.club_id);
  const usuari = db.prepare('SELECT name, email FROM users WHERE id = ?').get(claim.user_id);
  log(req.session.user.id, 'club_claim_aprovat', 'club', claim.club_id, usuari.email);
  sendClaimResolta(usuari.email, usuari.name, club.name, true);
  res.redirect('/admin/clubs');
});

// Rebutjar una sol·licitud de gestió de club
r.post('/clubs/claims/:id/rebutja', (req, res) => {
  const claim = db.prepare(`SELECT * FROM club_claims WHERE id = ? AND status = 'pending'`).get(req.params.id);
  if (!claim) return res.redirect('/admin/clubs');
  db.prepare(`UPDATE club_claims SET status = 'rejected', decided_at = datetime('now') WHERE id = ?`).run(claim.id);
  const club = db.prepare('SELECT name FROM clubs WHERE id = ?').get(claim.club_id);
  const usuari = db.prepare('SELECT name, email FROM users WHERE id = ?').get(claim.user_id);
  log(req.session.user.id, 'club_claim_rebutjat', 'club', claim.club_id, usuari.email);
  sendClaimResolta(usuari.email, usuari.name, club.name, false);
  res.redirect('/admin/clubs');
});

r.get('/usuaris', (req, res) => {
  const filtre = req.query.f === 'no-verificats' ? 'WHERE email_verified = 0' : '';
  const usuaris = db.prepare(`SELECT id, name, email, role, email_verified, created_at, instagram FROM users ${filtre} ORDER BY created_at DESC LIMIT 200`).all();
  const totalNoVerificats = db.prepare('SELECT COUNT(*) n FROM users WHERE email_verified = 0').get().n;
  // Comptes a punt de ser esborrats per la purga (sense verificar, 25 dies o més,
  // sense protecció de l'Advent): per verificar-los manualment abans que caiguin.
  const properaPurga = db.prepare(`
    SELECT u.id, u.name, u.email, u.created_at, date(u.created_at, '+30 days') AS data_purga, u.avis_purga_at
    FROM users u
    WHERE u.email_verified = 0 AND u.created_at < datetime('now', '-25 days')
      AND NOT EXISTS (SELECT 1 FROM advent_opens o WHERE o.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM advent_entries e WHERE e.user_id = u.id)
      AND NOT EXISTS (SELECT 1 FROM advent_draws d WHERE d.winner_user_id = u.id)
    ORDER BY u.created_at ASC LIMIT 100`).all();
  res.render('admin/usuaris', { titol: 'Usuaris', usuaris, properaPurga, filtre: req.query.f === 'no-verificats' ? 'no-verificats' : 'tots', totalNoVerificats, esborrat: req.query.esborrat || null, reenvit: req.query.reenvit || null, verificat: req.query.verificat || null, brevo: req.query.brevo || null, instagram: req.query.instagram || null });
});

// Fitxa d'usuari (CRM): dades i totes les accions en una sola pantalla.
// La llista d'usuaris només mostra i enllaça aquí, sense botons per fila.
r.get('/usuaris/:id', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u) return res.redirect('/admin/usuaris');
  const participacions = db.prepare('SELECT COALESCE(SUM(points),0) n FROM advent_entries WHERE user_id = ?').get(u.id).n;
  const caselles = db.prepare('SELECT COUNT(*) n FROM advent_opens WHERE user_id = ?').get(u.id).n;
  res.render('admin/usuari', { titol: u.name, u, participacions, caselles,
    instagram: req.query.instagram || null, reenvit: req.query.reenvit || null,
    verificat: req.query.verificat || null, rol: req.query.rol || null });
});

// Esborrar un compte NO verificat (neteja d'emails erronis o spam; la FK fa cascada)
r.post('/usuaris/:id/elimina', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!u || u.email_verified || u.role === 'admin' || u.id === req.session.user.id) {
    return res.redirect('/admin/usuaris?f=no-verificats');
  }
  esborraUsuari(u.id);
  res.redirect('/admin/usuaris?f=no-verificats&esborrat=1');
});

// Corregir l'@ d'Instagram d'un usuari (p. ex. evita787 -> evita_787):
// sense l'@ correcte no se li poden abonar els +1 de l'Advent.
r.post('/usuaris/:id/instagram', (req, res) => {
  const u = db.prepare('SELECT id, instagram FROM users WHERE id = ?').get(req.params.id);
  if (u) {
    const net = String(req.body.instagram || '').trim().replace(/^@+/, '').toLowerCase();
    if (net === '' || /^[a-z0-9._]{1,30}$/.test(net)) {
      db.prepare('UPDATE users SET instagram = ? WHERE id = ?').run(net || null, u.id);
      log(req.session.user.id, 'instagram_corregit', 'user', u.id, `${u.instagram || '-'} -> ${net || '-'}`);
    }
  }
  res.redirect(`/admin/usuaris/${req.params.id}?instagram=1`);
});

// Canviar rol jugador <-> monitor (l'admin assigna el rol; el club autoritza després)
r.post('/usuaris/:id/rol', (req, res) => {
  const rol = req.body.rol === 'monitor' ? 'monitor' : 'player';
  const u = db.prepare('SELECT role FROM users WHERE id = ?').get(req.params.id);
  if (u && (u.role === 'player' || u.role === 'monitor')) {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(rol, req.params.id);
    log(req.session.user.id, 'canvi_rol', 'user', req.params.id, `${u.role} -> ${rol}`);
  }
  res.redirect(`/admin/usuaris/${req.params.id}?rol=1`);
});

// Reenviar l'email de verificació (p. ex. quan Brevo ha fallat per falta de
// crèdits: els correus perduts no es reenvien sols; cal tornar-los a enviar).
r.post('/usuaris/:id/reenvia-verificacio', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (u && !u.email_verified) {
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('DELETE FROM email_tokens WHERE user_id = ?').run(u.id);
    db.prepare('INSERT INTO email_tokens (user_id, token) VALUES (?, ?)').run(u.id, token);
    sendVerificationEmail(u.email, u.name, token);
    log(req.session.user.id, 'verificacio_reenviada', 'user', u.id, u.email);
  }
  res.redirect(`/admin/usuaris/${req.params.id}?reenvit=1`);
});

// Verificar manualment un compte: mateixos efectes que clicar l'enllaç
// (alta a Brevo amb BUTLLETI segons el consentiment + referit de l'Advent).
// PENDENT quan es desplegui el Passaport: afegir-hi abonaReferitPassaport,
// com ja fa /verifica/:token. Si l'usuari està connectat en aquell moment,
// haurà de tornar a entrar perquè la seva sessió es refresqui.
r.post('/usuaris/:id/verifica', (req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (u && !u.email_verified) {
    db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(u.id);
    db.prepare('DELETE FROM email_tokens WHERE user_id = ?').run(u.id);
    sincronitzaContacteBrevo(u.email, u.name, !!u.newsletter);
    try { abonaReferit(u.id); } catch { /* mai no bloqueja la verificació */ }
    log(req.session.user.id, 'usuari_verificat_manual', 'user', u.id, u.email);
  }
  res.redirect(`/admin/usuaris/${req.params.id}?verificat=1`);
});

// Sincronització amb Brevo (model de consentiment): crea l'atribut BUTLLETI
// si falta, puja tots els usuaris registrats amb el seu consentiment actual
// i els leads de la guia amb BUTLLETI=true. Idempotent: es pot executar
// tantes vegades com calgui (l'atribut només es crea un cop i l'upsert de
// contactes no duplica res). Els segments «Consentits» i «No consentits»
// NO es poden crear per API (Brevo només els llista): es creen al dashboard
// (CRM > Contactes > Segments); aquí només es comprova si ja hi són.
// Els usuaris no verificats també es pugen: són comptes registrats reals.
r.post('/brevo/sincronitza', async (req, res) => {
  const resum = { atribut: 'error', segments: {}, usuaris: 0, ambButlleti: 0, senseButlleti: 0, leads: 0, errors: [] };
  try {
    resum.atribut = (await asseguraAtributButlleti()) ? 'llest' : 'error';
    const segments = await llistaSegmentsBrevo();
    const noms = segments.map(s => s.name);
    resum.segments = { Consentits: noms.includes('Consentits'), 'No consentits': noms.includes('No consentits') };
    const usuaris = db.prepare('SELECT email, name, newsletter FROM users').all();
    for (const u of usuaris) {
      const ok = await sincronitzaContacteBrevo(u.email, u.name, !!u.newsletter);
      if (ok) { resum.usuaris++; if (u.newsletter) resum.ambButlleti++; else resum.senseButlleti++; }
      else resum.errors.push(u.email);
    }
    const leads = db.prepare('SELECT email, nom FROM guia_leads').all();
    for (const l of leads) {
      const ok = await sincronitzaContacteBrevo(l.email, l.nom, true);
      if (ok) resum.leads++;
      else resum.errors.push(l.email);
    }
    log(req.session.user.id, 'brevo_sincronitza', 'brevo', 0,
      `usuaris=${resum.usuaris} butlleti=${resum.ambButlleti}/${resum.senseButlleti} leads=${resum.leads} errors=${resum.errors.length}`);
  } catch (e) {
    resum.errors.push('general: ' + e.message);
  }
  const parts = [`Sincronitzats ${resum.usuaris} usuaris (${resum.ambButlleti} amb butlletí, ${resum.senseButlleti} sense) i ${resum.leads} leads de la guia.`];
  if (resum.atribut !== 'llest') parts.push('Atribut BUTLLETI: error (mira el log del servidor).');
  const falten = ['Consentits', 'No consentits'].filter(n => !resum.segments[n]);
  if (falten.length) parts.push(`Segments que falten a Brevo (crea'ls a CRM > Contactes > Segments): ${falten.join(', ')}.`);
  if (resum.errors.length) parts.push(`Errors (${resum.errors.length}): ${resum.errors.slice(0, 5).join(', ')}${resum.errors.length > 5 ? '…' : ''}`);
  res.redirect('/admin/usuaris?brevo=' + encodeURIComponent(parts.join(' ')));
});

r.get('/historial', (req, res) => {
  const accions = db.prepare(`
    SELECT m.*, u.name AS qui FROM moderation_log m LEFT JOIN users u ON u.id = m.actor_id
    ORDER BY m.created_at DESC LIMIT 200`).all();
  res.render('admin/historial', { titol: 'Historial de moderació', accions });
});

// --- Calendari d'Advent: contingut dels 24 dies, estadístiques i sorteigs ---
r.get('/advent', (req, res) => {
  const dies = db.prepare('SELECT * FROM advent_days ORDER BY day').all()
    .map(d => { try { d.opcions = JSON.parse(d.quiz_options || '[]'); } catch { d.opcions = []; } return d; });
  const obertsPerDia = {};
  for (const x of db.prepare('SELECT day, COUNT(*) n FROM advent_opens GROUP BY day').all()) obertsPerDia[x.day] = x.n;
  const stats = {
    apertures: db.prepare('SELECT COUNT(*) n FROM advent_opens').get().n,
    participants: db.prepare('SELECT COUNT(DISTINCT user_id) n FROM advent_opens').get().n,
    participacions: db.prepare('SELECT COALESCE(SUM(points), 0) n FROM advent_entries').get().n,
    referits: db.prepare(`SELECT COUNT(*) n FROM advent_entries WHERE source = 'referral'`).get().n,
  };
  const topReferidors = db.prepare(`
    SELECT u.name, COUNT(*) n FROM advent_entries e JOIN users u ON u.id = e.user_id
    WHERE e.source = 'referral' GROUP BY e.user_id ORDER BY n DESC LIMIT 10`).all();
  const ranking = db.prepare(`
    SELECT u.name, SUM(e.points) pts FROM advent_entries e JOIN users u ON u.id = e.user_id
    GROUP BY e.user_id ORDER BY pts DESC LIMIT 10`).all();
  // Llistat complet de participacions: tots els participants amb desglossament
  // per origen (obrir / quiz / referits / instagram / ratxa), caselles obertes i Instagram.
  const tots = db.prepare(`
    SELECT u.id, u.name, u.email, u.instagram, u.email_verified,
      COALESCE(SUM(e.points), 0) AS pts,
      COALESCE(SUM(CASE WHEN e.source = 'open' THEN e.points ELSE 0 END), 0) AS pts_obrir,
      COALESCE(SUM(CASE WHEN e.source = 'quiz' THEN e.points ELSE 0 END), 0) AS pts_quiz,
      COALESCE(SUM(CASE WHEN e.source = 'referral' THEN e.points ELSE 0 END), 0) AS pts_referit,
      COALESCE(SUM(CASE WHEN e.source LIKE 'instagram%' THEN e.points ELSE 0 END), 0) AS pts_instagram,
      COALESCE(SUM(CASE WHEN e.source = 'bonus' THEN e.points ELSE 0 END), 0) AS pts_ratxa,
      (SELECT COUNT(*) FROM advent_opens o WHERE o.user_id = u.id) AS caselles
    FROM users u LEFT JOIN advent_entries e ON e.user_id = u.id
    GROUP BY u.id HAVING pts > 0 OR caselles > 0
    ORDER BY pts DESC, u.name ASC`).all();
  const draws = db.prepare(`
    SELECT d.*, u.name AS guanyador, u.email AS guanyador_email
    FROM advent_draws d LEFT JOIN users u ON u.id = d.winner_user_id
    ORDER BY d.created_at DESC`).all();
  const llistaFinal = llistaFinalPublicada();
  const destinatarisFinal = destinatarisCorreuFinal(llistaFinal);
  const correusTramEnviats = correusFinalsEnviats(llistaFinal?.id, 'tram');
  const correusRecordatoriEnviats = correusFinalsEnviats(llistaFinal?.id, 'recordatori');
  res.render('admin/advent', {
    titol: "Calendari d'Advent", dies, obertsPerDia, stats, topReferidors, ranking, tots, draws,
    llistaFinal,
    versionsFinal: versionsLlistaFinal(),
    resultatsFinal: resultatsFinals(llistaFinal?.id),
    destinatarisFinal: destinatarisFinal.length,
    correusTramEnviats: destinatarisFinal.filter(d => correusTramEnviats.has(d.email.toLowerCase())).length,
    correusRecordatoriEnviats: destinatarisFinal.filter(d => correusRecordatoriEnviats.has(d.email.toLowerCase())).length,
    fet: req.query.fet || null, error: req.query.error || null,
  });
});

// CSV amb totes les participacions de l'Advent (mateixes dades de la taula)
r.get('/advent/participacions.csv', (req, res) => {
  const files = ['nom;email;instagram;verificat;total;obrir;quiz;referits;punts_instagram;ratxa;caselles'];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const tots = db.prepare(`
    SELECT u.name, u.email, u.instagram, u.email_verified,
      COALESCE(SUM(e.points), 0) AS pts,
      COALESCE(SUM(CASE WHEN e.source = 'open' THEN e.points ELSE 0 END), 0) AS pts_obrir,
      COALESCE(SUM(CASE WHEN e.source = 'quiz' THEN e.points ELSE 0 END), 0) AS pts_quiz,
      COALESCE(SUM(CASE WHEN e.source = 'referral' THEN e.points ELSE 0 END), 0) AS pts_referit,
      COALESCE(SUM(CASE WHEN e.source LIKE 'instagram%' THEN e.points ELSE 0 END), 0) AS pts_instagram,
      COALESCE(SUM(CASE WHEN e.source = 'bonus' THEN e.points ELSE 0 END), 0) AS pts_ratxa,
      (SELECT COUNT(*) FROM advent_opens o WHERE o.user_id = u.id) AS caselles
    FROM users u LEFT JOIN advent_entries e ON e.user_id = u.id
    GROUP BY u.id HAVING pts > 0 OR caselles > 0
    ORDER BY pts DESC, u.name ASC`).all();
  for (const t of tots) {
    files.push([q(t.name), q(t.email), q(t.instagram || ''), q(t.email_verified ? 'sí' : 'no'),
      q(t.pts), q(t.pts_obrir), q(t.pts_quiz), q(t.pts_referit), q(t.pts_instagram), q(t.pts_ratxa), q(t.caselles)].join(';'));
  }
  res.type('text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="advent-participacions.csv"');
  res.send('﻿' + files.join('\n'));
});

r.post('/advent/dia/:day', (req, res) => {
  const day = parseInt(req.params.day, 10);
  if (!Number.isInteger(day) || day < 1 || day > 24) return res.redirect('/admin/advent');
  const type = req.body.type === 'quiz' ? 'quiz' : 'premi';
  const opcions = String(req.body.quiz_options || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 6);
  let correct = parseInt(req.body.quiz_correct, 10);
  if (Number.isNaN(correct) || correct < 0 || correct >= Math.max(opcions.length, 1)) correct = 0;
  db.prepare(`UPDATE advent_days SET title = ?, description = ?, sponsor_name = ?, sponsor_url = ?,
              type = ?, quiz_question = ?, quiz_options = ?, quiz_correct = ?, is_final = ?
              WHERE day = ?`)
    .run(String(req.body.title || '').trim().slice(0, 120),
         String(req.body.description || '').trim().slice(0, 1000),
         String(req.body.sponsor_name || '').trim().slice(0, 120),
         String(req.body.sponsor_url || '').trim().slice(0, 300),
         type,
         String(req.body.quiz_question || '').trim().slice(0, 300),
         JSON.stringify(opcions), correct,
         req.body.is_final === 'on' ? 1 : 0, day);
  log(req.session.user.id, 'advent_dia_editat', 'advent_day', day);
  res.redirect('/admin/advent?fet=dia' + day + '#dia-' + day);
});

r.post('/advent/sorteig-diari', (req, res) => {
  const day = parseInt(req.body.day, 10);
  const resultat = sorteigDiari(day);
  if (resultat.error) return res.redirect('/admin/advent?error=' + encodeURIComponent(resultat.error));
  log(req.session.user.id, 'advent_sorteig_diari', 'advent_day', day, 'guanyador uid=' + resultat.winner);
  res.redirect('/admin/advent?fet=sorteig' + day);
});

// L'antic sorteig final aleatori queda substituït pel sistema ONCE aprovat.
r.post('/advent/sorteig-final', (req, res) => {
  return res.redirect('/admin/advent?error=' + encodeURIComponent('El gran sorteig final ara es determina amb el número de l’ONCE i els trams publicats.'));
});

// Congela les participacions i publica una nova versió de trams 00000–99999.
r.post('/advent/final/congela', (req, res) => {
  const resultat = congelaLlistaFinal(req.session.user.id);
  if (resultat.error) return res.redirect('/admin/advent?error=' + encodeURIComponent(resultat.error));
  log(req.session.user.id, 'advent_final_congelat', 'advent_final_list', resultat.listId,
    `versio=${resultat.version} participacions=${resultat.total} participants=${resultat.participants} sha256=${resultat.csvSha256}`);
  res.redirect('/admin/advent?fet=' + encodeURIComponent(`Llista final v${resultat.version} publicada`));
});

// Vista prèvia dels correus personals. Aquesta ruta mai no envia res.
r.get('/advent/final/correus', (req, res) => {
  const tipus = req.query.tipus === 'recordatori' ? 'recordatori' : 'tram';
  const llista = llistaFinalPublicada();
  const destinataris = destinatarisCorreuFinal(llista);
  const enviats = correusFinalsEnviats(llista?.id, tipus);
  const pendents = destinataris.filter(d => !enviats.has(d.email.toLowerCase()));
  const exemple = destinataris[0] || null;
  const dadesExemple = exemple ? {
    nom: exemple.name,
    participacions: exemple.entries,
    tramInici: exemple.range_start,
    tramFinal: exemple.range_end,
    codi: exemple.participant_code,
  } : null;
  const contingut = dadesExemple
    ? (tipus === 'recordatori'
      ? contingutRecordatoriSorteigFinalAdvent(dadesExemple)
      : contingutCorreuTramAdvent(dadesExemple))
    : null;
  res.render('admin/advent-final-correus', {
    titol: 'Correus del gran sorteig final', tipus, llista,
    totalDestinataris: destinataris.length,
    jaEnviats: destinataris.length - pendents.length,
    pendents: pendents.length,
    exemple, contingut,
    fet: req.query.fet || null, error: req.query.error || null,
  });
});

// Enviament real, només amb confirmació escrita i idempotent per versió,
// email i tipus. Els ja enviats se salten.
r.post('/advent/final/correus/envia', async (req, res) => {
  const tipus = req.body.tipus === 'recordatori' ? 'recordatori' : 'tram';
  const torna = (clau, missatge) => res.redirect(
    `/admin/advent/final/correus?tipus=${tipus}&${clau}=${encodeURIComponent(missatge)}`);
  if (String(req.body.confirmacio || '').trim() !== 'ENVIA') {
    return torna('error', 'Cal escriure ENVIA per confirmar l’enviament.');
  }
  const llista = llistaFinalPublicada();
  if (!llista) return torna('error', 'Primer cal congelar i publicar la llista de trams.');
  const enviats = correusFinalsEnviats(llista.id, tipus);
  const pendents = destinatarisCorreuFinal(llista)
    .filter(d => !enviats.has(d.email.toLowerCase()));
  let enviatsAra = 0;
  let fallats = 0;
  for (const d of pendents) {
    const dades = {
      nom: d.name,
      participacions: d.entries,
      tramInici: d.range_start,
      tramFinal: d.range_end,
      codi: d.participant_code,
    };
    const ok = tipus === 'recordatori'
      ? await sendRecordatoriSorteigFinalAdvent(d.email, dades)
      : await sendCorreuTramAdvent(d.email, dades);
    if (ok) {
      registraCorreuFinalEnviat({ listId: llista.id, userId: d.user_id, email: d.email, kind: tipus });
      enviatsAra++;
    } else {
      fallats++;
    }
  }
  log(req.session.user.id, 'advent_final_correus', 'advent_final_list', llista.id,
    `tipus=${tipus} enviats=${enviatsAra} fallats=${fallats}`);
  return torna(fallats ? 'error' : 'fet',
    `Correus ${tipus}: ${enviatsAra} enviats, ${fallats} fallats o sense servei de correu configurat.`);
});

// Registra el número oficial de l'ONCE i determina/publica el guanyador.
r.post('/advent/final/resultat', (req, res) => {
  const resultat = registraResultatOnce({
    onceDate: req.body.once_date,
    onceNumber: req.body.once_number,
    createdBy: req.session.user.id,
  });
  if (resultat.error) return res.redirect('/admin/advent?error=' + encodeURIComponent(resultat.error));
  log(req.session.user.id, 'advent_final_resultat_once', 'advent_final_result', resultat.resultat.id,
    `data=${resultat.resultat.once_date} numero=${resultat.resultat.once_number} guanyador=${resultat.resultat.winner_display_name}`);
  res.redirect('/admin/advent?fet=' + encodeURIComponent(
    `Resultat ONCE registrat: ${resultat.resultat.once_number} · ${resultat.resultat.winner_display_name}`));
});

r.post('/advent/final/reclamacio', (req, res) => {
  const id = parseInt(req.body.id, 10);
  const resultat = actualitzaReclamacio(id, String(req.body.claim_status || ''), req.body.claim_deadline);
  if (resultat.error) return res.redirect('/admin/advent?error=' + encodeURIComponent(resultat.error));
  log(req.session.user.id, 'advent_final_reclamacio', 'advent_final_result', id,
    `estat=${resultat.resultat.claim_status}`);
  res.redirect('/admin/advent?fet=' + encodeURIComponent('Estat de reclamació actualitzat'));
});

// Publica un sorteig pendent: el guanyador passa a ser públic a /calendari.
r.post('/advent/sorteig-publica', (req, res) => {
  const id = parseInt(req.body.id, 10);
  const resultat = publicaSorteig(id);
  if (resultat.error) return res.redirect('/admin/advent?error=' + encodeURIComponent(resultat.error));
  log(req.session.user.id, 'advent_sorteig_publica', 'advent_draw', id);
  res.redirect('/admin/advent?fet=publicat');
});

// Desfer un sorteig: elimina el registre (les participacions no es toquen),
// el guanyador deixa de constar en públic i el sorteig es pot tornar a fer.
// Pensat per a proves i per corregir errors abans de comunicar el guanyador.
r.post('/advent/sorteig-desfer', (req, res) => {
  const id = parseInt(req.body.id, 10);
  const dr = Number.isInteger(id) ? db.prepare('SELECT * FROM advent_draws WHERE id = ?').get(id) : null;
  if (!dr) return res.redirect('/admin/advent?error=' + encodeURIComponent('Sorteig no trobat.'));
  db.prepare('DELETE FROM advent_draws WHERE id = ?').run(id);
  log(req.session.user.id, 'advent_sorteig_desfet', 'advent_draw', id, `${dr.scope} dia=${dr.day || '-'} guanyador uid=${dr.winner_user_id}`);
  res.redirect('/admin/advent?fet=desfet');
});

// Calendari d'Advent: premia la interacció a Instagram amb +1 participació
// per al gran sorteig final (ponderat per punts). L'admin enganxa els usuaris
// d'Instagram (un per línia) i l'ID de la publicació; només es premia qui té
// l'usuari d'Instagram desat al seu compte. Idempotent: advent_entries té
// UNIQUE(user_id, source, ref_key), així que repetir el mateix premi per a
// la mateixa publicació no duplica participacions (s'ignora en silenci).
r.post('/advent/premi-instagram', (req, res) => {
  const source = req.body.source === 'instagram_like' ? 'instagram_like' : 'instagram_comment';
  const refKey = String(req.body.post_id || '').trim().slice(0, 120);
  const handles = [...new Set(String(req.body.handles || '').split('\n').map(h => netejaInstagram(h)).filter(Boolean))];
  if (!refKey || !handles.length) {
    return res.redirect('/admin/advent?error=' + encodeURIComponent('Cal un ID de publicació i almenys un usuari d\u2019Instagram.'));
  }
  const premiats = [];
  const noTrobats = [];
  for (const h of handles) {
    const u = db.prepare('SELECT id FROM users WHERE LOWER(instagram) = ?').get(h);
    if (!u) { noTrobats.push(h); continue; }
    try {
      afegeixParticipacio(u.id, source, 1, refKey);
      premiats.push(h);
    } catch { /* ja premiat per aquesta publicació: s'ignora, no duplica */ }
  }
  log(req.session.user.id, 'advent_premi_instagram', 'advent', 0,
    `${source} post=${refKey} premiats=${premiats.length} no_trobats=${noTrobats.length}`);
  const resum = `Premi Instagram: ${premiats.length} premiats, ${noTrobats.length} no trobats`
    + (noTrobats.length ? ` (${noTrobats.join(', ')})` : '');
  res.redirect('/admin/advent?fet=' + encodeURIComponent(resum));
});

export default r;
