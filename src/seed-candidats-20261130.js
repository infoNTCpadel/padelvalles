// Sembra idempotent dels 3 tornejos candidats del dilluns 2026-11-30:
// 1) 9è Torneig Padelxlamarato (Air Club Padel, Barberà del Vallès, 11–13 des).
//    Font: fitxa Xporty + llistat d'activitats de La Marató 3Cat.
// 2) Torneig de Pàdel La Marató 35 (Club Tennis Castellar, Castellar del Vallès, 13 des).
//    Font: cartell publicat per @ctenniscastellar a Instagram el 2026-11-12.
// 3) Torneo PADELATOR – Homenatge Oriol Barulls «carpe diem»
//    (Barberà Padel Indoor, Barberà del Vallès, 19 des).
//    Font: cartell publicat per @padelator.padel a Instagram l'1-nov + worldpadelpoint.
//
// En estat 'pending' perquè l'admin els revisi i aprovi (o rebutgi) des
// d'Administració → Tornejos. La inscripció és externa: la gestiona el club
// o l'organitzador.
//
// Idempotent: si el torneig (per nom exacte) ja existeix, no es duplica.
// Es pot executar en cada arrencada sense efectes secundaris.
//
// Nota sobre els terminis: el cartell de Castellar i el de Padelator només
// donen el dia de tancament, sense hora; s'hi posa 23:59 d'aquell dia.
const TORNEJOS = [
  {
    nom: '9è Torneig Padelxlamarato',
    club: 'Air Club Padel',
    inici: '2026-12-11',
    fi: '2026-12-13',
    preu: '28 € per jugador (46 € dues categories; 15 € júnior)',
    via: 'Inscripció a Xporty (enllaç a la fitxa)',
    url: 'https://www.xporty.com/tournaments/9872518-9e-torneig-padelxlamarato/registration',
    tipus: 'open',
    deadline: '2026-12-04T23:55',
    descripcio:
      '9è Torneig de Pàdel x La Marató de TV3 a l\u2019Air Club Padel de Barberà ' +
      'del Vallès: divendres 11 de desembre (21:00–23:30) fase de grups de la ' +
      'categoria mixta; dissabte 12 (10:00–23:30) fase de grups de la resta de ' +
      'categories; diumenge 13 (10:00–18:00) fase eliminatòria. 5 categories: ' +
      'femenina, masculina, mixta, júnior i adaptat/inclusiu. Fase de grups + ' +
      'eliminatòria, mínim 3 partits de 30 minuts. Donatiu d\u2019inscripció a ' +
      'benefici de La Marató de TV3 (35a edició, malalties neurodegeneratives ' +
      'i neuromusculars). Welcome pack, sorteig de premis i village.',
    categories: [['M', ''], ['F', ''], ['X', '']],
  },
  {
    nom: 'Torneig de Pàdel La Marató 35',
    club: 'Club de Tennis Castellar del Vallès',
    inici: '2026-12-13',
    fi: '2026-12-13',
    preu: '10 € per jugador',
    via: 'Inscripció mitjançant el codi QR del cartell (Instagram @ctenniscastellar)',
    url: 'https://www.instagram.com/p/Dfox5-QqHui/',
    tipus: 'open',
    deadline: '2026-12-06T23:59',
    descripcio:
      'Torneig de pàdel solidari del Club Tennis Castellar i l\u2019Ajuntament de ' +
      'Castellar del Vallès dins de La Marató 35 de 3Cat (malalties ' +
      'neurodegeneratives i neuromusculars). Diumenge 13 de desembre al Club ' +
      'Tennis Castellar. Categories masculina i femenina, mínim 3 partits per ' +
      'participant i sorteig de premis. Places limitades.',
    categories: [['M', ''], ['F', '']],
  },
  {
    nom: 'Torneo PADELATOR – Homenatge Oriol Barulls «carpe diem»',
    club: 'Barberà Padel Indoor',
    inici: '2026-12-19',
    fi: '2026-12-19',
    preu: '27 € per persona',
    via: 'Inscripció a www.padelator.com o per WhatsApp (Jose 651 135 884 / Cris 678 690 788)',
    url: 'https://www.padelator.com',
    tipus: 'open',
    deadline: '2026-12-14T23:59',
    descripcio:
      'Torneo de Navidad PADELATOR, homenaje a Oriol Barulls «carpe diem», el ' +
      'dissabte 19 de desembre de 10:00 a 22:00 a Barberà Padel Indoor ' +
      '(Barberà del Vallès). Mínim 3 partits i welcome pack inclòs; fruita ' +
      'durant el torneig, trobada de pernil i cervesa, i sorteig final amb ' +
      'una pala Padelator. Categories: masculina 1a/2a/3a, femenina 2a/3a/4a ' +
      'i mixta 2a/3a/4a.',
    categories: [
      ['M', '1a'], ['M', '2a'], ['M', '3a'],
      ['F', '2a'], ['F', '3a'], ['F', '4a'],
      ['X', '2a'], ['X', '3a'], ['X', '4a'],
    ],
  },
];

export function sembraCandidats20261130(db) {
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
