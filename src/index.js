import express from 'express';
import session from 'express-session';
import layouts from 'express-ejs-layouts';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import db from './db.js';
import { BRAND, fmtDeadline } from './brand.js';
import { estatCalendari } from './lib/advent.js';

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.set('views', path.join(process.cwd(), 'views'));
app.set('trust proxy', 1); // darrere de Traefik: req.ip és la IP real del client (per al límit de registres)
app.use(layouts);
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(process.cwd(), 'public')));
// Els uploads es guarden sense extensió: cal servir-los amb el tipus real
// (detectat pels primers bytes), si no surten com a application/octet-stream.
app.use('/fitxers', express.static(path.join(process.cwd(), 'data', 'uploads'), {
  setHeaders(res, filePath) {
    try {
      const fd = fs.openSync(filePath, 'r');
      const buf = Buffer.alloc(12);
      fs.readSync(fd, buf, 0, 12, 0);
      fs.closeSync(fd);
      let tipus = null;
      if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) tipus = 'image/png';
      else if (buf[0] === 0xff && buf[1] === 0xd8) tipus = 'image/jpeg';
      else if (buf.subarray(0, 4).toString() === 'GIF8') tipus = 'image/gif';
      else if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') tipus = 'image/webp';
      else if (buf.subarray(0, 4).toString() === '%PDF') tipus = 'application/pdf';
      if (tipus) res.setHeader('Content-Type', tipus);
    } catch { /* si no es pot llegir, tipus per defecte */ }
  },
}));
app.use(session({
  secret: process.env.SESSION_SECRET || 'padelvalles-canvia-aixo',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 3600 * 1000 }
}));

app.use((req, res, next) => {
  res.locals.user = req.session.user || null;
  res.locals.brand = BRAND;
  res.locals.appUrl = process.env.APP_URL || 'https://padelvalles.com';
  // URL pública d'un logo de club: /fitxers serveix data/uploads/, així que
  // cal treure el prefix 'uploads/' que es guarda a logo_path (el cartell SVG
  // el necessita per llegir el fitxer del disc).
  res.locals.logoUrl = (p) => '/fitxers/' + String(p || '').replace(/^(data\/)?uploads\//, '');
  res.locals.fmtDeadline = fmtDeadline;
  // Estat del Calendari d'Advent (abans/durant/després): el menú mostra
  // l'enllaç fins al 24-des i la portada mostra la banda mentre dura.
  res.locals.advent = estatCalendari();
  // Invitacions pendents: insígnia visible des de qualsevol pàgina
  let invitacionsPendents = 0;
  if (req.session.user) {
    try {
      invitacionsPendents = db.prepare(`SELECT COUNT(*) n FROM registrations
        WHERE player2_id = ? AND status = 'pending'`).get(req.session.user.id).n;
    } catch { /* si la taula encara no existeix, no bloqueja la web */ }
  }
  // Panell del club: gestors, admins i monitors autoritzats en algun club
  let tePanell = false;
  if (req.session.user) {
    const rol = req.session.user.role;
    tePanell = rol === 'club' || rol === 'admin';
    if (!tePanell && rol === 'monitor') {
      try {
        tePanell = !!db.prepare('SELECT 1 FROM club_monitors WHERE user_id = ? LIMIT 1').get(req.session.user.id);
      } catch { /* taula encara no creada */ }
    }
  }
  // Panell de l'organitzador: usuaris amb perfil d'organitzador aprovat
  let tePanellOrg = false;
  if (req.session.user) {
    try {
      tePanellOrg = !!db.prepare(`SELECT 1 FROM organizers WHERE user_id = ? AND status = 'approved' LIMIT 1`)
        .get(req.session.user.id);
    } catch { /* taula encara no creada */ }
  }
  res.locals.tePanell = tePanell;
  res.locals.tePanellOrg = tePanellOrg;
  next();
});

// Crea l'admin inicial si no existeix (variables d'entorn)
const adminEmail = process.env.ADMIN_EMAIL;
const adminPass = process.env.ADMIN_PASSWORD;
if (adminEmail && adminPass) {
  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(adminEmail);
  if (!exists) {
    const hash = bcrypt.hashSync(adminPass, 10);
    db.prepare(`INSERT INTO users (email, password_hash, name, role, email_verified)
                VALUES (?, ?, 'Administrador', 'admin', 1)`).run(adminEmail, hash);
    console.log(`[admin] compte creat: ${adminEmail}`);
  }
}

import publicRoutes from './routes/public.js';
import authRoutes from './routes/auth.js';
import playerRoutes from './routes/player.js';
import clubRoutes from './routes/club.js';
import adminRoutes from './routes/admin.js';
import inscripcioRoutes from './routes/inscripcions.js';
import organitzadorRoutes from './routes/organitzador.js';
import adventRoutes from './routes/advent.js';
import guiaRoutes from './routes/guia.js';
import instagramWebhookRoutes from './routes/instagram-webhook.js';
import { arrencaProgramador } from './lib/programador.js';

app.use('/webhooks/instagram', instagramWebhookRoutes);
app.use('/', guiaRoutes);
app.use('/', authRoutes);
app.use('/', playerRoutes);
app.use('/', clubRoutes);
app.use('/', organitzadorRoutes);
app.use('/', inscripcioRoutes);
app.use('/', adventRoutes);
app.use('/admin', adminRoutes);
// public l'últim: té rutes genèriques com /club/:id que no han de
// capturar /club/panel, /club/torneig/nou, etc.
app.use('/', publicRoutes);

app.use((req, res) => res.status(404).render('404', { titol: 'Pàgina no trobada' }));

// Tasques programades internes (resum diari als clubs, recordatoris de tancament)
arrencaProgramador();

app.listen(PORT, () => console.log(`PadelVallès escoltant al port ${PORT}`));
