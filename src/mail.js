// Enviament d'emails transaccionals via Brevo (https://www.brevo.com).
// Configuració al .env: BREVO_API_KEY, MAIL_FROM, APP_URL.
// Si BREVO_API_KEY no està definit, l'email s'escriu al log del servidor
// (mode desenvolupament): així l'app funciona igual amb o sense clau.

const BREVO_API_KEY = process.env.BREVO_API_KEY || '';
const MAIL_FROM = process.env.MAIL_FROM || 'hola@padelvalles.com';
const APP_URL = (process.env.APP_URL || 'https://padelvalles.com').replace(/\/$/, '');

export function verificationUrl(token) {
  return `${APP_URL}/verifica/${token}`;
}

export function resetUrl(token) {
  return `${APP_URL}/restableix/${token}`;
}

export async function sendVerificationEmail(email, nom, token) {
  const url = verificationUrl(token);
  if (!BREVO_API_KEY) {
    console.log(`[verificació] ${email}: ${url}`);
    return;
  }
  const htmlContent = `
    <p>Hola ${String(nom || '').replace(/</g, '&lt;')},</p>
    <p>Gràcies per registrar-te a <strong>PadelVallès</strong>. Fes clic a l'enllaç per verificar el teu compte:</p>
    <p><a href="${url}">${url}</a></p>
    <p>Si no has creat aquest compte, ignora aquest missatge.</p>`;
  try {
    const r = await fetch(`${BREVO_API_BASE}/v3/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: MAIL_FROM, name: 'PadelVallès' },
        to: [{ email, name: nom || '' }],
        subject: 'Verifica el teu compte de PadelVallès',
        htmlContent,
      }),
    });
    if (!r.ok) console.error('[brevo] no s’ha pogut enviar:', r.status, await r.text());
  } catch (e) {
    console.error('[brevo] error de connexió:', e.message);
  }
}

// --- Brevo: model de consentiment (TOTS els usuaris són contactes) ---
// Cada usuari registrat és un contacte de la llista 'padelvalles', amb
// l'atribut booleà BUTLLETI (true = consent el butlletí, false = no).
// Segments a Brevo (es creen AL DASHBOARD: CRM > Contactes > Segments):
//   «Consentits» (BUTLLETI és true) i «No consentits» (BUTLLETI és false).
// L'API v3 de Brevo NO permet crear segments (GET /contacts/segments només
// els llista): aquí només es comprova si ja hi són.
// Mai no s'esborra cap contacte ni es treu ningú de la llista: qui es dona
// de baixa del butlletí passa a BUTLLETI=false i segueix sent contacte.
// La llista es busca pel nom ('padelvalles'); es pot fixar l'ID amb BREVO_LIST_ID.
// BREVO_API_BASE només és per a proves (per defecte, l'API real de Brevo).
const BREVO_API_BASE = (process.env.BREVO_API_BASE || 'https://api.brevo.com').replace(/\/$/, '');
const ATRIBUT_BUTLLETI = 'BUTLLETI';

async function cridaBrevo(path, { method = 'GET', body } = {}) {
  const r = await fetch(`${BREVO_API_BASE}/v3${path}`, {
    method,
    headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let dades = null;
  try { dades = await r.json(); } catch { /* respostes buides */ }
  return { ok: r.ok, status: r.status, dades };
}

let llistaIdCache = null;
async function idLlistaBrevo() {
  if (process.env.BREVO_LIST_ID) return Number(process.env.BREVO_LIST_ID);
  if (llistaIdCache) return llistaIdCache;
  const r = await cridaBrevo('/contacts/lists?limit=50');
  if (!r.ok) throw new Error('llistes: HTTP ' + r.status);
  const llista = ((r.dades && r.dades.lists) || []).find(l => String(l.name || '').toLowerCase() === 'padelvalles');
  if (!llista) throw new Error('llista "padelvalles" no trobada a Brevo');
  llistaIdCache = llista.id;
  return llista.id;
}

// Crea l'atribut normal BUTLLETI (booleà) si encara no existeix a Brevo.
// Idempotent: un 400 («ja existeix») es tracta com a èxit. La promesa en
// curs es comparteix: dues verificacions simultànies no el creen dues vegades.
let atributAssegurat = false;
let atributPromesa = null;
export async function asseguraAtributButlleti() {
  if (!BREVO_API_KEY) { console.log('[brevo] sense clau: no es comprova l\u2019atribut BUTLLETI'); return false; }
  if (atributAssegurat) return true;
  if (!atributPromesa) atributPromesa = asseguraAtributButlletiReal().finally(() => { atributPromesa = null; });
  return atributPromesa;
}
async function asseguraAtributButlletiReal() {
  try {
    const llista = await cridaBrevo('/contacts/attributes');
    const atributs = (llista.dades && (llista.dades.attributes || llista.dades)) || [];
    const noms = (Array.isArray(atributs) ? atributs : []).map(a => String(a.name || '').toUpperCase());
    if (noms.includes(ATRIBUT_BUTLLETI)) { atributAssegurat = true; return true; }
    const crea = await cridaBrevo(`/contacts/attributes/normal/${ATRIBUT_BUTLLETI}`, {
      method: 'POST', body: { type: 'boolean' },
    });
    if (crea.ok || crea.status === 400) { // 400 = ja existeix
      atributAssegurat = true;
      console.log(`[brevo] atribut ${ATRIBUT_BUTLLETI} llest`);
      return true;
    }
    console.error('[brevo] no s\u2019ha pogut crear l\u2019atribut BUTLLETI:', crea.status, JSON.stringify(crea.dades));
    return false;
  } catch (e) {
    console.error('[brevo] error assegurant l\u2019atribut BUTLLETI:', e.message);
    return false;
  }
}

// Llista els segments que hi ha a Brevo (només lectura: l'API no en crea).
export async function llistaSegmentsBrevo() {
  if (!BREVO_API_KEY) return [];
  try {
    const r = await cridaBrevo('/contacts/segments');
    if (!r.ok) { console.error('[brevo] no s\u2019han pogut llistar els segments:', r.status); return []; }
    const segs = (r.dades && (r.dades.segments || r.dades)) || [];
    return (Array.isArray(segs) ? segs : []).map(s => ({ id: s.id, name: s.name }));
  } catch (e) {
    console.error('[brevo] error llistant segments:', e.message);
    return [];
  }
}

// Crea o actualitza el contacte a Brevo amb el seu consentiment actual
// (updateEnabled: true). Torna true si Brevo l'ha acceptat.
export async function sincronitzaContacteBrevo(email, nom, butlleti) {
  if (!BREVO_API_KEY) { console.log(`[brevo] sense clau: no es sincronitza ${email}`); return false; }
  try {
    await asseguraAtributButlleti();
    const listId = await idLlistaBrevo();
    const r = await cridaBrevo('/contacts', {
      method: 'POST',
      body: {
        email,
        attributes: { NOMBRE: nom || '', [ATRIBUT_BUTLLETI]: !!butlleti },
        listIds: [listId],
        updateEnabled: true,
      },
    });
    if (!r.ok) { console.error('[brevo] no s\u2019ha pogut sincronitzar el contacte:', r.status, JSON.stringify(r.dades)); return false; }
    console.log(`[brevo] ${email} sincronitzat (BUTLLETI=${!!butlleti})`);
    return true;
  } catch (e) {
    console.error('[brevo] error sincronitzant el contacte:', e.message);
    return false;
  }
}

// Alta al butlletí = BUTLLETI true (i membre de la llista). Compat amb
// les crides existents (guia, verificació d'admin).
export async function afegirALlistaBrevo(email, nom) {
  return sincronitzaContacteBrevo(email, nom, true);
}

// --- Fase 2: inscripcions ---

function esc(s) { return String(s || '').replace(/</g, '&lt;'); }

async function envia({ to, name, subject, tag, html }) {
  if (!BREVO_API_KEY) {
    console.log(`[${tag}] ${to}: ${subject}`);
    return false;
  }
  try {
    const r = await fetch(`${BREVO_API_BASE}/v3/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { email: MAIL_FROM, name: 'PadelVallès' },
        to: [{ email: to, name: name || '' }],
        subject,
        htmlContent: html,
      }),
    });
    if (!r.ok) {
      console.error('[brevo] no s’ha pogut enviar:', r.status, await r.text());
      return false;
    }
    return true;
  } catch (e) {
    console.error('[brevo] error de connexió:', e.message);
    return false;
  }
}

export function sendInvitacioParella(email, nom, quiConvid, torneigNom, categoria) {
  return envia({
    to: email, name: nom, tag: 'invitació',
    subject: `${quiConvid} et convida a jugar el torneig «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p><strong>${esc(quiConvid)}</strong> t'ha convidat a formar parella amb ell/a per al torneig
      <strong>${esc(torneigNom)}</strong> (${esc(categoria)}) a PadelVallès.</p>
      <p>Entra a <a href="${APP_URL}/elmeucompte">El meu compte</a> per acceptar o rebutjar la invitació.</p>
      <p>Si no coneixes aquesta persona, rebutja la invitació i ignora aquest missatge.</p>`,
  });
}

export function sendInvitacioAcceptada(email, nom, quiAccepta, torneigNom, categoria) {
  return envia({
    to: email, name: nom, tag: 'invitació acceptada',
    subject: `La teva parella ha acceptat: «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p><strong>${esc(quiAccepta)}</strong> ha acceptat la teva invitació per al torneig
      <strong>${esc(torneigNom)}</strong> (${esc(categoria)}).</p>
      <p>Pots veure la teva inscripció a <a href="${APP_URL}/elmeucompte">El meu compte</a>.</p>`,
  });
}

export function sendInscripcioConfirmada(email, nom, torneigNom, categoria, enEspera) {
  return envia({
    to: email, name: nom, tag: 'inscripció',
    subject: enEspera ? `En llista d'espera: «${torneigNom}»` : `Inscripció confirmada: «${torneigNom}»`,
    html: enEspera
      ? `<p>Hola ${esc(nom)},</p>
        <p>La vostra parella ja està apuntada al torneig <strong>${esc(torneigNom)}</strong> (${esc(categoria)}),
        però de moment esteu en <strong>llista d'espera</strong>: la categoria és plena.
        T'avisarem si s'allibera alguna plaça.</p>`
      : `<p>Hola ${esc(nom)},</p>
        <p>La vostra parella ja està <strong>inscrita</strong> al torneig <strong>${esc(torneigNom)}</strong>
        (${esc(categoria)}). Ens veiem a la pista!</p>
        <p>Recorda que el pagament es fa directament al club organitzador.</p>`,
  });
}

export function sendPromocioEspera(email, nom, torneigNom, categoria) {
  return envia({
    to: email, name: nom, tag: 'promoció',
    subject: `Plaça alliberada: «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>Bona notícia: s'ha alliberat una plaça i la vostra parella passa de la llista d'espera a
      <strong>inscrita</strong> al torneig <strong>${esc(torneigNom)}</strong> (${esc(categoria)}).</p>
      <p>Recorda que el pagament es fa directament al club organitzador.</p>`,
  });
}

export function sendMonitorAutoritzat(email, nom, clubNom) {
  return envia({
    to: email, name: nom, tag: 'monitor autoritzat',
    subject: `El club «${clubNom}» t'ha autoritzat com a monitor`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>El club <strong>${esc(clubNom)}</strong> t'ha autoritzat com a <strong>monitor</strong> a PadelVallès.</p>
      <p>A partir d'ara, quan entris al <a href="${APP_URL}/club/panel">panell del club</a> veuràs els seus tornejos
      i podràs gestionar-ne els inscrits (altes i baixes).</p>
      <p>Si no saps de què va això, contacta amb el club: potser l'email s'ha escrit malament.</p>`,
  });
}

export function sendPasswordReset(email, nom, token) {
  const url = resetUrl(token);
  return envia({
    to: email, name: nom, tag: 'restabliment',
    subject: 'Restableix la teva contrasenya de PadelVallès',
    html: `<p>Hola ${esc(nom)},</p>
      <p>Has demanat restablir la teva contrasenya de <strong>PadelVallès</strong>. Fes clic a l'enllaç (caduca en 1 hora):</p>
      <p><a href="${url}">${url}</a></p>
      <p>Si no l'has demanat tu, ignora aquest missatge.</p>`,
  });
}

export function sendInvitacioRebutjada(email, nom, quiRebutja, torneigNom) {
  return envia({
    to: email, name: nom, tag: 'invitació rebutjada',
    subject: `Invitació rebutjada: «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p><strong>${esc(quiRebutja)}</strong> ha rebutjat la teva invitació per fer parella al torneig
      <strong>${esc(torneigNom)}</strong>.</p>
      <p>Si busques parella, pots publicar un anunci a la fitxa del torneig, a l'apartat «Busques parella?».</p>`,
  });
}

export function sendClaimResolta(email, nom, clubNom, aprovada) {
  return envia({
    to: email, name: nom, tag: 'reclamació club',
    subject: aprovada ? `Ja ets gestor de «${clubNom}» a PadelVallès` : `Sol·licitud per a «${clubNom}» no aprovada`,
    html: aprovada
      ? `<p>Hola ${esc(nom)},</p>
        <p>La teva sol·licitud per gestionar el club <strong>${esc(clubNom)}</strong> ha estat <strong>aprovada</strong>.</p>
        <p>Ja pots entrar al <a href="${APP_URL}/club/panel">panell del club</a> i publicar-hi els vostres tornejos.</p>`
      : `<p>Hola ${esc(nom)},</p>
        <p>La teva sol·licitud per gestionar el club <strong>${esc(clubNom)}</strong> no ha estat aprovada.</p>
        <p>Si creus que és un error, contacta amb nosaltres responent aquest correu.</p>`,
  });
}

export function sendResumDiariClub(email, nom, clubNom, linies) {
  const items = linies.map(l => `<li>${l}</li>`).join('');
  return envia({
    to: email, name: nom, tag: 'resum diari',
    subject: `Resum d'inscripcions: ${clubNom}`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>Moviments d'inscripcions de les últimes 24 hores a <strong>${esc(clubNom)}</strong>:</p>
      <ul>${items}</ul>
      <p>Pots veure el detall al <a href="${APP_URL}/club/panel">panell del club</a>.</p>`,
  });
}

export function sendRecordatoriTancament(email, nom, torneigNom, torneigId, dataLimit) {
  return envia({
    to: email, name: nom, tag: 'recordatori tancament',
    subject: `Últims dies per apuntar-te a «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>Ens vas marcar que t'interessava el torneig <strong>${esc(torneigNom)}</strong>.</p>
      <p>Les inscripcions tanquen el <strong>${esc(dataLimit)}</strong>: si vols jugar-hi, apunta-t'hi abans que sigui tard.</p>
      <p><a href="${APP_URL}/torneig/${torneigId}">Veure el torneig i inscriure'm</a></p>`,
  });
}

// Calendari d'Advent: recordatori diari per obrir la casella del dia.
// jaComencat = ja ha obert alguna casella (actiu); si no, és el primer avís.
export function sendRecordatoriAdvent(email, nom, dia, jaComencat) {
  return envia({
    to: email, name: nom, tag: 'recordatori advent',
    subject: jaComencat
      ? `🎄 Avui toca obrir la casella ${dia} del Calendari d'Advent`
      : `🎄 El Calendari d'Advent ja ha començat: obre la teva primera casella`,
    html: jaComencat
      ? `<p>Hola ${esc(nom)},</p>
      <p>Avui encara no has obert la casella <strong>${dia}</strong> del Calendari d'Advent de PadelVallès. Obre-la i entra al sorteig del regal d'avui, i suma una participació per al gran premi final del dia 24.</p>
      <p><a href="${APP_URL}/calendari">Obre la casella d'avui</a></p>`
      : `<p>Hola ${esc(nom)},</p>
      <p>El Calendari d'Advent de PadelVallès ja està en marxa i encara no has obert cap casella. Cada dia hi ha un regal de pàdel en joc i un gran premi final el dia 24.</p>
      <p><a href="${APP_URL}/calendari">Obre la teva primera casella</a></p>`,
  });
}

// Gran sorteig final de l'Advent: correu personal amb el tram de números.
// El contingut es genera a part perquè l'admin el pugui previsualitzar sense
// enviar-lo; l'enviament real només es fa des de l'acció protegida de l'admin.
export function contingutCorreuTramAdvent({ nom, participacions, tramInici, tramFinal, codi }) {
  const inici = String(tramInici).padStart(5, '0');
  const final = String(tramFinal).padStart(5, '0');
  return {
    subject: '🎄 Els teus números per al gran premi final',
    html: `<p>Hola ${esc(nom)},</p>
      <p>Ja tenim tancades les participacions del Calendari d'Advent. Has acumulat <strong>${esc(participacions)} participacions</strong> i el teu tram per al gran sorteig final és:</p>
      <p style="font-size:1.35rem"><strong>${inici}–${final}</strong></p>
      <p>El teu codi personal a la llista pública és <strong>${esc(codi)}</strong>.</p>
      <p>El dilluns 28 de desembre, a partir de les 21:25, prendrem com a referència el número del Cupó Diari de l'ONCE. Si el número queda dins del teu tram, guanyes el gran premi.</p>
      <p>Pots consultar la llista completa a <a href="${APP_URL}/calendari/sorteig-final">${APP_URL}/calendari/sorteig-final</a>.</p>
      <p>Molta sort! 🎾</p>`,
  };
}

export function sendCorreuTramAdvent(email, dades) {
  const contingut = contingutCorreuTramAdvent(dades);
  return envia({ to: email, name: dades.nom, tag: 'tram sorteig final advent', ...contingut });
}

export function contingutRecordatoriSorteigFinalAdvent({ nom, tramInici, tramFinal, codi }) {
  const inici = String(tramInici).padStart(5, '0');
  const final = String(tramFinal).padStart(5, '0');
  return {
    subject: '🎄 Avui es decideix el gran premi final de l’Advent',
    html: `<p>Hola ${esc(nom)},</p>
      <p>Avui, 28 de desembre, a partir de les 21:25 prendrem com a referència el número del Cupó Diari de l'ONCE per determinar el guanyador del gran premi final del Calendari d'Advent.</p>
      <p>El teu tram és <strong>${inici}–${final}</strong> i el teu codi personal és <strong>${esc(codi)}</strong>.</p>
      <p>Pots comprovar la llista i el resultat a <a href="${APP_URL}/calendari/sorteig-final">${APP_URL}/calendari/sorteig-final</a>.</p>
      <p>Molta sort! 🎾</p>`,
  };
}

export function sendRecordatoriSorteigFinalAdvent(email, dades) {
  const contingut = contingutRecordatoriSorteigFinalAdvent(dades);
  return envia({ to: email, name: dades.nom, tag: 'recordatori sorteig final advent', ...contingut });
}

// Purga de comptes: avís 5 dies abans d'esborrar un compte sense verificar.
// El token és un enllaç de verificació nou (mateix patró que reenvia-verificació).
export function sendAvisPurga(email, nom, token) {
  const url = verificationUrl(token);
  return envia({
    to: email, name: nom, tag: 'avís purga',
    subject: `Verifica el teu compte de PadelVallès o s'esborrarà en 5 dies`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>Et vas registrar a <strong>PadelVallès</strong> però encara no has verificat el teu email. Si no el verifiques, el teu compte s'esborrarà automàticament d'aquí a <strong>5 dies</strong>.</p>
      <p><a href="${url}">Verifica el teu compte ara</a></p>
      <p>Si ja l'has verificat, ignora aquest missatge.</p>`,
  });
}

export function sendParellaAfegidaClub(email, nom, torneigNom, categoria, enEspera) {
  return envia({
    to: email, name: nom, tag: 'alta manual',
    subject: enEspera ? `En llista d'espera: «${torneigNom}»` : `Inscripció confirmada: «${torneigNom}»`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>El club organitzador t'ha inscrit al torneig <strong>${esc(torneigNom)}</strong> (${esc(categoria)}).
      ${enEspera ? 'De moment esteu en <strong>llista d\u2019espera</strong>: t\u2019avisarem si s\u2019allibera alguna plaça.'
        : 'La vostra inscripció ja està <strong>confirmada</strong>.'}</p>
      <p>Recorda que el pagament es fa directament al club organitzador.</p>
      <p>Pots veure la teva inscripció a <a href="${APP_URL}/elmeucompte">El meu compte</a>.</p>`,
  });
}

// --- Organitzadors independents ---
export function sendOrganitzadorResolt(email, nom, orgNom, aprovada, motiu = '') {
  return envia({
    to: email, name: nom, tag: 'organitzador',
    subject: aprovada ? `El teu perfil d'organitzador «${orgNom}» ha estat aprovat` : `Sol·licitud d'organitzador no aprovada`,
    html: aprovada
      ? `<p>Hola ${esc(nom)},</p>
        <p>El teu perfil d'organitzador <strong>${esc(orgNom)}</strong> ha estat <strong>aprovat</strong>.</p>
        <p>Ja pots entrar al <a href="${APP_URL}/organitzador/panel">panell de l'organitzador</a> i crear-hi els teus tornejos.
        Recorda que cada torneig l'ha de validar el club seu abans que el publiquem.</p>`
      : `<p>Hola ${esc(nom)},</p>
        <p>La teva sol·licitud de perfil d'organitzador <strong>${esc(orgNom)}</strong> no ha estat aprovada.</p>
        ${motiu ? `<p>Motiu: ${esc(motiu)}</p>` : ''}
        <p>Si creus que és un error, contacta amb nosaltres responent aquest correu.</p>`,
  });
}

export function sendTorneigPendentValidacio(email, nom, clubNom, torneigNom, orgNom) {
  if (!email) return Promise.resolve();
  return envia({
    to: email, name: nom, tag: 'validació seu',
    subject: `«${orgNom}» vol organitzar «${torneigNom}» al teu club`,
    html: `<p>Hola ${esc(nom)},</p>
      <p>L'organitzador <strong>${esc(orgNom)}</strong> ha proposat el torneig <strong>${esc(torneigNom)}</strong>
      per jugar-se a <strong>${esc(clubNom)}</strong>.</p>
      <p>Si hi estàs d'acord, valida'l des del <a href="${APP_URL}/club/panel">panell del club</a>
      (secció «Tornejos d'organitzadors pendents de validar»). El torneig no es publicarà fins que tu el validis i l'administrador l'aprovi.</p>
      <p>Si no coneixes aquest organitzador o no hi estàs d'acord, rebutja'l des del mateix panell.</p>`,
  });
}

export function sendTorneigValidatClub(email, nom, torneigNom, clubNom, validat, motiu = '') {
  return envia({
    to: email, name: nom, tag: 'validació seu',
    subject: validat ? `El club «${clubNom}» ha validat el teu torneig «${torneigNom}»` : `El club «${clubNom}» no ha validat «${torneigNom}»`,
    html: validat
      ? `<p>Hola ${esc(nom)},</p>
        <p>El club <strong>${esc(clubNom)}</strong> ha <strong>validat</strong> el teu torneig <strong>${esc(torneigNom)}</strong>.</p>
        <p>Ara passa a revisió de l'administrador: el publicarem en quant l'aprovi.</p>`
      : `<p>Hola ${esc(nom)},</p>
        <p>El club <strong>${esc(clubNom)}</strong> <strong>no ha validat</strong> el teu torneig <strong>${esc(torneigNom)}</strong>.</p>
        ${motiu ? `<p>Motiu: ${esc(motiu)}</p>` : ''}
        <p>Pots parlar amb el club i tornar a proposar el torneig quan ho tingueu aclarit.</p>`,
  });
}

export function sendSollicitudServei(email, { clubNom, qui, email: emailQui, telefon, servei, torneigNom, missatge }) {
  return envia({
    to: email, name: 'PadelVallès', tag: 'sol·licitud servei',
    subject: `Nova sol·licitud de servei (${servei}): ${clubNom}`,
    html: `<p>Hola,</p>
      <p><strong>${esc(qui)}</strong> (${esc(emailQui)}) del club <strong>${esc(clubNom)}</strong> ha sol·licitat l'accés al servei <strong>${esc(servei)}</strong>.</p>
      <ul>
        <li>Telèfon: ${esc(telefon)}</li>
        ${torneigNom ? `<li>Torneig: ${esc(torneigNom)}</li>` : ''}
        ${missatge ? `<li>Missatge: ${esc(missatge)}</li>` : ''}
      </ul>
      <p>Gestiona-la des de <a href="${APP_URL}/admin">l'administració</a>.</p>`,
  });
}
