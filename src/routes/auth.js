import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import db from '../db.js';
import { sendVerificationEmail, sendPasswordReset, sincronitzaContacteBrevo } from '../mail.js';
import { permet } from '../lib/rateLimit.js';
import { codiReferitDe, usuariPerCodiReferit, abonaReferit } from '../lib/advent.js';
import { NIVELLS } from '../brand.js';

const r = Router();

function nivellValid(id) {
  return NIVELLS.some(n => n.id === id) ? id : '';
}

function netejaTelefon(v) {
  const t = String(v || '').trim().slice(0, 20);
  return /^[+0-9][0-9 .\-()]*$/.test(t) ? t : '';
}

// Usuari d'Instagram: sense @ inicial, en minúscules; buit si no n'hi ha.
// S'usa per creuar els comentaris i «m'agrada» de l'Advent amb el compte web.
function netejaInstagram(v) {
  return String(v || '').trim().replace(/^@/, '').toLowerCase().slice(0, 40);
}

function sessio(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role, email_verified: !!user.email_verified };
}

// Registre de jugador
r.get('/registre', (req, res) => {
  if (req.session.user) return res.redirect('/');
  // Calendari d'Advent: el codi de referit es desa a la sessió fins al registre
  if (req.query.ref) req.session.refCode = String(req.query.ref).trim().toUpperCase().slice(0, 16);
  res.render('registre', { titol: "Registre't", error: null, NIVELLS, next: req.query.next || '' });
});

r.post('/registre', (req, res) => {
  const { nom = '', email = '', contrasenya = '', nivell = '', telefon = '', instagram = '', next = '' } = req.body;
  const em = email.trim().toLowerCase();
  if (!nom.trim() || !em || contrasenya.length < 6) {
    return res.render('registre', { titol: "Registre't", error: 'Omple tots els camps (la contrasenya, mínim 6 caràcters).', NIVELLS, next });
  }
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(em)) {
    return res.render('registre', { titol: "Registre't", error: 'Aquest email ja està registrat. Entra amb la teva contrasenya.', NIVELLS, next });
  }
  if (!permet('registre:' + req.ip, 5, 24 * 3600 * 1000)) {
    return res.render('registre', { titol: "Registre't", error: 'Massa registres des d\u2019aquesta connexió. Torna-ho a provar demà.', NIVELLS, next });
  }
  const hash = bcrypt.hashSync(contrasenya, 10);
  const butlleti = req.body.butlleti === 'on' ? 1 : 0;
  const info = db.prepare('INSERT INTO users (email, password_hash, name, level, phone, instagram, newsletter) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(em, hash, nom.trim(), nivellValid(nivell), netejaTelefon(telefon), netejaInstagram(instagram), butlleti);
  // Calendari d'Advent: codi de referit propi i vincle amb qui l'ha convidat
  // (les participacions s'abonen quan verifiqui l'email, vegeu /verifica/:token)
  try {
    codiReferitDe(info.lastInsertRowid);
    const codiRef = String(req.session.refCode || '').trim().toUpperCase();
    if (codiRef) {
      const amfitrio = usuariPerCodiReferit(codiRef);
      if (amfitrio && amfitrio.id !== Number(info.lastInsertRowid)) {
        db.prepare('UPDATE users SET referred_by_id = ? WHERE id = ?').run(amfitrio.id, info.lastInsertRowid);
      }
      delete req.session.refCode;
    }
  } catch { /* el referit mai no ha de bloquejar un registre */ }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO email_tokens (user_id, token) VALUES (?, ?)').run(info.lastInsertRowid, token);
  sendVerificationEmail(em, nom.trim(), token);
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  const desti = next.startsWith('/') && !next.startsWith('//') ? next : '/elmeucompte?benvingut=1';
  req.session.regenerate((err) => {
    if (err) return res.redirect('/entra');
    req.session.user = sessio(user);
    res.redirect(desti);
  });
});

// Entrada
r.get('/entra', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('entra', { titol: 'Entra', error: null, next: req.query.next || '', restablerta: req.query.restablerta || null });
});

r.post('/entra', (req, res) => {
  const em = String(req.body.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(em);
  const entraError = (msg) => res.render('entra', { titol: 'Entra', error: msg, next: req.body.next || '', restablerta: null });
  if (!user || !bcrypt.compareSync(String(req.body.contrasenya || ''), user.password_hash)) {
    // Límit anti-força bruta: 10 intents fallits per hora i IP
    if (!permet('entra:' + req.ip, 10, 3600 * 1000)) {
      return entraError('Massa intents fallits. Torna-ho a provar d\u2019aquí a una estona.');
    }
    return entraError('Email o contrasenya incorrectes.');
  }
  const next = req.body.next || '/';
  const segur = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  // Regenera l'ID de sessió en entrar: evita fixació de sessió
  req.session.regenerate((err) => {
    if (err) return res.redirect('/entra');
    req.session.user = sessio(user);
    res.redirect(segur);
  });
});

r.post('/surt', (req, res) => {
  req.session.destroy(() => res.redirect('/'));
});

// Verificació d'email
r.get('/verifica/:token', (req, res) => {
  const tok = db.prepare('SELECT * FROM email_tokens WHERE token = ?').get(req.params.token);
  if (!tok) return res.render('entra', { titol: 'Entra', error: 'Enllaç de verificació no vàlid.', next: '', restablerta: null });
  db.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').run(tok.user_id);
  db.prepare('DELETE FROM email_tokens WHERE user_id = ?').run(tok.user_id);
  if (req.session.user && req.session.user.id === tok.user_id) req.session.user.email_verified = 1;
  // Alta a Brevo: TOTS els usuaris verificats són contactes, amb BUTLLETI
  // segons el seu consentiment (true/false). L'email no verificat no hi
  // entra: evita omplir Brevo d'emails erronis o falsos.
  const nou = db.prepare('SELECT email, name, newsletter FROM users WHERE id = ?').get(tok.user_id);
  if (nou) sincronitzaContacteBrevo(nou.email, nou.name, !!nou.newsletter);
  // Calendari d'Advent: abona les participacions a qui el va convidar (idempotent)
  try { abonaReferit(tok.user_id); } catch { /* mai no bloqueja la verificació */ }
  res.redirect('/elmeucompte?verificat=1');
});

// Reenviar verificació (limitat: 1 cada 10 min per no saturar l'enviament)
r.post('/reenvia-verificacio', (req, res) => {
  if (!req.session.user) return res.redirect('/entra');
  if (!permet('reenvia:' + req.session.user.id, 1, 10 * 60 * 1000)) {
    return res.redirect('/elmeucompte?reenvit=1'); // com si s'hagués enviat
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('DELETE FROM email_tokens WHERE user_id = ?').run(req.session.user.id);
  db.prepare('INSERT INTO email_tokens (user_id, token) VALUES (?, ?)').run(req.session.user.id, token);
  sendVerificationEmail(req.session.user.email, req.session.user.name, token);
  res.redirect('/elmeucompte?reenvit=1');
});

// Canviar l'email (només mentre el compte encara no està verificat)
r.get('/canvia-email', (req, res) => {
  if (!req.session.user) return res.redirect('/entra');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.user.id);
  if (!u || u.email_verified) return res.redirect('/elmeucompte');
  res.render('canvia-email', { titol: 'Corregeix l\u2019email', error: null, email: u.email });
});

r.post('/canvia-email', (req, res) => {
  if (!req.session.user) return res.redirect('/entra');
  const u = db.prepare('SELECT * FROM users WHERE id = ?').get(req.session.user.id);
  if (!u || u.email_verified) return res.redirect('/elmeucompte');
  const nou = String(req.body.email || '').trim().toLowerCase();
  const torna = (error) => res.render('canvia-email', { titol: 'Corregeix l\u2019email', error, email: nou || u.email });
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(nou)) return torna('Escriu un email vàlid.');
  if (nou === u.email) return torna('És el mateix email que ja tens.');
  if (db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(nou, u.id)) {
    return torna('Aquest email ja està registrat amb un altre compte.');
  }
  if (!permet('canvia-email:' + u.id, 3, 3600 * 1000)) {
    return torna('Has fet massa canvis. Espera una estona i torna-ho a provar.');
  }
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('UPDATE users SET email = ? WHERE id = ?').run(nou, u.id);
  db.prepare('DELETE FROM email_tokens WHERE user_id = ?').run(u.id);
  db.prepare('INSERT INTO email_tokens (user_id, token) VALUES (?, ?)').run(u.id, token);
  sendVerificationEmail(nou, u.name, token);
  req.session.user.email = nou;
  res.redirect('/elmeucompte?avisa=email-canviat');
});

// He oblidat la contrasenya: demanar l'enllaç de restabliment
r.get('/oblit-contrasenya', (req, res) => {
  if (req.session.user) return res.redirect('/');
  res.render('oblit-contrasenya', { titol: 'Restableix la contrasenya', error: null, enviat: false });
});

r.post('/oblit-contrasenya', (req, res) => {
  if (req.session.user) return res.redirect('/');
  const fet = () => res.render('oblit-contrasenya', { titol: 'Restableix la contrasenya', error: null, enviat: true });
  if (!permet('oblit:' + req.ip, 5, 3600 * 1000)) return fet(); // límit anti-abús, sense revelar res
  const em = String(req.body.email || '').trim().toLowerCase();
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(em);
  if (u) {
    const token = crypto.randomBytes(24).toString('hex');
    db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(u.id);
    db.prepare('INSERT INTO password_resets (user_id, token) VALUES (?, ?)').run(u.id, token);
    sendPasswordReset(u.email, u.name, token);
  }
  // Mateix missatge existeixi o no el compte: no revelem quins emails estan registrats
  return fet();
});

// Restablir la contrasenya amb el token (d'un sol ús, caduca en 1 hora)
function tokenResetValid(token) {
  const t = db.prepare(`SELECT * FROM password_resets WHERE token = ? AND created_at > datetime('now', '-1 hour')`).get(token);
  return t || null;
}

r.get('/restableix/:token', (req, res) => {
  if (req.session.user) return res.redirect('/');
  const t = tokenResetValid(req.params.token);
  if (!t) return res.render('entra', { titol: 'Entra', error: 'Aquest enllaç no és vàlid o ha caducat. Demana\u2019n un de nou.', next: '', restablerta: null });
  res.render('restableix', { titol: 'Nova contrasenya', error: null, token: req.params.token });
});

r.post('/restableix/:token', (req, res) => {
  if (req.session.user) return res.redirect('/');
  const t = tokenResetValid(req.params.token);
  if (!t) return res.render('entra', { titol: 'Entra', error: 'Aquest enllaç no és vàlid o ha caducat. Demana\u2019n un de nou.', next: '', restablerta: null });
  const nova = String(req.body.contrasenya || '');
  if (nova.length < 6) {
    return res.render('restableix', { titol: 'Nova contrasenya', error: 'La contrasenya ha de tenir mínim 6 caràcters.', token: req.params.token });
  }
  const hash = bcrypt.hashSync(nova, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, t.user_id);
  db.prepare('DELETE FROM password_resets WHERE user_id = ?').run(t.user_id);
  res.redirect('/entra?restablerta=1');
});

export default r;
