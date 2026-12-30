// Pistes tancades comptant les reservables una a una (2026-12-30): només
// omple el camp si és buit. Font per club al comentari de cada fila.
const PISTES = [
  [57, 'Club de Tennis Castellar del Vallès', 4],   // web-ctc.web.app
  [55, 'Npadel Indoor Castellar', 8],               // padelnav.com (4+4)
  [48, 'Club de Pàdel Ripollet', 16],               // padelcpr.com/Page.aspx?id=14 (11+5)
  [62, 'Club Tennis Pàdel Reixac (Club Pàdel Tennis MiR)', 10], // padelfast.com
  [96, 'Pàdel Club La Llagosta', 8],                // padelfast.com + Instagram oficial
  [102, 'NTB Nou Tenis Belulla', 8],                // playtomic.com/clubs/nou-tenis-belulla
  [86, 'Club Tennis i Pàdel Serra Esport', 1],      // playtomic.io (1 recurs reservable)
];

export function sembraPistes20261230(db) {
  const upd = db.prepare('UPDATE clubs SET courts = ? WHERE id = ? AND name = ? AND courts IS NULL');
  for (const [id, nom, pistes] of PISTES) upd.run(pistes, id, nom);
}
