// Calendari d'Advent — enllaçat des de la portada (banda) i el menú mentre
// dura la campanya (fins al 24-des; la banda i l'enllaç s'amaguen sols
// després). La pàgina porta noindex: no s'indexa a cercadors.
// Només hi arriba qui té l'enllaç directe (campanyes, xarxes, boca-orella)
// o qui entra per la portada o el menú.
import { Router } from 'express';
import db, { transaccio } from '../db.js';
import { requireLogin } from '../middleware.js';
import {
  estatCalendari, totalParticipacions, codiReferitDe, ranquing, comprovaRatxa,
  VALOR_GRAN_PREMI, MAX_REFERITS,
} from '../lib/advent.js';
import {
  llistaFinalPublicada, cercaTrams, guanyadorPerNumero, resultatsFinals, tramUsuari,
} from '../lib/advent-final.js';

const r = Router();

function noindex(res) {
  res.set('X-Robots-Tag', 'noindex, nofollow');
}

r.get('/calendari', (req, res) => {
  noindex(res);
  // Enllaç de referit: es desa el codi a la sessió i es porta al registre
  const ref = String(req.query.ref || '').trim().toUpperCase();
  if (ref) {
    if (!req.session.user) {
      req.session.refCode = ref.slice(0, 16);
      return res.redirect('/registre?next=' + encodeURIComponent('/calendari'));
    }
    return res.redirect('/calendari');
  }

  const est = estatCalendari();
  const dies = db.prepare('SELECT * FROM advent_days ORDER BY day').all();
  const guanyadors = {}; // dia -> nom del guanyador del sorteig diari (només els publicats)
  for (const d of db.prepare(`
    SELECT dr.day, u.name FROM advent_draws dr JOIN users u ON u.id = dr.winner_user_id
    WHERE dr.scope = 'daily' AND dr.publicat = 1`).all()) guanyadors[d.day] = d.name;
  const finalDraw = db.prepare(`
    SELECT u.name FROM advent_draws dr JOIN users u ON u.id = dr.winner_user_id
    WHERE dr.scope = 'final' AND dr.publicat = 1`).get();

  let meu = null;
  let obertAvui = null;
  if (req.session.user) {
    const uid = req.session.user.id;
    const obertes = db.prepare('SELECT day, correct FROM advent_opens WHERE user_id = ?').all(uid);
    const obertesMap = new Map(obertes.map(o => [o.day, o]));
    const codi = codiReferitDe(uid);
    const enllac = `${res.locals.appUrl}/calendari?ref=${codi}`;
    const instagram = db.prepare('SELECT instagram FROM users WHERE id = ?').get(uid)?.instagram || '';
    meu = {
      participacions: totalParticipacions(uid),
      obertes: obertes.length,
      obertesMap,
      codi,
      enllac,
      instagram,
      amics: db.prepare(`SELECT COUNT(*) n FROM advent_entries WHERE user_id = ? AND source = 'referral'`).get(uid).n,
      tramFinal: tramUsuari(uid),
      whatsapp: 'https://wa.me/?text=' + encodeURIComponent(
        `🎄 Participa al Calendari d'Advent de PadelVallès: un regal de pàdel cada dia i un gran premi final valorat en ${VALOR_GRAN_PREMI} €. Registra't amb el meu enllaç: ${enllac}`),
    };
    if (est.fase === 'durant') obertAvui = obertesMap.get(est.dia) || null;
  }

  let diaAvui = null;
  let quizOpcions = [];
  if (est.fase === 'durant') {
    diaAvui = dies.find(d => d.day === est.dia) || null;
    if (diaAvui && diaAvui.type === 'quiz') {
      try { quizOpcions = JSON.parse(diaAvui.quiz_options || '[]'); } catch { quizOpcions = []; }
    }
  }
  // Descripció de la casella d'avui amb els enllaços clicables (p. ex. el
  // link de compra del joc del dia 12): s'escapa l'HTML i després es
  // converteixen les URL en <a>.
  const diaAvuiDesc = diaAvui ? String(diaAvui.description || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`) : '';

  res.render('advent', {
    titol: "Calendari d'Advent", noindex: true,
    est, dies, guanyadors, finalDraw: finalDraw || null,
    meu, diaAvui, diaAvuiDesc, quizOpcions, obertAvui,
    ranking: ranquing(1000),
    valorGranPremi: VALOR_GRAN_PREMI, maxReferits: MAX_REFERITS,
    obert: req.query.obert ? parseInt(req.query.obert, 10) : null,
  });
});

// Obrir la casella d'avui (cal sessió): +1 participació, +1 si el quiz s'encerta
r.post('/calendari/obre', requireLogin, (req, res) => {
  const est = estatCalendari();
  if (est.fase !== 'durant') return res.redirect('/calendari');
  const dia = est.dia; // el dia sempre és el del servidor; el client no el tria
  const info = db.prepare('SELECT * FROM advent_days WHERE day = ?').get(dia);
  if (!info) return res.redirect('/calendari');
  const uid = req.session.user.id;
  if (db.prepare('SELECT 1 FROM advent_opens WHERE user_id = ? AND day = ?').get(uid, dia)) {
    return res.redirect('/calendari');
  }
  let correct = null;
  if (info.type === 'quiz') {
    const resposta = parseInt(req.body.resposta, 10);
    correct = (!Number.isNaN(resposta) && resposta === info.quiz_correct) ? 1 : 0;
  }
  try {
    transaccio(() => {
      db.prepare('INSERT INTO advent_opens (user_id, day, correct) VALUES (?, ?, ?)').run(uid, dia, correct);
      db.prepare(`INSERT INTO advent_entries (user_id, source, points) VALUES (?, 'open', 1)`).run(uid);
      if (correct === 1) {
        db.prepare(`INSERT INTO advent_entries (user_id, source, points) VALUES (?, 'quiz', 1)`).run(uid);
      }
    });
    comprovaRatxa(uid, dia);
  } catch { /* obertura duplicada per doble enviament: ja compta */ }
  res.redirect('/calendari?obert=' + dia);
});

// Gran sorteig final: explicació, llista pública de trams i comprovador.
r.get('/calendari/sorteig-final', (req, res) => {
  noindex(res);
  const llista = llistaFinalPublicada();
  const consulta = String(req.query.q || '').trim().slice(0, 80);
  const numeroConsulta = String(req.query.numero || '').trim().slice(0, 5);
  res.render('advent-sorteig-final', {
    titol: 'Gran sorteig final de l’Advent', noindex: true,
    valorGranPremi: VALOR_GRAN_PREMI,
    llista,
    trams: llista ? cercaTrams(llista, consulta) : [],
    consulta,
    numeroConsulta,
    tramNumero: llista && numeroConsulta ? guanyadorPerNumero(numeroConsulta, llista) : null,
    resultats: llista ? resultatsFinals(llista.id) : [],
    meuTram: req.session.user ? tramUsuari(req.session.user.id) : null,
  });
});

// CSV exacte de la versió publicada; la seva empremta SHA-256 es mostra a
// la pàgina perquè qualsevol pugui verificar que la llista no ha canviat.
r.get('/calendari/sorteig-final.csv', (req, res) => {
  noindex(res);
  const llista = llistaFinalPublicada();
  if (!llista) return res.status(404).send('La llista de trams encara no està publicada.');
  res.type('text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="advent-sorteig-final-v${llista.version}.csv"`);
  res.set('X-CSV-SHA256', llista.csv_sha256);
  res.send(llista.csv_text);
});

// Bases legals de la promoció (enllaçades només des de la pròpia pàgina)
r.get('/calendari/bases', (req, res) => {
  noindex(res);
  const dies = db.prepare('SELECT * FROM advent_days ORDER BY day').all();
  res.render('advent-bases', {
    titol: 'Bases legals del Calendari d’Advent', noindex: true,
    dies, valorGranPremi: VALOR_GRAN_PREMI, maxReferits: MAX_REFERITS,
  });
});

export default r;
