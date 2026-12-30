// SEO bloc 2, tanda 2 (Sabadell, 2026-12-30): dades publiques verificades amb
// font per club. Només omple camps buits. Duplicats exclosos (decisió de
// Mathius): 1 Club Padel Sabadell (=2 Enjoy, marca actual) i 8 Club Natació
// Sabadell genèric (=9 Can Llong). Kanbe: 7 pistes outdoor confirmat per
// Mathius el 2026-12-30.
const DADES = [
  [14, 'Aurial Indoor Padel Sabadell', 'Carrer de Costa i Deu, 17, 08192 Sabadell', 10, 'indoor', 'https://www.indoorpadelsabadell.com/', '663 846 963', 'indoorpadelsabadell.com (10 a la nau principal; la nau 2 és la fitxa 12)'],
  [10, 'Basic Factory Sabadell', 'Carrer de Fray Luis de León, 179, 08203 Sabadell', 8, 'indoor', 'http://basicfactorysabadell.com/', '931 43 86 83', 'basicfactorysabadell.com'],
  [11, 'Cercle Sabadellès 1856', 'Carretera de Bellaterra, km 5,10, 08205 Sabadell', 10, '', 'https://cerclesabadelles.cat/', '93 721 51 54', 'cerclesabadelles.cat/es/secciones/padel (tipus no consta: buit)'],
  [9, 'Club Natació Sabadell Can Llong', 'Carrer Budapest, 1, 08206 Sabadell', 11, 'mixt', 'https://nataciosabadell.es/', '93 713 64 64', 'nataciosabadell.es (7 exteriors + 4 cobertes)'],
  [6, 'Club Tennis Sabadell', 'Prat de la Riba, 91, 08206 Sabadell', 15, 'outdoor', 'https://cts.cat/', '937 26 45 00', 'cts.cat + Ajuntament'],
  [2, 'Enjoy Padel Sabadell', 'Carrer de Calassanç Duran, 131, 08203 Sabadell', 9, 'indoor', 'https://enjoypadelsabadell.com/', '639 32 26 50', 'enjoypadelsabadell.com'],
  [5, 'Padel1 Sabadell', 'Passeig de Can Feu, 56, 08205 Sabadell', 6, 'indoor', 'https://padel1.com/', '647 648 277', 'padel1.com'],
  [13, 'UFEC Sabadell – Piscines Joan Serra', 'Ronda de Bellesguard, 13, 08203 Sabadell', 4, 'outdoor', 'https://eurofitness.com/centres/eurofitness-sabadell-cem-piscines-joan-serra/', '937 12 23 68', 'eurofitness.com (ara Eurofitness Sabadell)'],
  [12, 'iPadel Vallés', 'Carrer de Narcís Monturiol, 4, 08192 Sant Quirze del Vallès', 6, 'indoor', '', '931 93 68 60', 'padelgo.es/padel/aurial-indoor-padel-sabadell-2 (ara Aurial Sabadell 2)'],
  [101, 'Kanbe Sport&Social', 'Avinguda de la Pau, 52, 08206 Sabadell', 7, 'outdoor', 'https://kanbesport.com/', '675 783 193', 'kanbesport.com + Mathius'],
];

export function sembraClubsSabadell20261230(db) {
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
