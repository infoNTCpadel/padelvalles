// Sembra idempotent del torneig candidat del dilluns 2026-12-21:
// 1r Open Regipadeltour 2027 (Air Club Padel, Barberà del Vallès,
// 25–31 gen 2027). Font: Radar del Pádel (fitxa de l'organitzador,
// Regi Events), contrastada amb Padelia.
//
// En estat 'pending' perquè l'admin el revisi i aprovi (o rebutgi) des
// d'Administració → Tornejos. La inscripció és externa: la gestiona
// l'organitzador (enllaç a Xporty des de la fitxa font).
//
// Idempotent: si el torneig (per nom exacte) ja existeix, no es duplica.
// Es pot executar en cada arrencada sense efectes secundaris.
//
// Termini: la font indica tancament d'inscripció el 18 de gener de 2027
// a les 23.00 h; `registration_deadline` = '2027-01-18 23:00'.
// Preu: 35 € per jugador (50 € per dues categories, segons la font).
const TORNEJOS = [
  {
    nom: '1r Open Regipadeltour 2027',
    club: 'Air Club Padel',
    inici: '2027-01-25',
    fi: '2027-01-31',
    preu: '35 €',
    via: 'Inscripció externa (organitza Regi Events) fins al 18 de gener de 2027 a les 23.00 h; 50 € per dues categories',
    url: 'https://radardelpadel.es/torneo/1-open-regipadeltour-air-club-padel-barbera-ene-2027',
    tipus: 'open',
    deadline: '2027-01-18 23:00',
    descripcio:
      'Primer open del circuit Regipadeltour 2027, del 25 al 31 de gener ' +
      'de 2027 a l\u2019Air Club Padel de Barberà del Vallès (Carrer de ' +
      'Marconi 35-43). Torneig setmanal de dilluns a diumenge, amb ' +
      'partits complets i quadre de consolació. Categories: 1a, 2a, 3a ' +
      'i 4a masculina i femenina, i 2a i 3a mixta. Inscripció: 35 € per ' +
      'jugador (50 € per dues categories), amb welcome pack, fruita, ' +
      'aigua i fisio durant el torneig; tancament el 18 de gener a les ' +
      '23.00 h. Premis per a campions i finalistes del quadre principal ' +
      'i de consolació, i sorteig presencial el diumenge després de les ' +
      'finals.',
    categories: [
      ['M', '1a'], ['M', '2a'], ['M', '3a'], ['M', '4a'],
      ['F', '1a'], ['F', '2a'], ['F', '3a'], ['F', '4a'],
      ['X', '2a'], ['X', '3a'],
    ],
  },
];

export function sembraCandidats20261221(db) {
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
