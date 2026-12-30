// SEO bloc 2, tanda 3 (Sant Cugat, 2026-12-30): dades publiques verificades
// amb font per club. Només omple camps buits. Duplicat exclòs (decisió de
// Mathius): 31 Augusta Padel by Marta Marrero (Aurial) = 106. DiR (30) sense
// pistes: possible eliminació del pàdel el 2026, no consta.
const DADES = [
  [106, 'Augusta Padel by Marta Marrero', 'Av. de la Guinardera, 11-13, 08174 Sant Cugat del Vallès', 14, 'mixt', 'https://aurialpadel.com/club/aurial-padel-augusta/', '630 927 501', 'aurialpadel.com (10 exteriors + 4 techades)'],
  [39, 'BCN Sports Padel Agora Sant Cugat', 'Carrer Ferrer i Guàrdia, s/n, 08174 Sant Cugat del Vallès', 2, 'outdoor', '', '', 'playtomic.com/clubs/agora-sant-cugat-manager'],
  [36, 'Club Esportiu Valldoreix', 'Pintor Goya, s/n, 08197 Valldoreix', null, '', 'https://www.clubesportiuvalldoreix.com/', '936 741 117', 'clubesportiuvalldoreix.com (pistes en conflicte: buit)'],
  [32, 'Club Junior 1917', 'Passatge Sant Mamet, 3-5, 08195 Sant Cugat del Vallès', 12, 'outdoor', 'https://www.junior.cat/', '93 674 13 59', 'junior.cat'],
  [34, 'Club Tennis Natació Sant Cugat', 'Camí del Crist Treballador, s/n, 08173 Sant Cugat del Vallès', 10, 'outdoor', 'https://ctnsc.org/', '93 674 14 53', 'ctnsc.org/padel-ctnsc-sant-cugat-barcelona'],
  [37, 'Complex Esportiu EMD Valldoreix', 'Carrer del Brollador, s/n, 08197 Valldoreix', 4, 'outdoor', 'https://www.cevalldoreix.com/', '936 754 055', 'cevalldoreix.com (preus 2026: 4 pistes)'],
  [30, 'Padel Indoor DiR Sant Cugat', 'Carretera de Rubí, 76-80, 08173 Sant Cugat del Vallès', null, '', 'https://www.dir.cat/ca/gimnasos-barcelona/sant-cugat', '935 44 27 92', 'dir.cat (pistes buides: possible eliminacio 2026)'],
  [33, 'Pàdel Mira-sol', 'Passeig de Sevilla, 53, 08195 Sant Cugat del Vallès', 4, 'outdoor', 'https://padelmirasol.cat/', '936 75 82 93', 'padelmirasol.cat'],
  [35, 'Santcu Padel', 'Avinguda de Cerdanyola, 115, 08290 Sant Cugat del Vallès', 7, 'outdoor', 'https://www.santcupadel.com/', '629 46 46 12', 'santcupadel.com'],
  [38, 'ZEM Jaume Tubau', 'Carrer de Ventura Gassol, 2, 08173 Sant Cugat del Vallès', 2, '', 'https://omet.santcugat.cat/lloguers-i-reserves/', '93 544 15 50', 'omet.santcugat.cat (tipus no consta: buit)'],
];

export function sembraClubsSantCugat20261230(db) {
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
