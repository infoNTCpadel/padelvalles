// Normalització de noms de poble (2026-12-30): «Lliça d'Amunt» i
// «Lliçà d'Amunt» eren el mateix poble partit en dos a les pàgines per poble.
export function normalitzaPobles20261230(db) {
  db.prepare(`UPDATE clubs SET town = 'Lliçà d''Amunt' WHERE town IN ('Lliça d''Amunt', 'Llica d''Amunt', 'Lliça d''Amunt')`).run();
}
