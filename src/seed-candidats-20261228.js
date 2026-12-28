// Sembra idempotent del torneig candidat del dilluns 2026-12-28:
// Torneig Pares i Fills Can Prat (Can Prat Pàdel Club, Mollet del
// Vallès, 2 gen 2027). Font: Radar del Pádel (pàgina de Mollet del
// Vallès, https://radardelpadel.es/torneos/mollet-del-valles).
//
// En estat 'pending' perquè l'admin el revisi i aprovi (o rebutgi) des
// d'Administració → Tornejos. La inscripció és externa: formulari a la
// web del club; informació al 93 199 19 19.
//
// Idempotent: si el club o el torneig (per nom exacte) ja existeixen, no
// es dupliquen. Es pot executar en cada arrencada sense efectes
// secundaris. Es crea el club si falta.
//
// Termini: la font no indica la data de tancament d'inscripció;
// `registration_deadline` queda buit perquè l'admin el completi si el
// confirma amb el club. Preu: 15 € per persona (10 € alumnes de
// l'escola).
const CLUBS_NOUS = [
  {
    name: 'Can Prat Pàdel Club',
    town: 'Mollet del Vallès',
    comarca: 'oriental',
    address: 'Avinguda de Can Prat 16, Mollet del Vallès',
  },
];

const TORNEJOS = [
  {
    nom: 'Torneig Pares i Fills Can Prat',
    club: 'Can Prat Pàdel Club',
    inici: '2027-01-02',
    fi: '2027-01-02',
    preu: '15 €',
    via: 'Inscripció externa amb el formulari de la web del club; informació: 93 199 19 19 (termini no consta a la font)',
    url: 'https://radardelpadel.es/torneos/mollet-del-valles',
    tipus: 'open',
    deadline: '',
    descripcio:
      'Torneig en família al Can Prat Pàdel Club de Mollet del Vallès ' +
      '(Avinguda de Can Prat 16), el dissabte 2 de gener de 2027 a les ' +
      '11.00 h. Parelles de pare o mare amb fill o filla (edat mínima, ' +
      '8 anys): 3 partits de 30 minuts, per nivells segons l’edat, i ' +
      'fase final per als millors classificats. Categories: adults, ' +
      'Sub17, Sub13 i Sub10. Inscripció: 15 € per persona (10 € per ' +
      'als alumnes de l’escola), amb el formulari de la web del club; ' +
      'informació al 93 199 19 19.',
    categories: [
      ['X', 'Adults'], ['X', 'Sub17'], ['X', 'Sub13'], ['X', 'Sub10'],
    ],
  },
];

export function sembraCandidats20261228(db) {
  const trobaClub = db.prepare('SELECT id FROM clubs WHERE name = ?');
  const creaClub = db.prepare(
    'INSERT INTO clubs (name, town, comarca, address, verified) VALUES (?, ?, ?, ?, 1)'
  );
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

  for (const c of CLUBS_NOUS) {
    if (!trobaClub.get(c.name)) {
      creaClub.run(c.name, c.town, c.comarca, c.address);
    }
  }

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
