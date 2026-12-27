// Copy for /contract.html (12-20 review M1, case #167). The page loads on its
// own (no app bundle), so it keeps a small dictionary instead of the app's
// i18n, like /rider.html.

export type ContractLang = 'en' | 'it' | 'es' | 'fr' | 'de' | 'pt';

const en = {
  kicker: 'Contract',
  from: 'From {band}',
  client: 'Client',
  event: 'Event',
  date: 'Event date',
  validUntil: 'Valid until',
  signedOn: 'Signed on {date}',
  terms: 'Notes & terms',
  // 344: the gig was cancelled (the same words as /quote.html).
  offTitle: "This date has been called off.",
  offBody: "For anything about it, write to {band}.",
  nextTitle: 'What to do next',
  nextBody: 'Read it, sign it and send it back to {band}.',
  download: 'Download the PDF',
  loading: 'Loading…',
  invalidTitle: 'This link doesn’t work',
  invalidBody: 'It may be incomplete, or the band removed the contract. Ask the band for a new link.',
  offlineTitle: 'No connection',
  offlineBody: 'Check your connection and try again.',
  retry: 'Try again',
  updatingTitle: '{band} is updating this contract',
  updatingBody: 'The band will send you the new version when it’s ready.',
  pdfFailed: 'Couldn’t create the PDF. Try again.',
};

export type ContractStrings = typeof en;

const it: ContractStrings = {
  kicker: 'Contratto',
  from: 'Da {band}',
  client: 'Cliente',
  event: 'Evento',
  date: 'Data dell’evento',
  validUntil: 'Valido fino al',
  signedOn: 'Firmato il {date}',
  terms: 'Note e condizioni',
  offTitle: "Questa data è stata annullata.",
  offBody: "Per qualsiasi cosa, scrivi a {band}.",
  nextTitle: 'Cosa fare ora',
  nextBody: 'Leggilo, firmalo e rimandalo a {band}.',
  download: 'Scarica il PDF',
  loading: 'Caricamento…',
  invalidTitle: 'Questo link non funziona',
  invalidBody: 'Potrebbe essere incompleto, o la band ha eliminato il contratto. Chiedi alla band un nuovo link.',
  offlineTitle: 'Nessuna connessione',
  offlineBody: 'Controlla la connessione e riprova.',
  retry: 'Riprova',
  updatingTitle: '{band} sta aggiornando questo contratto',
  updatingBody: 'La band ti manderà la nuova versione appena è pronta.',
  pdfFailed: 'Impossibile creare il PDF. Riprova.',
};

const es: ContractStrings = {
  kicker: 'Contrato',
  from: 'De {band}',
  client: 'Cliente',
  event: 'Evento',
  date: 'Fecha del evento',
  validUntil: 'Válido hasta',
  signedOn: 'Firmado el {date}',
  terms: 'Notas y condiciones',
  offTitle: "Esta fecha se ha cancelado.",
  offBody: "Para cualquier cosa, escribe a {band}.",
  nextTitle: 'Qué hacer ahora',
  nextBody: 'Léelo, fírmalo y envíaselo de vuelta a {band}.',
  download: 'Descargar el PDF',
  loading: 'Cargando…',
  invalidTitle: 'Este enlace no funciona',
  invalidBody: 'Puede que esté incompleto o que la banda haya eliminado el contrato. Pide a la banda un enlace nuevo.',
  offlineTitle: 'Sin conexión',
  offlineBody: 'Comprueba tu conexión e inténtalo de nuevo.',
  retry: 'Reintentar',
  updatingTitle: '{band} está actualizando este contrato',
  updatingBody: 'La banda te enviará la nueva versión cuando esté lista.',
  pdfFailed: 'No se pudo crear el PDF. Inténtalo de nuevo.',
};

const fr: ContractStrings = {
  kicker: 'Contrat',
  from: 'De {band}',
  client: 'Client',
  event: 'Événement',
  date: 'Date de l’événement',
  validUntil: 'Valable jusqu’au',
  signedOn: 'Signé le {date}',
  terms: 'Notes et conditions',
  offTitle: "Cette date a été annulée.",
  offBody: "Pour toute question, écrivez à {band}.",
  nextTitle: 'Et maintenant',
  nextBody: 'Lisez-le, signez-le et renvoyez-le à {band}.',
  download: 'Télécharger le PDF',
  loading: 'Chargement…',
  invalidTitle: 'Ce lien ne fonctionne pas',
  invalidBody: 'Il est peut-être incomplet, ou le groupe a supprimé le contrat. Demandez un nouveau lien au groupe.',
  offlineTitle: 'Pas de connexion',
  offlineBody: 'Vérifiez votre connexion et réessayez.',
  retry: 'Réessayer',
  updatingTitle: '{band} met ce contrat à jour',
  updatingBody: 'Le groupe vous enverra la nouvelle version dès qu’elle sera prête.',
  pdfFailed: 'Impossible de créer le PDF. Réessayez.',
};

const de: ContractStrings = {
  kicker: 'Vertrag',
  from: 'Von {band}',
  client: 'Kunde',
  event: 'Veranstaltung',
  date: 'Datum der Veranstaltung',
  validUntil: 'Gültig bis',
  signedOn: 'Unterschrieben am {date}',
  terms: 'Hinweise und Bedingungen',
  offTitle: "Dieser Termin wurde abgesagt.",
  offBody: "Bei Fragen dazu schreib {band}.",
  nextTitle: 'Wie es weitergeht',
  nextBody: 'Lies ihn, unterschreib ihn und schick ihn an {band} zurück.',
  download: 'PDF herunterladen',
  loading: 'Wird geladen…',
  invalidTitle: 'Dieser Link funktioniert nicht',
  invalidBody: 'Er ist vielleicht unvollständig, oder die Band hat den Vertrag gelöscht. Bitte die Band um einen neuen Link.',
  offlineTitle: 'Keine Verbindung',
  offlineBody: 'Prüf deine Verbindung und versuch es noch einmal.',
  retry: 'Erneut versuchen',
  updatingTitle: '{band} aktualisiert diesen Vertrag',
  updatingBody: 'Die Band schickt dir die neue Version, sobald sie fertig ist.',
  pdfFailed: 'Das PDF konnte nicht erstellt werden. Versuch es noch einmal.',
};

const pt: ContractStrings = {
  kicker: 'Contrato',
  from: 'De {band}',
  client: 'Cliente',
  event: 'Evento',
  date: 'Data do evento',
  validUntil: 'Válido até',
  signedOn: 'Assinado em {date}',
  terms: 'Notas e condições',
  offTitle: "Esta data foi cancelada.",
  offBody: "Para qualquer coisa, escreva para {band}.",
  nextTitle: 'O que fazer agora',
  nextBody: 'Leia, assine e devolva para {band}.',
  download: 'Baixar o PDF',
  loading: 'Carregando…',
  invalidTitle: 'Este link não funciona',
  invalidBody: 'Ele pode estar incompleto, ou a banda excluiu o contrato. Peça à banda um link novo.',
  offlineTitle: 'Sem conexão',
  offlineBody: 'Verifique a conexão e tente novamente.',
  retry: 'Tentar novamente',
  updatingTitle: '{band} está atualizando este contrato',
  updatingBody: 'A banda envia a nova versão para você quando ela estiver pronta.',
  pdfFailed: 'Não foi possível criar o PDF. Tente novamente.',
};

export const CONTRACT_STRINGS: Record<ContractLang, ContractStrings> = { en, it, es, fr, de, pt };

export function pickContractLang(preferred: readonly string[]): ContractLang {
  for (const raw of preferred) {
    const code = raw.slice(0, 2).toLowerCase();
    if (code in CONTRACT_STRINGS) return code as ContractLang;
  }
  return 'en';
}

export function fill(template: string, vars: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}
