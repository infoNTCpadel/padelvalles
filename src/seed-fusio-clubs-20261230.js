// Fusió de clubs duplicats (decisió de Mathius, 2026-12-30): passa tornejos,
// seguidors, usuaris, reclamacions i la resta de referències a la fitxa bona
// i despublica la repetida (no s'esborra res: reversible des de l'admin).
// iPadel Vallés, a més, canvia de poble: és de Sant Quirze, no de Sabadell.
const FUSIONS = [
  // [fitxa bona, fitxa repetida, poble correcte de la bona o null]
  [12, 60, 'Sant Quirze del Vallès'],   // iPadel Vallés
  [106, 31, null],                      // Augusta Padel by Marta Marrero
  [109, 73, null],                      // Catalunya Padel Club
  [19, 111, null],                      // Padel 7 Terrassa
];
const TAULES_PK = ['club_users', 'follows']; // PK (user_id, club_id): sense duplicats
const TAULES = ['club_notes', 'tournaments', 'club_claims',
  'competitions', 'teams', 'club_serveis', 'servei_sollicituds'];

export function fusionaClubs20261230(db) {
  for (const [bona, repetida, poble] of FUSIONS) {
    const b = db.prepare('SELECT * FROM clubs WHERE id = ?').get(bona);
    const r = db.prepare('SELECT * FROM clubs WHERE id = ?').get(repetida);
    if (!b || !r || !r.verified) continue;
    db.exec('BEGIN');
    try {
      for (const t of TAULES_PK) {
        db.prepare(`INSERT OR IGNORE INTO ${t} SELECT user_id, ? FROM ${t} WHERE club_id = ?`).run(bona, repetida);
        db.prepare(`DELETE FROM ${t} WHERE club_id = ?`).run(repetida);
      }
      for (const t of TAULES) {
        try { db.prepare(`UPDATE ${t} SET club_id = ? WHERE club_id = ?`).run(bona, repetida); } catch { /* taula sense club_id */ }
      }
      db.prepare('UPDATE OR IGNORE club_monitors SET club_id = ? WHERE club_id = ?').run(bona, repetida);
      db.prepare('DELETE FROM club_monitors WHERE club_id = ?').run(repetida);
      db.prepare('UPDATE users SET home_club_id = ? WHERE home_club_id = ?').run(bona, repetida);
      // La fitxa bona hereta el que li falti de la repetida
      db.prepare(`UPDATE clubs SET
        claimed = MAX(claimed, ?),
        logo_path = CASE WHEN COALESCE(logo_path,'') = '' THEN ? ELSE logo_path END,
        description = CASE WHEN COALESCE(description,'') = '' THEN ? ELSE description END,
        town = COALESCE(?, town)
        WHERE id = ?`).run(r.claimed, r.logo_path || '', r.description || '', poble, bona);
      db.prepare('UPDATE clubs SET verified = 0, claimed = 0 WHERE id = ?').run(repetida);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}
