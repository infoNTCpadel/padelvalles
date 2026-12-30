// SEO bloc 2, tanda 4 (Rubí, 2026-12-30): dades publiques verificades amb
// font per club. Només omple camps buits. Duplicat exclòs (decisió de
// Mathius): 41 Winner Padel = 108 Winner Padel Rubí. Pistes de Winner buides
// (web 5 vs Playtomic 6).
const DADES = [
  [43, 'Duet Sports CEM 25 de Setembre', "Carrer d'Inventor Edison, s/n, 08191 Rubí", 4, 'outdoor', 'https://www.duinclub.com/ca/club/gimnas-duin-25-de-setembre/', '935 17 09 07', 'duinclub.com (ara DUIN 25 de Setembre)'],
  [42, 'Elite Padel & Fitness', 'Avinguda Can Rosés, 6, 08191 Rubí', 7, 'outdoor', 'https://elitepadelfitness.com/', '642 35 82 35', 'elitepadelfitness.com'],
  [40, 'Pàdel Indoor Rubí', 'Av. de la Llana, 109, 08191 Rubí', 7, 'indoor', 'https://www.padelindoorrubi.com/', '935 87 34 74', 'padelindoorrubi.com/Pages/9-CENTRO (6 dobles + 1 individual)'],
  [44, 'Sportenis Rubí', 'Carrer de la Pineda, 22-32, 08191 Rubí', 4, 'outdoor', 'https://www.sportenis.cat/', '93 699 28 90', 'sportenis.cat/ca/instalaciones'],
  [108, 'Winner Padel Rubí', 'Carrer Luxemburg, 7, 08191 Rubí', null, 'indoor', 'https://www.winnerpadel.es/', '660 768 869', 'winnerpadel.es (pistes en conflicte 5/6: buit)'],
];

export function sembraClubsRubi20261230(db) {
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
