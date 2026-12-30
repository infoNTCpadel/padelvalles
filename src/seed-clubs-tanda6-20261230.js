// SEO bloc 2, tanda 6 (Vallès Occidental, pobles petits, 2026-12-30): dades
// publiques verificades amb font. Només omple camps buits. Exclosos
// (decisió de Mathius): 52 Pàdel Team (tancat, antecessor de 50), 72 Epic
// Matadepera (sense pàdel verificat), 64 Club Tennis Palau (=65) i
// 73 Catalunya Pàdel Club (=109).
const DADES = [
  [51, 'Air Club Padel', 'Carrer de Marconi, 35-43, 08210 Barberà del Vallès', 12, 'indoor', 'https://airclubpadel.com/', '620 08 07 19', 'padelfast.com'],
  [50, 'Barberà Padel Indoor', 'Ronda de Santa Maria, 146, 08210 Barberà del Vallès', 13, 'indoor', 'https://www.barberapadelindoor.com/', '608 989 023', 'barberapadelindoor.com/Pages/8-contacto'],
  [71, 'Club Deportiu Terrassa Hockey', 'Ctra. de Terrassa a Talamanca, km 5,6, 08230 Matadepera', 8, 'outdoor', 'https://cdterrassa.cat/', '93 787 05 02', 'cdterrassa.cat/installacions'],
  [65, 'Padel Club Palau', 'Camí de Santa Magdalena, s/n, 08184 Palau-solità i Plegamans', 9, 'outdoor', '', '668 540 737', 'playtomic.com/clubs/padel-club-palau'],
  [63, 'Pàdel Can Falguera', 'Carrer de la Guatlla, s/n, 08184 Palau-solità i Plegamans', 5, 'outdoor', '', '663 538 406', 'playtomic.com/clubs/padel-can-falguera'],
  [68, 'DiR Metasports Polinyà', 'Avinguda de Sentmenat, 24, 08213 Polinyà', 5, 'outdoor', 'https://www.dir.cat/es/gimnasios-barcelona/metasports-polinya', '937 132 375', 'dir.cat'],
  [67, 'Tempus Pàdel Club', 'Carrer del Pintor Pablo Picasso, 2, 08213 Polinyà', 6, 'outdoor', '', '662 310 308', 'playtomic.com/clubs/tempus-padel-club'],
  [49, 'Club Tennis Ripollet', 'Carrer de Magallanes, 26, 08291 Ripollet', null, '', 'https://clubtenisripollet.es/', '640 388 402', 'ripollet.cat (juga al Poliesportiu Municipal, sense pistes pròpies)'],
  [48, 'Club de Pàdel Ripollet', 'Avinguda del Riu Ripoll, 39-41, 08291 Ripollet', null, 'mixt', 'http://www.padelcpr.com/', '935 949 551', 'padelcpr.com (pistes en conflicte 14/16: buit)'],
  [69, 'Aurial Vila', 'B-120, parc. 144, Pol. Ind. Can Mir, 08232 Viladecavalls', 10, 'outdoor', 'https://www.vilapadel.es/', '938 296 130', 'vilapadel.es (antic Vila Padel)'],
  [70, 'Pàdel Casal Viladecavalls', 'Carrer Antoni Soler i Hospital, 2, 08232 Viladecavalls', 3, 'outdoor', 'https://casalfamiliar.com/', '672 378 277', 'playtomic.com/clubs/padel-casal-unplug (ara PTV Pàdel)'],
  [62, 'Club Tennis Pàdel Reixac (Club Pàdel Tennis MiR)', 'Carretera de Sant Adrià a la Roca, 8, 08110 Montcada i Reixac', null, 'outdoor', 'https://clubpadelmir.com/', '935 64 81 84', 'clubpadelmir.com (pistes en conflicte 8/10: buit)'],
  [96, 'Pàdel Club La Llagosta', 'Carrer de Girona, 1, 08120 la Llagosta', null, 'mixt', '', '683 614 672', 'padelfederacion.es (pistes en conflicte: buit)'],
  [109, 'Catalunya Padel Club', 'Passeig de la Florida, 39, 08130 Santa Perpètua de Mogoda', 10, 'mixt', 'https://www.catalunyapadelclub.com/', '676 864 881', 'catalunyapadelclub.com (7 cobertes + 3 exteriors)'],
];

export function sembraClubsTanda6_20261230(db) {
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
