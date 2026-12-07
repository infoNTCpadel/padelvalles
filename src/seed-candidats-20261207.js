// Sembra idempotent del torneig candidat del dilluns 2026-12-07:
// Torneig de Pàdel del Pernil – La Marató (Club Egara Sport, Terrassa, 19 des).
// Font: pàgina de l'esdeveniment a egara.es + cartell (preu, categories,
// tancament d'inscripció 16 des i contacte).
//
// En estat 'pending' perquè l'admin el revisi i aprovi (o rebutgi) des
// d'Administració → Tornejos. La inscripció és externa: la gestiona el club.
//
// Idempotent: si el torneig (per nom exacte) ja existeix, no es duplica.
// Es pot executar en cada arrencada sense efectes secundaris.
//
// Nota sobre el termini: el cartell només dona el dia de tancament, sense
// hora; s'hi posa 23:59 d'aquell dia. El preu del cartell és «20 €» sense
// especificar per jugador o per parella; es deixa tal qual.
const TORNEJOS = [
  {
    nom: 'Torneig de Pàdel del Pernil – La Marató',
    club: 'Club Egara Sport',
    inici: '2026-12-19',
    fi: '2026-12-19',
    preu: '20 €',
    via: 'Inscripció a l\u2019oficina virtual del Club Egara (fins al 16 de desembre); contacte: padel@egara.es (Cristhian Gonzalez)',
    url: 'https://egara.es/event/torneig-de-padel-del-pernil-la-marato/',
    tipus: 'open',
    deadline: '2026-12-16T23:59',
    descripcio:
      'Torneig de pàdel solidari del Club Egara de Terrassa en col·laboració ' +
      'amb La Marató de TV3: dissabte 19 de desembre de 9.00 a 18.00 h. ' +
      'Categories: segona i tercera femenina, segona i tercera masculina. ' +
      'La parella guanyadora s\u2019endú un pernil i els finalistes, una ' +
      'ampolla de vi. Inscripció: 20 €.',
    categories: [
      ['F', '2a'], ['F', '3a'],
      ['M', '2a'], ['M', '3a'],
    ],
  },
];

export function sembraCandidats20261207(db) {
  const trobaClub = db.prepare('SELECT id FROM clubs WHERE name = ?');
  const existeixTorneig = db.prepare('SELECT id FROM tournaments WHERE name = ?');
  const creaTorneig = db.prepare(
    `INSERT INTO tournaments
      (club_id, name, starts_at, ends_at, price_text, registration_info, registration_url,
       registration_mode, registration_deadline, unregister_hours, tipus, mostra_inscrits,
       description, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'externa', ?, 48, ?, 1, ?, 'pending', NULL)`
  );
  const creaCategoria = db.prepare(
    'INSERT INTO tournament_categories (tournament_id, modality, level, max_pairs) VALUES (?, ?, ?, NULL)'
  );

  for (const t of TORNEJOS) {
    if (existeixTorneig.get(t.nom)) continue;
    const club = trobaClub.get(t.club);
    if (!club) continue; // sense club no es crea res
    const r = creaTorneig.run(
      club.id, t.nom, t.inici, t.fi, t.preu, t.via, t.url,
      t.deadline, t.tipus, t.descripcio
    );
    for (const [modalitat, nivell] of t.categories) {
      creaCategoria.run(r.lastInsertRowid, modalitat, nivell);
    }
  }
}
