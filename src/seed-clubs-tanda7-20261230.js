// SEO bloc 2, tanda 7 (Vallès Oriental, 2026-12-30): dades publiques
// verificades amb font. Només omple camps buits. Exclòs (decisió de
// Mathius): 110 La Garriga Padel Indoor (no localitzat, probable obsolet).
const DADES = [
  [102, 'NTB Nou Tenis Belulla', 'Carrer Rupit, 17-19, 08420 Canovelles', null, 'outdoor', 'https://www.noubelulla.com/', '672 497 702', 'noubelulla.com (pistes en conflicte 7/8: buit)'],
  [76, 'Crack Sports Club', 'Turó Bruguet, 2, La Torreta, Granollers', 4, 'outdoor', 'https://cracksportsclub.com/', '93 879 69 15', 'cracksportsclub.com'],
  [74, 'Pàdel Indoor Granollers', 'Av. de Sant Julià, 201, 08403 Granollers', 10, 'indoor', 'https://www.padelindoorgranollers.com/', '93 861 81 92', 'padelindoorgranollers.com'],
  [75, 'Tennis Pàdel Granollers', 'Carrer del Camp de les Moreres, 23, 08401 Granollers', null, '', 'https://tpgranollers.cat/', '626 23 71 32', 'granollers.cat (1 pista jugable de 3: buit)'],
  [94, "L'Esportiu de Llinars", 'Av. Pau Casals, 281-283, 08450 Llinars del Vallès', 4, 'outdoor', 'https://claror.cat/club/lesportiu-de-llinars', '93 841 15 90', 'claror.cat'],
  [85, "Pàdel Aliança", "Carrer l'Aliança, 17, 08186 Lliçà d'Amunt", 2, '', 'https://padelalianca.com/', '93 841 90 74', 'padelalianca.com (tipus en conflicte: buit)'],
  [86, 'Club Tennis i Pàdel Serra Esport', "Carrer de Josep Llimona, 51, 08186 Lliçà d'Amunt", null, 'outdoor', '', '', 'padelink.cat/clubs/329 (pistes en conflicte: buit)'],
  [77, 'Can Prat Pàdel Club', 'Avinguda de Can Prat, 16, 08100 Mollet del Vallès', 12, 'mixt', 'https://www.canpratpadelclub.cat/', '931 99 19 19', 'canpratpadelclub.cat'],
  [78, 'Club Tennis Mollet – El Calderí', 'Camí Antic Calderí, s/n, 08100 Mollet del Vallès', 8, 'outdoor', 'https://ctmollet.com/', '935 70 67 58', 'ctmollet.com'],
  [81, 'Pàdel Montmeló', 'Carrer Folch i Torres, s/n, 08160 Montmeló', 5, 'outdoor', 'http://www.padelmontmelo.com/', '674 209 257', 'padelmontmelo.com'],
  [79, 'Pàdel Parets', 'Avinguda de Catalunya, 74, 08150 Parets del Vallès', 3, 'outdoor', 'http://padelparets.cat/', '', 'padelparets.cat (telèfon en conflicte: buit)'],
  [95, 'Alfou Pàdel Club', "Avinguda de Cardedeu, 2, 08459 Sant Julià d'Alfou, Sant Antoni de Vilamajor", 8, 'outdoor', 'https://alfoupadelclub.com/', '686 097 563', 'matchi.se/facilities/alfoupadelclub'],
  [92, 'Club Pàdel Fontmartina', 'Passeig de les Escoles, s/n, 08460 Santa Maria de Palautordera', 4, '', 'https://padelitennis.cat/', '938 482 184', 'smpalautordera.cat (tipus no consta: buit)'],
  [89, 'Club Tennis i Pàdel Can Juli', 'Carrer Lleida, 9-11, 08187 Santa Eulàlia de Ronçana', 4, 'outdoor', 'http://www.ctpcanjuli.com/', '938 448 201', 'ctpcanjuli.com'],
  [90, 'Padel Pinedes', 'Carrer Joan I, 1, 08187 Santa Eulàlia de Ronçana', 3, 'outdoor', '', '', 'playtomic.com/clubs/pinedes-del-castellet'],
  [100, 'VIP Padel Vilanova', 'Camí de Vilassar, s/n, Barri Can Rabassa, 08410 Vilanova del Vallès', 10, 'indoor', 'https://www.vippadelvilanova.com/', '93 639 48 26', 'vippadelvilanova.com'],
  [91, 'City Sports', "Passatge del Club, 10, 08480 l'Ametlla del Vallès", 8, 'outdoor', 'https://www.citysports.cat/', '619 220 235', 'citysports.cat/contacte'],
  [83, 'Club Tennis Els Gorchs', 'Av. dels Gorcs, 20, Llerona, 08520 les Franqueses del Vallès', 8, '', 'https://www.elsgorchs.com/', '93 846 38 54', 'elsgorchs.com/padel (tipus en conflicte: buit)'],
  [82, 'Nou Pàdel Les Franqueses', 'Camí antic de Vic, 15, 08520 les Franqueses del Vallès', 14, 'mixt', 'https://noupadellesfranqueses.com/', '662 112 762', 'noupadellesfranqueses.com (13 dobles + 1 individual)'],
];

export function sembraClubsTanda7_20261230(db) {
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
