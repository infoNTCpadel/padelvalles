// SEO bloc 2, tanda 1 (Terrassa, 2026-12-30): dades publiques verificades amb
// font per club. Només omple camps buits: mai sobreescriu el que ja hi hagi
// (el club reclamat o l'admin manen). Idempotent: es pot executar a cada
// arrencada. Duplicats exclosos a posta (decisió de Mathius): 111 Padel7
// (=19), 18 Aurial (=107 Life), 22 Can Roca (probable =104 CDO) i 28 Tao-Do
// (avui no consta que tingui pàdel).
const DADES = [
  // [id, nom esperat, adreça, pistes, indoor, web, telèfon, font]
  [17, 'Atlètic Terrassa Hockey Club', 'Ctra. de Castellar, 628, 08227 Terrassa', 10, 'outdoor', 'https://athc.cat/installacions/', '93 787 03 51', 'athc.cat/installacions'],
  [104, 'CDO Terrassa', 'Carrer dels Jocs Olímpics, 17, 08225 Terrassa', 10, 'outdoor', 'https://cdo-fitness.com/ca/club/cdo-terrassa/', '930 88 78 49', 'cdo-fitness.com'],
  [16, 'Club Egara Sport', 'Carrer Jacint Badiella, 5, 08225 Terrassa', 10, 'outdoor', 'https://egara.es/seccio-padel/', '93 735 27 09', 'egara.es/seccio-padel'],
  [15, 'Club Natació Terrassa', "Avinguda de l'Abat Marcet, s/n, 08225 Terrassa", null, 'outdoor', 'https://clubnatacioterrassa.cat/', '93 735 26 26', 'clubnatacioterrassa.cat (pistes en conflicte 9/10: buit)'],
  [25, 'Club de Tennis Les Fonts', 'Av. Mossèn Perramon, 1, 08228 Les Fonts de Terrassa', null, 'outdoor', 'http://www.clubtennislesfonts.com/', '93 785 09 38', 'clubtennislesfonts.com (pistes en conflicte: buit)'],
  [20, 'FCV Padel Indoor Terrassa', 'Carretera de Rubí, 288, 08228 Terrassa', 7, 'indoor', 'http://www.fcvpadel.com/', '638 376 334', 'fcvpadel.com'],
  [107, 'Life Pàdel Terrassa', 'Carrer de Finisterre, 13B, 08223 Terrassa', 8, 'indoor', '', '622 50 98 37', 'playtomic.com/clubs/aurial-indoor-padel-terrassa (ex Aurial)'],
  [19, 'Padel 7 Terrassa', "Carrer d'Almeria, 50, 08226 Terrassa", 7, 'indoor', 'https://padel7santmarti.com/Pages/25-INFO_PADEL_7_TERRASSA', '937 798 370', 'padel7santmarti.com'],
  [29, 'Q Sport Parc Vallès', 'CC Parc Vallès, Carrer de Colom, s/n, 08223 Terrassa', 3, 'outdoor', 'https://www.qsportparcvalles.cat/', '931 19 05 66', 'qsportparcvalles.cat'],
  [26, 'Real Club de Golf El Prat', 'Plans de Bonvilar, 17, 08227 Terrassa', 2, 'outdoor', 'https://www.realclubdegolfelprat.com/', '937 281 000', 'realclubdegolfelprat.com'],
  [24, 'Smartfit Terrassa', 'Av. del Vallès, 139, 08223 Terrassa', 3, 'outdoor', '', '', 'playtomic.com/clubs/smartfit-terrasa-manager (ara VivaGym; telèfon no confirmat: buit)'],
  [27, 'Unión Deportiva San Lorenzo', 'Carrer Castellsapera, s/n, 08227 Terrassa', 1, 'outdoor', '', '', 'padel.dog/venue/840685'],
  [21, 'VIP Padel Terrassa', "Carrer de l'Ebre, 7, 08223 Terrassa", 1, 'indoor', 'https://www.vippadelterrassa.es/', '690 34 08 30', 'vippadelterrassa.es'],
];

export function sembraClubsTerrassa20261230(db) {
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
