// Copy for /deputy.html. The page loads on its own (no app bundle), so it
// keeps a small dictionary instead of the app's i18n.

export type DeputyLang = 'en' | 'it' | 'es' | 'fr' | 'de' | 'pt';

const en = {
  kicker: 'Sub request',
  hello: 'Hi {name},',
  asks: '{band} is looking for a sub for this gig.',
  date: 'Date',
  loadIn: 'Load-in',
  soundcheck: 'Soundcheck',
  show: 'Show',
  venue: 'Venue',
  city: 'City',
  address: 'Address',
  role: 'Role',
  fee: 'Fee offered',
  openMap: 'Open in Maps',
  question: 'Can you make it?',
  yes: "Yes, I'm available",
  maybe: "Not sure yet, I'll confirm later",
  no: "No, I can't",
  note: 'Message to the band (optional)',
  notePlaceholder: 'e.g. I can bring my own amp',
  yesTitle: "You're booked.",
  yesBody: "{band} booked you for this gig. Save it in your calendar.",
  coveredTitle: "Already covered, thanks.",
  coveredBody: "{band} found a sub for this gig before your answer. Thanks for getting back to them.",
  firstYes: "The first sub to say yes gets the gig.",
  setlistTitle: "Setlist",
  setNumber: "Set {n}",
  maybeTitle: 'Got it.',
  maybeBody: "{band} knows you'll confirm. Come back to this link when you know.",
  noTitle: 'Thanks for letting them know.',
  noBody: '{band} will look for someone else. Changed your mind? You can still say yes.',
  change: 'Change your answer',
  calTitle: 'Add to your calendar',
  calApple: 'Apple Calendar · Outlook',
  calGoogle: 'Google Calendar',
  calSubscribe: 'Subscribe · updates by itself',
  calSubscribeNote: 'A subscription follows every change and cancellation of your gigs with {band}.',
  calSubscribeGoogle: 'Subscribe in Google Calendar',
  changedTitle: 'Something changed',
  changedBody: 'Since your answer, {band} changed:',
  stillOk: 'Still OK',
  cantNow: "I can't anymore",
  removed: 'removed',
  closedTitle: 'This request is closed.',
  closedBody: '{band} no longer needs a sub for this gig.',
  removedTitle: "You're no longer on this gig.",
  removedBody: "{band} took you off this gig. Nothing else to do.",
  cancelledTitle: 'The gig was cancelled.',
  cancelledBody: '{band} cancelled this gig. Nothing else to do.',
  pastTitle: 'This gig is over.',
  pastBody: 'Thanks for your help!',
  invalidTitle: "This link doesn't work.",
  invalidBody: 'Ask the band to send you the request again.',
  error: 'Something went wrong. Please try again in a moment.',
  loading: 'Loading…',
  offlineTitle: 'The page didn’t load.',
  offlineBody: 'Check your connection and try again.',
  retry: 'Try again',
  appTitle: 'Playing often with {band}?',
  appBody: 'Open the app from this link and sign in: your gigs with {band} are already there, and changes reach you as notifications.',
  appCta: 'Get BandWith',
};

export type DeputyStrings = typeof en;

const it: DeputyStrings = {
  kicker: 'Richiesta sostituto',
  hello: 'Ciao {name},',
  asks: '{band} cerca un sostituto per questa data.',
  date: 'Data',
  loadIn: 'Carico',
  soundcheck: 'Soundcheck',
  show: 'Show',
  venue: 'Location',
  city: 'Città',
  address: 'Indirizzo',
  role: 'Ruolo',
  fee: 'Compenso offerto',
  openMap: 'Apri in Mappe',
  question: 'Ci sei?',
  yes: 'Sì, sono disponibile',
  maybe: 'Non so ancora, confermo dopo',
  no: 'No, non posso',
  note: 'Messaggio alla band (facoltativo)',
  notePlaceholder: 'es. posso portare il mio ampli',
  yesTitle: "Il posto è tuo.",
  yesBody: "{band} ti ha confermato per questa data. Salvala nel tuo calendario.",
  coveredTitle: "Posto già coperto, grazie.",
  coveredBody: "{band} ha trovato un sostituto prima della tua risposta. Grazie per aver risposto.",
  firstYes: "La data va al primo sostituto che dice sì.",
  setlistTitle: "Scaletta",
  setNumber: "Set {n}",
  maybeTitle: 'Ricevuto.',
  maybeBody: '{band} sa che confermerai. Torna a questo link quando lo sai.',
  noTitle: 'Grazie per averlo detto.',
  noBody: '{band} cercherà qualcun altro. Hai cambiato idea? Puoi ancora dire sì.',
  change: 'Cambia risposta',
  calTitle: 'Aggiungi al calendario',
  calApple: 'Calendario Apple · Outlook',
  calGoogle: 'Google Calendar',
  calSubscribe: 'Iscriviti · si aggiorna da solo',
  calSubscribeNote: "L'iscrizione segue ogni modifica e annullamento delle tue date con {band}.",
  calSubscribeGoogle: 'Iscriviti con Google Calendar',
  changedTitle: 'Qualcosa è cambiato',
  changedBody: 'Dopo la tua risposta, {band} ha cambiato:',
  stillOk: 'Va bene lo stesso',
  cantNow: 'Ora non posso più',
  removed: 'tolto',
  closedTitle: 'Questa richiesta è chiusa.',
  closedBody: '{band} non ha più bisogno di un sostituto per questa data.',
  removedTitle: "Non sei più in questa data.",
  removedBody: "{band} ti ha tolto da questa data. Non devi fare altro.",
  cancelledTitle: 'La data è stata annullata.',
  cancelledBody: '{band} ha annullato questa data. Non devi fare altro.',
  pastTitle: 'Questa data è passata.',
  pastBody: 'Grazie per l’aiuto!',
  invalidTitle: 'Questo link non funziona.',
  invalidBody: 'Chiedi alla band di rimandarti la richiesta.',
  error: 'Qualcosa è andato storto. Riprova tra poco.',
  loading: 'Caricamento…',
  offlineTitle: 'La pagina non si è caricata.',
  offlineBody: 'Controlla la connessione e riprova.',
  retry: 'Riprova',
  appTitle: 'Suoni spesso con {band}?',
  appBody: 'Apri l\'app da questo link e accedi: le tue date con {band} sono già lì, e le modifiche ti arrivano come notifiche.',
  appCta: 'Scarica BandWith',
};

const es: DeputyStrings = {
  kicker: 'Solicitud de sustituto',
  hello: 'Hola {name}:',
  asks: '{band} busca un sustituto para esta actuación.',
  date: 'Fecha',
  loadIn: 'Montaje',
  soundcheck: 'Prueba de sonido',
  show: 'Show',
  venue: 'Lugar',
  city: 'Ciudad',
  address: 'Dirección',
  role: 'Rol',
  fee: 'Caché ofrecido',
  openMap: 'Abrir en Mapas',
  question: '¿Puedes ir?',
  yes: 'Sí, estoy disponible',
  maybe: 'Aún no lo sé, confirmo después',
  no: 'No, no puedo',
  note: 'Mensaje a la banda (opcional)',
  notePlaceholder: 'p. ej. puedo llevar mi ampli',
  yesTitle: "El puesto es tuyo.",
  yesBody: "{band} te ha confirmado para esta actuación. Guárdala en tu calendario.",
  coveredTitle: "Ya está cubierto, gracias.",
  coveredBody: "{band} encontró un sustituto antes de tu respuesta. Gracias por contestar.",
  firstYes: "La actuación es para el primer sustituto que diga que sí.",
  setlistTitle: "Repertorio",
  setNumber: "Set {n}",
  maybeTitle: 'Entendido.',
  maybeBody: '{band} sabe que confirmarás. Vuelve a este enlace cuando lo sepas.',
  noTitle: 'Gracias por avisar.',
  noBody: '{band} buscará a otra persona. ¿Has cambiado de idea? Aún puedes decir que sí.',
  change: 'Cambiar respuesta',
  calTitle: 'Añadir al calendario',
  calApple: 'Calendario de Apple · Outlook',
  calGoogle: 'Google Calendar',
  calSubscribe: 'Suscribirse · se actualiza solo',
  calSubscribeNote: 'La suscripción sigue cada cambio y cancelación de tus actuaciones con {band}.',
  calSubscribeGoogle: 'Suscribirse en Google Calendar',
  changedTitle: 'Algo ha cambiado',
  changedBody: 'Después de tu respuesta, {band} cambió:',
  stillOk: 'Me sigue valiendo',
  cantNow: 'Ya no puedo',
  removed: 'eliminado',
  closedTitle: 'Esta solicitud está cerrada.',
  closedBody: '{band} ya no necesita sustituto para esta actuación.',
  removedTitle: "Ya no estás en esta actuación.",
  removedBody: "{band} te ha quitado de esta actuación. No tienes que hacer nada más.",
  cancelledTitle: 'La actuación se ha cancelado.',
  cancelledBody: '{band} ha cancelado esta actuación. No tienes que hacer nada más.',
  pastTitle: 'Esta actuación ya pasó.',
  pastBody: '¡Gracias por tu ayuda!',
  invalidTitle: 'Este enlace no funciona.',
  invalidBody: 'Pide a la banda que te vuelva a enviar la solicitud.',
  error: 'Algo ha fallado. Inténtalo de nuevo en un momento.',
  loading: 'Cargando…',
  offlineTitle: 'La página no se ha cargado.',
  offlineBody: 'Comprueba la conexión e inténtalo de nuevo.',
  retry: 'Reintentar',
  appTitle: '¿Tocas a menudo con {band}?',
  appBody: 'Abre la app desde este enlace e inicia sesión: tus bolos con {band} ya están ahí y los cambios te llegan como notificaciones.',
  appCta: 'Descargar BandWith',
};

const fr: DeputyStrings = {
  kicker: 'Demande de remplaçant',
  hello: 'Bonjour {name},',
  asks: '{band} cherche un remplaçant pour cette date.',
  date: 'Date',
  loadIn: 'Installation',
  soundcheck: 'Balances',
  show: 'Concert',
  venue: 'Lieu',
  city: 'Ville',
  address: 'Adresse',
  role: 'Rôle',
  fee: 'Cachet proposé',
  openMap: 'Ouvrir dans Plans',
  question: 'Tu es dispo ?',
  yes: 'Oui, je suis disponible',
  maybe: 'Pas encore sûr, je confirme plus tard',
  no: 'Non, je ne peux pas',
  note: 'Message au groupe (facultatif)',
  notePlaceholder: 'ex. je peux apporter mon ampli',
  yesTitle: "La place est à toi.",
  yesBody: "{band} t'a confirmé pour cette date. Ajoute-la à ton agenda.",
  coveredTitle: "C’est déjà couvert, merci.",
  coveredBody: "{band} a trouvé un remplaçant avant ta réponse. Merci d’avoir répondu.",
  firstYes: "La date revient au premier remplaçant qui dit oui.",
  setlistTitle: "Setlist",
  setNumber: "Set {n}",
  maybeTitle: 'Bien reçu.',
  maybeBody: '{band} sait que tu confirmeras. Reviens sur ce lien quand tu sais.',
  noTitle: "Merci d'avoir prévenu.",
  noBody: "{band} va chercher quelqu'un d'autre. Tu as changé d'avis ? Tu peux encore dire oui.",
  change: 'Changer de réponse',
  calTitle: 'Ajouter à ton agenda',
  calApple: 'Calendrier Apple · Outlook',
  calGoogle: 'Google Agenda',
  calSubscribe: "S'abonner · se met à jour tout seul",
  calSubscribeNote: "L'abonnement suit chaque changement et annulation de tes dates avec {band}.",
  calSubscribeGoogle: 'S’abonner dans Google Agenda',
  changedTitle: 'Quelque chose a changé',
  changedBody: 'Depuis ta réponse, {band} a changé :',
  stillOk: 'Toujours OK',
  cantNow: 'Je ne peux plus',
  removed: 'supprimé',
  closedTitle: 'Cette demande est close.',
  closedBody: "{band} n'a plus besoin de remplaçant pour cette date.",
  removedTitle: "Tu n’es plus sur cette date.",
  removedBody: "{band} t’a retiré de cette date. Rien d’autre à faire.",
  cancelledTitle: 'La date est annulée.',
  cancelledBody: '{band} a annulé cette date. Rien d’autre à faire.',
  pastTitle: 'Cette date est passée.',
  pastBody: 'Merci pour ton aide !',
  invalidTitle: 'Ce lien ne fonctionne pas.',
  invalidBody: 'Demande au groupe de te renvoyer la demande.',
  error: 'Une erreur est survenue. Réessaie dans un instant.',
  loading: 'Chargement…',
  offlineTitle: 'La page ne s’est pas chargée.',
  offlineBody: 'Vérifie ta connexion et réessaie.',
  retry: 'Réessayer',
  appTitle: 'Tu joues souvent avec {band} ?',
  appBody: 'Ouvre l\'app depuis ce lien et connecte-toi : tes dates avec {band} y sont déjà, et les changements arrivent en notifications.',
  appCta: 'Télécharger BandWith',
};

const de: DeputyStrings = {
  kicker: 'Aushilfe-Anfrage',
  hello: 'Hallo {name},',
  asks: '{band} sucht eine Aushilfe für diesen Gig.',
  date: 'Datum',
  loadIn: 'Aufbau',
  soundcheck: 'Soundcheck',
  show: 'Show',
  venue: 'Location',
  city: 'Stadt',
  address: 'Adresse',
  role: 'Rolle',
  fee: 'Angebotene Gage',
  openMap: 'In Karten öffnen',
  question: 'Bist du dabei?',
  yes: 'Ja, ich kann',
  maybe: 'Noch nicht sicher, ich sage später Bescheid',
  no: 'Nein, ich kann nicht',
  note: 'Nachricht an die Band (optional)',
  notePlaceholder: 'z. B. ich kann meinen Amp mitbringen',
  yesTitle: "Du bist gebucht.",
  yesBody: "{band} hat dich für diesen Gig gebucht. Speichere ihn in deinem Kalender.",
  coveredTitle: "Schon besetzt, danke.",
  coveredBody: "{band} hat vor deiner Antwort eine Aushilfe gefunden. Danke für die Rückmeldung.",
  firstYes: "Den Gig bekommt die erste Aushilfe, die zusagt.",
  setlistTitle: "Setlist",
  setNumber: "Set {n}",
  maybeTitle: 'Alles klar.',
  maybeBody: '{band} weiß, dass du noch Bescheid gibst. Komm auf diesen Link zurück, wenn du es weißt.',
  noTitle: 'Danke für die Rückmeldung.',
  noBody: '{band} sucht jemand anderen. Doch umentschieden? Du kannst noch zusagen.',
  change: 'Antwort ändern',
  calTitle: 'Zum Kalender hinzufügen',
  calApple: 'Apple Kalender · Outlook',
  calGoogle: 'Google Kalender',
  calSubscribe: 'Abonnieren · aktualisiert sich selbst',
  calSubscribeNote: 'Das Abo übernimmt jede Änderung und Absage deiner Gigs mit {band}.',
  calSubscribeGoogle: 'In Google Kalender abonnieren',
  changedTitle: 'Etwas hat sich geändert',
  changedBody: 'Seit deiner Antwort hat {band} geändert:',
  stillOk: 'Passt trotzdem',
  cantNow: 'Ich kann nicht mehr',
  removed: 'entfernt',
  closedTitle: 'Diese Anfrage ist geschlossen.',
  closedBody: '{band} braucht für diesen Gig keine Aushilfe mehr.',
  removedTitle: "Du bist bei diesem Gig nicht mehr dabei.",
  removedBody: "{band} hat dich von diesem Gig genommen. Du musst nichts weiter tun.",
  cancelledTitle: 'Der Gig wurde abgesagt.',
  cancelledBody: '{band} hat diesen Gig abgesagt. Du musst nichts weiter tun.',
  pastTitle: 'Dieser Gig ist vorbei.',
  pastBody: 'Danke für deine Hilfe!',
  invalidTitle: 'Dieser Link funktioniert nicht.',
  invalidBody: 'Bitte die Band, dir die Anfrage noch einmal zu schicken.',
  error: 'Etwas ist schiefgelaufen. Versuch es gleich noch einmal.',
  loading: 'Wird geladen…',
  offlineTitle: 'Die Seite wurde nicht geladen.',
  offlineBody: 'Prüf deine Verbindung und versuch es noch einmal.',
  retry: 'Erneut versuchen',
  appTitle: 'Spielst du oft mit {band}?',
  appBody: 'Öffne die App über diesen Link und melde dich an: Deine Gigs mit {band} sind schon da, Änderungen kommen als Mitteilung.',
  appCta: 'BandWith holen',
};

const pt: DeputyStrings = {
  kicker: 'Pedido de substituto',
  hello: 'Olá {name},',
  asks: '{band} procura um substituto para este show.',
  date: 'Data',
  loadIn: 'Montagem',
  soundcheck: 'Passagem de som',
  show: 'Show',
  venue: 'Local',
  city: 'Cidade',
  address: 'Endereço',
  role: 'Função',
  fee: 'Cachê oferecido',
  openMap: 'Abrir no Mapas',
  question: 'Você pode?',
  yes: 'Sim, estou disponível',
  maybe: 'Ainda não sei, confirmo depois',
  no: 'Não, não posso',
  note: 'Mensagem para a banda (opcional)',
  notePlaceholder: 'ex. posso levar meu amplificador',
  yesTitle: "A vaga é sua.",
  yesBody: "{band} confirmou você para este show. Salve no seu calendário.",
  coveredTitle: "Já está coberto, obrigado.",
  coveredBody: "{band} encontrou um substituto antes da sua resposta. Obrigado por responder.",
  firstYes: "O show fica com o primeiro substituto que disser sim.",
  setlistTitle: "Setlist",
  setNumber: "Set {n}",
  maybeTitle: 'Entendido.',
  maybeBody: '{band} sabe que você vai confirmar. Volte a este link quando souber.',
  noTitle: 'Obrigado por avisar.',
  noBody: '{band} vai procurar outra pessoa. Mudou de ideia? Ainda pode dizer sim.',
  change: 'Mudar resposta',
  calTitle: 'Adicionar ao calendário',
  calApple: 'Calendário Apple · Outlook',
  calGoogle: 'Google Agenda',
  calSubscribe: 'Assinar · atualiza sozinho',
  calSubscribeNote: 'A assinatura acompanha cada mudança e cancelamento dos seus shows com {band}.',
  calSubscribeGoogle: 'Assinar no Google Agenda',
  changedTitle: 'Algo mudou',
  changedBody: 'Depois da sua resposta, {band} mudou:',
  stillOk: 'Continua OK',
  cantNow: 'Já não posso',
  removed: 'removido',
  closedTitle: 'Este pedido está fechado.',
  closedBody: '{band} já não precisa de substituto para este show.',
  removedTitle: "Você não está mais neste show.",
  removedBody: "{band} tirou você deste show. Não precisa fazer mais nada.",
  cancelledTitle: 'O show foi cancelado.',
  cancelledBody: '{band} cancelou este show. Não precisa fazer mais nada.',
  pastTitle: 'Este show já passou.',
  pastBody: 'Obrigado pela ajuda!',
  invalidTitle: 'Este link não funciona.',
  invalidBody: 'Peça à banda para enviar o pedido de novo.',
  error: 'Algo deu errado. Tente de novo daqui a pouco.',
  loading: 'Carregando…',
  offlineTitle: 'A página não carregou.',
  offlineBody: 'Verifique a conexão e tente de novo.',
  retry: 'Tentar de novo',
  appTitle: 'Toca muito com {band}?',
  appBody: 'Abra o app por este link e entre: seus shows com {band} já estão lá, e as mudanças chegam como notificações.',
  appCta: 'Baixar o BandWith',
};

export const DEPUTY_STRINGS: Record<DeputyLang, DeputyStrings> = { en, it, es, fr, de, pt };

export function pickDeputyLang(preferred: readonly string[]): DeputyLang {
  for (const raw of preferred) {
    const code = raw.slice(0, 2).toLowerCase();
    if (code in DEPUTY_STRINGS) return code as DeputyLang;
  }
  return 'en';
}

/**
 * Title and text of a closed reply page: the band cancelled the gig, the
 * request was withdrawn, the deputy was removed from the band (182 closes
 * that page without the offer or the calendar keys; Claude review #285 r7),
 * or the gig is over.
 *
 * "Removed" only when 182 says so (`removed: true`, sent only for a deputy
 * deleted from the band; Claude #285 r9). A gig back to a private quote
 * (178: no title, no date) and a server before 182 (no calendar keys) get
 * the neutral wording: closed, or over once the date has passed (Codex #285
 * M3).
 */
export function closedCopy(
  v: {
    event_cancelled: boolean;
    status: string;
    fee: number | null;
    calendar_token?: string | null;
    gig_calendar_token?: string | null;
    event_title?: string | null;
    event_date?: string | null;
    removed?: boolean;
    /** 253: another sub took the spot first. */
    covered?: boolean;
  },
  S: DeputyStrings,
): [string, string] {
  if (v.event_cancelled) return [S.cancelledTitle, S.cancelledBody];
  if (v.covered === true) return [S.coveredTitle, S.coveredBody];
  if (v.status === 'cancelled') return [S.closedTitle, S.closedBody];
  if (v.removed === true) return [S.removedTitle, S.removedBody];
  const day = (v.event_date ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return [S.closedTitle, S.closedBody]; // hidden: no date to be over
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const keysSent = 'calendar_token' in v || 'gig_calendar_token' in v;
  if (!keysSent && day >= today) return [S.closedTitle, S.closedBody];
  return [S.pastTitle, S.pastBody];
}

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

// Roles are typed by the band in its own language ("Bass", "Basso"). Known
// instruments are shown in the deputy's language; anything else (a role with
// more than instruments, an instrument we don't know) stays as written.
const INSTRUMENTS: Record<DeputyLang, Record<string, string>> = {
  en: { 'double-bass': 'Double bass', bass: 'Bass', drums: 'Drums', percussion: 'Percussion', keys: 'Keys', guitar: 'Guitar', vocals: 'Vocals', sax: 'Sax', trumpet: 'Trumpet', trombone: 'Trombone', violin: 'Violin', cello: 'Cello', dj: 'DJ' },
  it: { 'double-bass': 'Contrabbasso', bass: 'Basso', drums: 'Batteria', percussion: 'Percussioni', keys: 'Tastiere', guitar: 'Chitarra', vocals: 'Voce', sax: 'Sax', trumpet: 'Tromba', trombone: 'Trombone', violin: 'Violino', cello: 'Violoncello', dj: 'DJ' },
  es: { 'double-bass': 'Contrabajo', bass: 'Bajo', drums: 'Batería', percussion: 'Percusión', keys: 'Teclados', guitar: 'Guitarra', vocals: 'Voz', sax: 'Saxo', trumpet: 'Trompeta', trombone: 'Trombón', violin: 'Violín', cello: 'Violonchelo', dj: 'DJ' },
  fr: { 'double-bass': 'Contrebasse', bass: 'Basse', drums: 'Batterie', percussion: 'Percussions', keys: 'Claviers', guitar: 'Guitare', vocals: 'Chant', sax: 'Saxo', trumpet: 'Trompette', trombone: 'Trombone', violin: 'Violon', cello: 'Violoncelle', dj: 'DJ' },
  de: { 'double-bass': 'Kontrabass', bass: 'Bass', drums: 'Schlagzeug', percussion: 'Percussion', keys: 'Keyboard', guitar: 'Gitarre', vocals: 'Gesang', sax: 'Saxofon', trumpet: 'Trompete', trombone: 'Posaune', violin: 'Geige', cello: 'Cello', dj: 'DJ' },
  pt: { 'double-bass': 'Contrabaixo', bass: 'Baixo', drums: 'Bateria', percussion: 'Percussão', keys: 'Teclados', guitar: 'Guitarra', vocals: 'Voz', sax: 'Saxofone', trumpet: 'Trompete', trombone: 'Trombone', violin: 'Violino', cello: 'Violoncelo', dj: 'DJ' },
};

/** The role in the deputy's language when it is only known instruments, otherwise as written. */
export function roleLabel(role: string | null | undefined, lang: DeputyLang, keys: (text: string) => string[]): string | null {
  const text = (role ?? '').trim();
  if (!text) return null;
  if (/leader|capobanda|admin/i.test(text)) return text;
  const found = keys(text);
  const names = INSTRUMENTS[lang];
  if (found.length === 0 || !found.every((k) => k in names)) return text;
  return found.map((k) => names[k]).join(' · ');
}
