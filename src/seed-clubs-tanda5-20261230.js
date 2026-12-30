// SEO bloc 2, tanda 5 (Castellar, Cerdanyola i Sant Quirze, 2026-12-30):
// dades publiques verificades amb font per club. Només omple camps buits.
// Exclosos (decisió de Mathius): 59 Indoor Club Vallés (=58 X7), 60 iPadel
// Vallés (=12, ja sembrat) i 61 Can Casablanques (sense pàdel verificat).
const DADES = [
  [57, 'Club de Tennis Castellar del Vallès', 'Carrer de Sant Feliu, s/n, 08211 Castellar del Vallès', null, 'outdoor', 'https://web-ctc.web.app/', '93 714 48 93', 'web-ctc.web.app (pistes en conflicte 4/3: buit)'],
  [54, 'Matchball Padel Castellar del Vallès', "Carrer de l'Anoia, 44, Pol. Ind. Pla de la Bruguera, 08211 Castellar del Vallès", 4, 'indoor', '', '647 48 16 16', 'playtomic.com/clubs/matchball-padel-indoor'],
  [55, 'Npadel Indoor Castellar', 'Carrer del Montsià, 92, 08211 Castellar del Vallès', null, 'mixt', 'http://www.npadelclub.com/', '636 85 33 74', 'npadelclub.com (pistes en conflicte 8/7: buit)'],
  [53, 'Penya Esports Club Castellar del Vallès', "Carrer Ca n'Avellaneda, 24, Urb. Can Font, 08211 Castellar del Vallès", null, '', 'https://penyarlequinada.com/', '', 'penyarlequinada.com (Penya Arlequinada; pistes/tipus/telèfon en conflicte: buits)'],
  [56, 'Racó Esports Castellar del Vallès', 'Carrer de Brutau, 19, Sant Feliu del Racó, 08211 Castellar del Vallès', 5, 'outdoor', 'https://www.racoesports.cat/', '93 714 36 39', 'racoesports.cat'],
  [46, 'Club Bellaterra', 'Plaça del Pi, 3, 08193 Bellaterra, Cerdanyola del Vallès', 6, 'outdoor', 'https://www.sorlisport.com/', '931 35 44 45', 'sorlisport.com (ara Sorlisport Bellaterra)'],
  [47, 'Instal·lacions Esportives Campus UAB', "Av. de l'Eix Central, s/n, Edifici SAF, Campus UAB, 08193 Cerdanyola del Vallès", 6, 'outdoor', 'https://www.uab.cat/saf', '93 581 19 34', 'uab.cat/saf'],
  [105, 'Magna Padel Club', 'Carretera de Cerdanyola a Sant Cugat, s/n, km 4,6, 08290 Cerdanyola del Vallès', 17, 'mixt', 'https://www.magna.es/', '', 'magna.es (obert des-2026; telèfon no consta: buit)'],
  [45, 'Padel Cerdanyola', 'Passeig de Cordelles, 40, 08290 Cerdanyola del Vallès', 5, 'outdoor', 'http://www.cerdanyolapadel.com/', '936 92 96 51', 'cerdanyolapadel.com'],
  [58, 'X7 Indoor Pàdel Sabadell Sud', 'Carrer de Francesc Duran i Reynals, 1, 08192 Sant Quirze del Vallès', 15, 'indoor', 'https://padelx7.com/', '636 65 86 69', 'padelx7.com'],
];

export function sembraClubsTanda5_20261230(db) {
  const upd = db.prepare(`
    UPDATE clubs SET
      address = CASE WHEN COALESCE(address,'') = '' THEN ? ELSE address END,
      courts  = CASE WHEN courts IS NULL THEN ? ELSE courts END,
      indoor  = CASE WHEN COALESCE(indoor,'') = '' THEN ? ELSE indoor END,
      website = CASE WHEN COALESCE(website,'') = '' THEN ? ELSE website END,
      phone   = CASE WHEN COALESCE(phone,'') = '' THEN ? ELSE phone END
    WHERE id = ? AND name = ?`);
  for (const [id, nom, adreca, pistes, indoor, web, tel] of DADES) {
    upd.run(adreca, pistes, indoor, web, tel, id, nom);
  }
}
