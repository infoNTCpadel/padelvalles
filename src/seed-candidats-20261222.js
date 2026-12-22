// Sembra idempotent dels tornejos candidats del calendari FCP 2027
// (dimarts 2026-12-22, a petició de Mathius): tornejos federats del
// Vallès Occidental i Oriental entre gener i març de 2027 publicats al
// calendari de la Federació Catalana de Pàdel.
//
// Font: https://fcpadel.cat/competicio/calendari/llistat (calendari
// general 2027). El calendari FCP només indica dates, nom del torneig,
// club, categoria i delegació: no hi consten preu, termini
// d'inscripció ni categories detallades, i per això `price_text` i
// `registration_deadline` queden buits perquè l'admin els completi si
// els confirma. Les categories sembrades són genèriques (masculina i
// femenina).
//
// Exclosos: campionats per equips (no són tornejos oberts) i tornejos
// fora del Vallès. En estat 'pending' perquè l'admin els revisi i
// aprovi (o rebutgi) des d'Administració → Tornejos. La inscripció és
// externa: la gestiona la FCP. Es creen els clubs que falten.
//
// Idempotent: si el club o el torneig (per nom exacte) ja existeixen,
// no es dupliquen. Es pot executar en cada arrencada sense efectes
// secundaris.
const CLUBS_NOUS = [
  { name: 'Life Pàdel Terrassa', town: 'Terrassa', comarca: 'occidental', address: '' },
  { name: 'Winner Padel Rubí', town: 'Rubí', comarca: 'occidental', address: '' },
  { name: 'Barberà Padel Indoor', town: 'Barberà del Vallès', comarca: 'occidental', address: '' },
  {
    name: 'Catalunya Padel Club',
    town: 'Santa Perpètua de Mogoda',
    comarca: 'occidental',
    address: 'Passeig de la Florida 39, Santa Perpètua de Mogoda',
  },
  { name: 'La Garriga Padel Indoor', town: 'La Garriga', comarca: 'oriental', address: '' },
  { name: 'Padel7 Terrassa', town: 'Terrassa', comarca: 'occidental', address: '' },
];

const VIA =
  'Inscripció externa a través de la Federació Catalana de Pàdel ' +
  '(preu i termini no consten al calendari FCP)';
const URL_FCP = 'https://fcpadel.cat/competicio/calendari/llistat';

const TORNEJOS = [
  {
    nom: 'Open Head Life Pàdel Terrassa',
    club: 'Life Pàdel Terrassa',
    inici: '2027-01-10',
    fi: '2027-01-17',
    descripcio:
      'Torneig federat Open Head del circuit de la Federació Catalana ' +
      'de Pàdel, del 10 al 17 de gener de 2027 al Life Pàdel Terrassa ' +
      '(Terrassa). Inscripció a través de la FCP.',
  },
  {
    nom: 'Open Head Winner Padel Rubí',
    club: 'Winner Padel Rubí',
    inici: '2027-01-17',
    fi: '2027-01-24',
    descripcio:
      'Torneig federat Open Head del circuit de la Federació Catalana ' +
      'de Pàdel, del 17 al 24 de gener de 2027 al Winner Padel Rubí ' +
      '(Rubí). Inscripció a través de la FCP.',
  },
  {
    nom: 'I Slam Barberà Padel Indoor',
    club: 'Barberà Padel Indoor',
    inici: '2027-01-24',
    fi: '2027-01-31',
    descripcio:
      'I Slam absolut del circuit de la Federació Catalana de Pàdel, ' +
      'del 24 al 31 de gener de 2027 a Barberà Padel Indoor (Barberà ' +
      'del Vallès). Inscripció a través de la FCP.',
  },
  {
    nom: 'Super Gran Slam Menors Catalunya Padel Club',
    club: 'Catalunya Padel Club',
    inici: '2027-02-26',
    fi: '2027-03-14',
    descripcio:
      'Super Gran Slam de menors del circuit de la Federació Catalana ' +
      'de Pàdel, del 26 de febrer al 14 de març de 2027 al Catalunya ' +
      'Padel Club (Santa Perpètua de Mogoda). Inscripció a través de ' +
      'la FCP.',
  },
  {
    nom: 'Open Head La Garriga Padel Indoor',
    club: 'La Garriga Padel Indoor',
    inici: '2027-02-28',
    fi: '2027-03-07',
    descripcio:
      'Torneig federat Open Head del circuit de la Federació Catalana ' +
      'de Pàdel, del 28 de febrer al 7 de març de 2027 a La Garriga ' +
      'Padel Indoor (La Garriga). Inscripció a través de la FCP.',
  },
  {
    nom: 'Open Head Padel7 Terrassa',
    club: 'Padel7 Terrassa',
    inici: '2027-03-07',
    fi: '2027-03-14',
    descripcio:
      'Torneig federat Open Head del circuit de la Federació Catalana ' +
      'de Pàdel, del 7 al 14 de març de 2027 al Padel7 Terrassa ' +
      '(Terrassa). Inscripció a través de la FCP.',
  },
];

export function sembraCandidats20261222(db) {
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
      club.id, t.nom, t.inici, t.fi, '', VIA, URL_FCP,
      '', 'federat', t.descripcio
    );
    for (const modalitat of ['M', 'F']) {
      creaCategoria.run(r.lastInsertRowid, modalitat, '');
    }
  }
}
