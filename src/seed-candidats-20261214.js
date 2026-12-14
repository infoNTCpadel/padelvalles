// Sembra idempotent dels tornejos candidats del dilluns 2026-12-14:
// Magna Christmas 2026 (Magna Padel Club, Cerdanyola del Vallès, 19–20 des),
// Open NACEX Nadal (Barberà Padel Indoor, 20 des) i Open Express Aurial
// Augusta (Augusta Padel by Marta Marrero, Sant Cugat del Vallès, 16 gen 2027).
// Fonts: Padelia (fitxes agregades de les plataformes d'inscripció) i, per
// a l'Open NACEX, el blog de NACEX (organitza Elit Sports).
//
// En estat 'pending' perquè l'admin els revisi i aprovi (o rebutgi) des
// d'Administració → Tornejos. La inscripció és externa: la gestionen els
// clubs/organitzadors. Es creen els clubs que falten.
//
// Idempotent: si el club o el torneig (per nom exacte) ja existeixen, no es
// dupliquen. Es pot executar en cada arrencada sense efectes secundaris.
//
// Nota sobre els terminis: cap de les fonts indica la data de tancament
// d'inscripció; `registration_deadline` queda buit perquè l'admin el
// completi si el confirma amb l'organitzador. Els preus són els de les
// fitxes (15 €, 20 € i 23 €), sense especificar per jugador o per parella.
const CLUBS_NOUS = [
  { name: 'Magna Padel Club', town: 'Cerdanyola del Vallès', comarca: 'occidental', address: '' },
  {
    name: 'Augusta Padel by Marta Marrero',
    town: 'Sant Cugat del Vallès',
    comarca: 'occidental',
    address: 'Av. de la Guinardera 11-13, Sant Cugat del Vallès',
  },
];

const TORNEJOS = [
  {
    nom: 'Magna Christmas 2026',
    club: 'Magna Padel Club',
    inici: '2026-12-19',
    fi: '2026-12-20',
    preu: '15 €',
    via: 'Inscripció externa a través del club (termini no consta a la font)',
    url: 'https://padelia.ai/torneos-padel/nivel-3a-barcelona',
    tipus: 'open',
    deadline: '',
    descripcio:
      'Torneig de Nadal del Magna Padel Club de Cerdanyola del Vallès, ' +
      'el 19 i 20 de desembre de 2026. Categories: masculina i femenina ' +
      'Premium, 2a-3a i 4a-iniciació, i mixta 1a-2a i 3a-4a. Inscripció: 15 €.',
    categories: [
      ['M', 'Premium'], ['M', '2a-3a'], ['M', '4a-Iniciació'],
      ['F', 'Premium'], ['F', '2a-3a'], ['F', '4a-Iniciació'],
      ['X', '1a-2a'], ['X', '3a-4a'],
    ],
  },
  {
    nom: 'Open NACEX Nadal',
    club: 'Barberà Padel Indoor',
    inici: '2026-12-20',
    fi: '2026-12-20',
    preu: '20 €',
    via: 'Inscripció externa (organitza Elit Sports); més informació: marketing@nacex.com (termini no consta a la font)',
    url: 'https://blog.nacex.es/2026/llega-una-nueva-edicion-navidena-del-open-nacex/',
    tipus: 'open',
    deadline: '',
    descripcio:
      'Edició nadalenca de l\u2019Open NACEX, organitzada per Elit Sports, ' +
      'el diumenge 20 de desembre de 2026 a Barberà Padel Indoor ' +
      '(Barberà del Vallès). Categories masculina, femenina i mixta, ' +
      'amb welcome bag, sorteigs i premis. Inscripció: 20 €.',
    categories: [['M', ''], ['F', ''], ['X', '']],
  },
  {
    nom: 'Open Express Aurial Augusta',
    club: 'Augusta Padel by Marta Marrero',
    inici: '2027-01-16',
    fi: '2027-01-16',
    preu: '23 €',
    via: 'Inscripció externa a través del club (termini no consta a la font)',
    url: 'https://padelia.ai/torneos-padel/nivel-3a-barcelona',
    tipus: 'open',
    deadline: '',
    descripcio:
      'Torneig express d\u2019un dia a l\u2019Augusta Padel by Marta Marrero ' +
      'de Sant Cugat del Vallès, el dissabte 16 de gener de 2027. ' +
      'Categories: 2a, 3a i 4a masculina i femenina, i 2a i 3a mixta. ' +
      'Inscripció: 23 €.',
    categories: [
      ['M', '2a'], ['M', '3a'], ['M', '4a'],
      ['F', '2a'], ['F', '3a'], ['F', '4a'],
      ['X', '2a'], ['X', '3a'],
    ],
  },
];

export function sembraCandidats20261214(db) {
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
