// Normalització de noms de poble (2026-12-30): «Lliça d'Amunt» i
// «Lliçà d'Amunt» eren el mateix poble partit en dos a les pàgines per poble.
export function normalitzaPobles20261230(db) {
  db.prepare(`UPDATE clubs SET town = ? WHERE town LIKE 'Lli% d%Amunt' AND town <> ?`)
    .run("Lliçà d'Amunt", "Lliçà d'Amunt");
}
