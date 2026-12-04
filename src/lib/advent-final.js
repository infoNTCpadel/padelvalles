// Gran sorteig final de l'Advent amb el número del Cupó Diari de l'ONCE.
//
// Les participacions es congelen en una llista versionada. Cada participant
// rep un tram continu de números 00000–99999 proporcional a les seves
// participacions; guanya qui contingui el número de cinc xifres de l'ONCE.
import crypto from 'node:crypto';
import db, { transaccio } from '../db.js';
import { dataAvui } from './advent.js';

export const DATA_PUBLICACIO_TRAMS = '2026-12-26';
export const DATA_SORTEIG_FINAL = '2026-12-28';
export const TOTAL_NUMEROS_ONCE = 100000;

export function formatNumeroOnce(n) {
  return String(Number(n)).padStart(5, '0');
}

// Nom públic: nom de pila + inicial del segon mot (normalment el primer
// cognom). No s'exposen email, Instagram ni cognoms complets.
export function nomPublic(nom) {
  const parts = String(nom || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Participant';
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1].slice(0, 1).toUpperCase()}.`;
}

// Repartiment proporcional sense buits ni solapaments. L'ordre d'entrada és
// l'ordre de registre; els límits es calculen per participacions acumulades.
export function calculaTrams(participants) {
  const files = participants
    .map(p => ({ ...p, entries: Number(p.entries || p.pts || 0) }))
    .filter(p => Number.isInteger(p.entries) && p.entries > 0);
  const total = files.reduce((s, p) => s + p.entries, 0);
  if (!total) return { total: 0, trams: [] };
  let acumulades = 0;
  const trams = files.map(p => {
    const inici = Math.floor((acumulades * TOTAL_NUMEROS_ONCE) / total);
    acumulades += p.entries;
    const final = Math.floor((acumulades * TOTAL_NUMEROS_ONCE) / total) - 1;
    return { ...p, range_start: inici, range_end: final };
  });
  return { total, trams };
}

function csvCamp(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

export function csvTrams(trams) {
  const linies = ['codi;nom;participacions;tram_inici;tram_final'];
  for (const t of trams) {
    linies.push([
      csvCamp(t.participant_code),
      csvCamp(t.display_name),
      csvCamp(t.entries),
      csvCamp(formatNumeroOnce(t.range_start)),
      csvCamp(formatNumeroOnce(t.range_end)),
    ].join(';'));
  }
  return '\uFEFF' + linies.join('\n') + '\n';
}

export function sha256Text(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function generaCodiParticipant(usats) {
  let codi;
  do {
    codi = 'PV-' + crypto.randomBytes(4).toString('hex').toUpperCase();
  } while (usats.has(codi));
  usats.add(codi);
  return codi;
}

export function llistaFinalPublicada() {
  return db.prepare(`
    SELECT * FROM advent_final_lists
    WHERE status = 'publicada'
    ORDER BY version DESC LIMIT 1`).get() || null;
}

export function versionsLlistaFinal() {
  return db.prepare('SELECT * FROM advent_final_lists ORDER BY version DESC').all();
}

export function tramsLlista(listId) {
  if (!listId) return [];
  return db.prepare(`
    SELECT * FROM advent_final_ranges
    WHERE list_id = ? ORDER BY range_start ASC`).all(listId);
}

export function tramUsuari(userId) {
  const llista = llistaFinalPublicada();
  if (!llista || !userId) return null;
  const tram = db.prepare(`
    SELECT * FROM advent_final_ranges WHERE list_id = ? AND user_id = ?`).get(llista.id, userId);
  return tram ? { ...tram, list_version: llista.version } : null;
}

function normalitzaCerca(v) {
  return String(v || '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .trim().toLowerCase();
}

export function cercaTrams(llista, consulta) {
  const trams = tramsLlista(llista?.id);
  const q = normalitzaCerca(consulta);
  if (!q) return trams;
  return trams.filter(t =>
    normalitzaCerca(t.display_name).includes(q)
    || normalitzaCerca(t.participant_code).includes(q));
}

export function guanyadorPerNumero(numero, llista = llistaFinalPublicada()) {
  const text = String(numero ?? '').trim();
  if (!/^\d{5}$/.test(text) || !llista) return null;
  const n = Number(text);
  return db.prepare(`
    SELECT * FROM advent_final_ranges
    WHERE list_id = ? AND range_start <= ? AND range_end >= ?
    ORDER BY range_start ASC LIMIT 1`).get(llista.id, n, n) || null;
}

// Congela les participacions actuals i publica una nova versió de trams.
// Les versions anteriors queden com a substituïdes per a auditoria.
export function congelaLlistaFinal(createdBy = null) {
  if (dataAvui() < DATA_PUBLICACIO_TRAMS) {
    return { error: `Els trams no es poden congelar abans del ${DATA_PUBLICACIO_TRAMS}.` };
  }
  if (db.prepare('SELECT 1 FROM advent_final_results LIMIT 1').get()) {
    return { error: 'Ja hi ha un resultat ONCE registrat; no es pot substituir la llista de trams.' };
  }
  const participants = db.prepare(`
    SELECT u.id AS user_id, u.name, SUM(e.points) AS entries
    FROM advent_entries e
    JOIN users u ON u.id = e.user_id
    GROUP BY u.id
    HAVING entries > 0
    ORDER BY u.created_at ASC, u.id ASC`).all();
  const { total, trams } = calculaTrams(participants);
  if (!total || !trams.length) return { error: 'Encara no hi ha cap participació per congelar.' };

  const usats = new Set();
  const preparats = trams.map(t => ({
    ...t,
    display_name: nomPublic(t.name),
    participant_code: generaCodiParticipant(usats),
  }));
  const csv = csvTrams(preparats);
  const hash = sha256Text(csv);

  return transaccio(() => {
    const version = (db.prepare('SELECT COALESCE(MAX(version), 0) v FROM advent_final_lists').get().v || 0) + 1;
    db.prepare(`UPDATE advent_final_lists SET status = 'substituida' WHERE status = 'publicada'`).run();
    const info = db.prepare(`
      INSERT INTO advent_final_lists
        (version, status, total_entries, participants_count, csv_text, csv_sha256, created_by)
      VALUES (?, 'publicada', ?, ?, ?, ?, ?)`).run(version, total, preparats.length, csv, hash, createdBy);
    const listId = Number(info.lastInsertRowid);
    const ins = db.prepare(`
      INSERT INTO advent_final_ranges
        (list_id, user_id, display_name, participant_code, entries, range_start, range_end)
      VALUES (?, ?, ?, ?, ?, ?, ?)`);
    for (const t of preparats) {
      ins.run(listId, t.user_id, t.display_name, t.participant_code, t.entries, t.range_start, t.range_end);
    }
    return { ok: true, listId, version, total, participants: preparats.length, csvSha256: hash };
  });
}

export function resultatsFinals(listId = llistaFinalPublicada()?.id) {
  if (!listId) return [];
  return db.prepare(`
    SELECT r.*, fr.participant_code, fr.range_start, fr.range_end, fr.entries AS winner_entries
    FROM advent_final_results r
    LEFT JOIN advent_final_ranges fr ON fr.id = r.winner_range_id
    WHERE r.list_id = ?
    ORDER BY r.once_date ASC, r.id ASC`).all(listId);
}

function sumaDies(data, dies) {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dies);
  return d.toISOString().slice(0, 10);
}

function sincronitzaGuanyadorPublic(resultat, totalEntries) {
  db.prepare(`DELETE FROM advent_draws WHERE scope = 'final'`).run();
  db.prepare(`
    INSERT INTO advent_draws (scope, day, winner_user_id, entries_count, publicat)
    VALUES ('final', NULL, ?, ?, 1)`).run(resultat.winner_user_id, totalEntries);
}

// Registra un número oficial de l'ONCE i determina el guanyador pel tram.
// Permet un resultat posterior només si l'anterior no s'ha reclamat o s'ha
// rebutjat, d'acord amb el procediment de suplent de les bases.
export function registraResultatOnce({ onceDate, onceNumber, createdBy = null }) {
  const llista = llistaFinalPublicada();
  if (!llista) return { error: 'Primer cal congelar i publicar la llista de trams.' };
  const data = String(onceDate || '').trim();
  const numero = String(onceNumber || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < DATA_SORTEIG_FINAL) {
    return { error: `La data del sorteig ha de ser ${DATA_SORTEIG_FINAL} o posterior.` };
  }
  if (data > dataAvui()) {
    return { error: 'No es pot registrar un resultat d’una data futura.' };
  }
  if (!/^\d{5}$/.test(numero)) return { error: 'El número de l’ONCE ha de tenir exactament cinc xifres.' };

  const existent = db.prepare(`
    SELECT * FROM advent_final_results
    WHERE list_id = ? AND once_date = ? AND once_number = ?`).get(llista.id, data, numero);
  if (existent) return { ok: true, repetit: true, resultat: existent };

  const anteriors = resultatsFinals(llista.id);
  const ultim = anteriors[anteriors.length - 1] || null;
  if (ultim) {
    if (ultim.claim_status === 'reclamat') {
      return { error: 'El premi ja consta com a reclamat; no es pot registrar un altre resultat.' };
    }
    if (ultim.claim_status === 'pendent') {
      return { error: 'El resultat anterior encara està pendent de reclamació. Marca’l com a no reclamat o rebutjat abans de registrar el suplent.' };
    }
    if (data <= ultim.once_date) {
      return { error: 'El resultat de suplent ha de ser d’un Cupó Diari posterior a l’anterior.' };
    }
  }

  const tram = guanyadorPerNumero(numero, llista);
  if (!tram) return { error: 'Cap tram conté aquest número; revisa la llista congelada.' };
  if (ultim && tram.id === ultim.winner_range_id) {
    return { error: 'El número torna a caure al tram del guanyador que no ha reclamat el premi; cal esperar el següent Cupó Diari.' };
  }

  return transaccio(() => {
    const info = db.prepare(`
      INSERT INTO advent_final_results
        (list_id, once_date, once_number, winner_range_id, winner_user_id,
         winner_display_name, claim_status, claim_deadline, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'pendent', ?, ?)`)
      .run(llista.id, data, numero, tram.id, tram.user_id, tram.display_name, sumaDies(data, 7), createdBy);
    const resultat = db.prepare('SELECT * FROM advent_final_results WHERE id = ?').get(Number(info.lastInsertRowid));
    sincronitzaGuanyadorPublic(resultat, llista.total_entries);
    return { ok: true, resultat, tram };
  });
}

export function actualitzaReclamacio(resultId, status, claimDeadline = null) {
  const valids = ['pendent', 'reclamat', 'no_reclamat', 'rebutjat'];
  if (!valids.includes(status)) return { error: 'Estat de reclamació no vàlid.' };
  const resultat = db.prepare('SELECT * FROM advent_final_results WHERE id = ?').get(resultId);
  if (!resultat) return { error: 'Resultat no trobat.' };
  const limit = String(claimDeadline || resultat.claim_deadline).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(limit) || limit < resultat.once_date) {
    return { error: 'La data límit de reclamació no és vàlida.' };
  }
  db.prepare('UPDATE advent_final_results SET claim_status = ?, claim_deadline = ? WHERE id = ?')
    .run(status, limit, resultId);
  return { ok: true, resultat: { ...resultat, claim_status: status, claim_deadline: limit } };
}

export function destinatarisCorreuFinal(llista = llistaFinalPublicada()) {
  if (!llista) return [];
  return db.prepare(`
    SELECT fr.*, u.name, u.email
    FROM advent_final_ranges fr
    JOIN users u ON u.id = fr.user_id
    WHERE fr.list_id = ?
    ORDER BY fr.range_start ASC`).all(llista.id);
}

export function correusFinalsEnviats(listId, kind) {
  if (!listId) return new Set();
  return new Set(db.prepare(`
    SELECT email FROM advent_final_email_log WHERE list_id = ? AND kind = ?`)
    .all(listId, kind).map(x => x.email.toLowerCase()));
}

export function registraCorreuFinalEnviat({ listId, userId, email, kind }) {
  db.prepare(`
    INSERT OR IGNORE INTO advent_final_email_log (list_id, user_id, email, kind)
    VALUES (?, ?, ?, ?)`).run(listId, userId, email, kind);
}
