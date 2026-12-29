import { paidAndLeft, type PaidAndLeft } from "./quote-money.ts";
import { brandTheme, normalizeBrandColor, safeBrandLogo, textOn, withAlpha, type TicketColors } from "./quote-brand.ts";
// Words of the client quote emails (templates "quote-link" and "quote-reply",
// migration 099), in the client's language. The quote page (/quote.html) has
// its own dictionary in src/quote/strings.ts; keep the two in the same tone.
//
// Values are plain text: renderEmail escapes them, and "\n" becomes <br>.

export type QuoteEmailLang = "en" | "it" | "es" | "fr" | "de" | "pt";
/** 245 (point 8): "final" = the client chose an option and accepted it; the final quote follows. */
/** 352: "change" = the band asks to change what they accepted; "accepted" = a quote they accepted, sent again. */
export type QuoteEmailKind = "sent" | "updated" | "reminder" | "reply" | "final" | "change" | "accepted";

interface Strings {
  locale: string;
  greet: string; // "{name}"
  greetNoName: string;
  subject: Record<QuoteEmailKind, string>; // {band} {ref}
  preheader: Record<QuoteEmailKind, string>; // {band} {event}
  kicker: string; // {ref}
  kickerReply: string; // {band}
  headline: Record<QuoteEmailKind, string>;
  intro: Record<QuoteEmailKind, string>; // {band} {event}
  cta: string;
  ctaReply: string;
  event: string;
  date: string;
  total: string;
  pdfTitle: string;
  pdfAttached: string;
  pdfOnPage: string;
  /** The final quote (245 clears the accepted PDF): the page has it, to save as a PDF (audit 12-17 01 #13). */
  pdfFinal: string;
  noteTitle: string;
  noteText: string; // {band}
  depositNote: string; // {band} {deposit}
  /** 245: after the acceptance (the final quote). */
  noteFinal: string; // {band}
  depositNoteFinal: string; // {band} {deposit}
  /** 352: a quote they accepted, sent again: their yes can be one the band recorded. */
  noteAccepted: string; // {band}
  stepAcceptedNote: string; // {band}
  /** 352: a change of the accepted quote. The numbers are the change's, and say so. */
  change: { cta: string; total: string; pdfAttached: string; pdfOnPage: string; noteTitle: string; note: string /* {agreed} */; paidStays: string; deposit: string /* {deposit} */; step: string };
  fallbackTitle: string;
  fallbackText: string;
  footer: string; // {band} {to}
  howTitle: string;
  stepAccept: string;
  stepAcceptNote: string;
  stepDeposit: string; // {deposit}
  stepDepositNote: string;
  stepBalance: string;
  stepPayment: string;
  stepLater: string; // {band}
  depositLabel: string;
}

export const QUOTE_EMAIL_STRINGS: Record<QuoteEmailLang, Strings> = {
  en: {
    locale: "en-US",
    greet: "Hi {name},",
    greetNoName: "Hello,",
    subject: {
      sent: "{band} — Quote {ref}",
      updated: "{band} — Updated quote {ref}",
      reminder: "Reminder: quote {ref} from {band}",
      reply: "{band} replied about quote {ref}",
      final: "{band} — Your final quote {ref}",
      change: "{band} asks about a change to quote {ref}",
      accepted: "{band} — Quote {ref}",
    },
    preheader: {
      sent: "{band} sent you a quote for {event}. Accept it, decline it or ask a question.",
      updated: "{band} updated your quote for {event}.",
      reminder: "Your quote from {band} for {event} is waiting for your answer.",
      reply: "{band} replied to your message about {event}.",
      final: "You chose {option}. Here is your final quote for {event}.",
      change: "{band} asks for your yes or no to a change for {event}.",
      accepted: "The quote you accepted for {event}, with the next steps.",
    },
    kicker: "Quote · {ref}",
    kickerReply: "Message from {band}",
    headline: {
      sent: "Your quote\nis ready.",
      updated: "Your quote\nis updated.",
      reminder: "Your quote\nis waiting.",
      reply: "A new\nreply.",
      final: "Your quote\nis confirmed.",
      change: "A change:\nyes or no?",
      accepted: "The quote\nyou accepted.",
    },
    intro: {
      sent: "{band} sent you a quote for {event}. Open it to see the details, then accept it, decline it or ask a question. No account needed.",
      updated: "{band} updated your quote for {event}. The page always shows the latest version.",
      reminder: "Just a reminder: your quote from {band} for {event} is waiting for your answer.",
      reply: "{band} replied to your message about {event}:",
      final: "You chose {option} and accepted the quote for {event}. This is your final quote: the page keeps it, with the next steps.",
      change: "{band} asks to change the quote you accepted for {event}. Open the page to see what was and what would be, then say yes or no. Until you say yes, the quote stays as you accepted it.",
      accepted: "Here is the quote you accepted for {event}. The page keeps it, with the next steps.",
    },
    cta: "Open the quote",
    ctaReply: "Reply on the quote page",
    event: "Event",
    date: "Date",
    total: "Total",
    pdfTitle: "The PDF",
    pdfAttached: "The quote is attached to this email as a PDF.",
    pdfOnPage: "You can download the PDF from the quote page.",
    pdfFinal: "Your final quote is on the quote page, where you can save it as a PDF.",
    noteTitle: "About accepting",
    noteText: "Accepting on the page records your answer with your name and the time. It is not a signature: if a contract is needed, {band} sends it separately.",
    depositNote: "To confirm the date, {band} asks for a deposit of {deposit}. After you accept, the page shows how to pay it: bank details and payment reference.",
    noteFinal: "{band} has your acceptance with your name and the time. It is not a signature: if a contract is needed, {band} sends it separately.",
    depositNoteFinal: "To confirm the date, {band} asks for a deposit of {deposit}. The quote page shows how to pay it: bank details and payment reference.",
    noteAccepted: "{band} has your yes: there is nothing to accept again. It is not a signature: if a contract is needed, {band} sends it separately.",
    stepAcceptedNote: "{band} has your yes",
    change: {
      cta: "See the change", total: "Total with the change", step: "Say yes",
      pdfAttached: "The whole quote with the change is attached to this email as a PDF.",
      pdfOnPage: "The whole quote with the change is on the page.",
      noteTitle: "If you say no", note: "The quote stays as you accepted it: {agreed}.", paidStays: "What you already paid counts either way.",
      deposit: "If you say yes, the deposit that confirms the date is {deposit}. The page then shows how to pay it.",
    },
    fallbackTitle: "Button not working?",
    fallbackText: "Paste this link into your browser:",
    footer: "You’re getting this because {band} sent a quote to {to} through BandWith. To answer, use the quote page: replies to this email are not read.",
    howTitle: "How it goes",
    stepAccept: "Accept",
    stepAcceptNote: "Your name and one tap on the page",
    stepDeposit: "Deposit {deposit}",
    stepDepositNote: "Confirms the date",
    stepBalance: "Balance",
    stepPayment: "Payment",
    stepLater: "{band} asks for it closer to the date",
    depositLabel: "Deposit",
  },
  it: {
    locale: "it-IT",
    greet: "Ciao {name},",
    greetNoName: "Ciao,",
    subject: {
      sent: "{band} — Preventivo {ref}",
      updated: "{band} — Preventivo {ref} aggiornato",
      reminder: "Promemoria: preventivo {ref} di {band}",
      reply: "{band} ha risposto sul preventivo {ref}",
      final: "{band} — Il tuo preventivo definitivo {ref}",
      change: "{band} ti chiede una modifica al preventivo {ref}",
      accepted: "{band} — Preventivo {ref}",
    },
    preheader: {
      sent: "{band} ti ha inviato un preventivo per {event}. Puoi accettarlo, rifiutarlo o fare una domanda.",
      updated: "{band} ha aggiornato il preventivo per {event}.",
      reminder: "Il preventivo di {band} per {event} attende la tua risposta.",
      reply: "{band} ha risposto al tuo messaggio su {event}.",
      final: "Hai scelto {option}. Ecco il preventivo definitivo per {event}.",
      change: "{band} ti chiede un sì o un no a una modifica per {event}.",
      accepted: "Il preventivo che hai accettato per {event}, con i prossimi passi.",
    },
    kicker: "Preventivo · {ref}",
    kickerReply: "Messaggio da {band}",
    headline: {
      sent: "Il tuo\npreventivo.",
      updated: "Preventivo\naggiornato.",
      reminder: "Il preventivo\nti aspetta.",
      reply: "Una nuova\nrisposta.",
      final: "Preventivo\nconfermato.",
      change: "Una modifica:\nsì o no?",
      accepted: "Il preventivo\nche hai accettato.",
    },
    intro: {
      sent: "{band} ti ha inviato un preventivo per {event}. Aprilo per vedere i dettagli, poi accettalo, rifiutalo o fai una domanda. Non serve un account.",
      updated: "{band} ha aggiornato il preventivo per {event}. La pagina mostra sempre la versione più recente.",
      reminder: "Ti ricordiamo che il preventivo di {band} per {event} attende la tua risposta.",
      reply: "{band} ha risposto al tuo messaggio su {event}:",
      final: "Hai scelto {option} e accettato il preventivo per {event}. Questo è il preventivo definitivo: la pagina lo conserva, con i prossimi passi.",
      change: "{band} chiede di modificare il preventivo che hai accettato per {event}. Apri la pagina per vedere com’era e come sarebbe, poi rispondi sì o no. Finché non dici di sì, il preventivo resta come l’hai accettato.",
      accepted: "Ecco il preventivo che hai accettato per {event}. La pagina lo conserva, con i prossimi passi.",
    },
    cta: "Apri il preventivo",
    ctaReply: "Rispondi sulla pagina",
    event: "Evento",
    date: "Data",
    total: "Totale",
    pdfTitle: "Il PDF",
    pdfAttached: "Il preventivo è allegato a questa email in PDF.",
    pdfOnPage: "Puoi scaricare il PDF dalla pagina del preventivo.",
    pdfFinal: "Il preventivo finale è sulla pagina del preventivo, da cui puoi salvarlo in PDF.",
    noteTitle: "Sull’accettazione",
    noteText: "Accettando sulla pagina registri la tua risposta con nome e orario. Non è una firma: se serve un contratto, {band} lo invia a parte.",
    depositNote: "Per confermare la data, {band} chiede un acconto di {deposit}. Dopo l’accettazione, la pagina mostra come pagarlo: coordinate bancarie e causale.",
    noteFinal: "{band} ha registrato la tua accettazione con nome e orario. Non è una firma: se serve un contratto, {band} lo invia a parte.",
    depositNoteFinal: "Per confermare la data, {band} chiede un acconto di {deposit}. La pagina del preventivo mostra come pagarlo: coordinate bancarie e causale.",
    noteAccepted: "{band} ha già il tuo sì: non devi accettare di nuovo. Non è una firma: se serve un contratto, {band} lo invia a parte.",
    stepAcceptedNote: "{band} ha il tuo sì",
    change: {
      cta: "Vedi la modifica", total: "Totale con la modifica", step: "Di’ di sì",
      pdfAttached: "L’intero preventivo con la modifica è allegato a questa email in PDF.",
      pdfOnPage: "L’intero preventivo con la modifica è sulla pagina.",
      noteTitle: "Se dici di no", note: "Il preventivo resta come l’hai accettato: {agreed}.", paidStays: "Quello che hai già pagato conta in ogni caso.",
      deposit: "Se dici di sì, l’acconto che conferma la data è di {deposit}. La pagina mostra poi come pagarlo.",
    },
    fallbackTitle: "Il pulsante non funziona?",
    fallbackText: "Incolla questo link nel browser:",
    footer: "Ricevi questa email perché {band} ha inviato un preventivo a {to} tramite BandWith. Per rispondere usa la pagina del preventivo: le risposte a questa email non vengono lette.",
    howTitle: "Come funziona",
    stepAccept: "Accetta",
    stepAcceptNote: "Il tuo nome e un tocco sulla pagina",
    stepDeposit: "Acconto {deposit}",
    stepDepositNote: "Conferma la data",
    stepBalance: "Saldo",
    stepPayment: "Pagamento",
    stepLater: "{band} te lo chiede più vicino alla data",
    depositLabel: "Acconto",
  },
  es: {
    locale: "es-ES",
    greet: "Hola, {name}:",
    greetNoName: "Hola:",
    subject: {
      sent: "{band} — Presupuesto {ref}",
      updated: "{band} — Presupuesto {ref} actualizado",
      reminder: "Recordatorio: presupuesto {ref} de {band}",
      reply: "{band} respondió sobre el presupuesto {ref}",
      final: "{band} — Tu presupuesto definitivo {ref}",
      change: "{band} te pide un cambio en el presupuesto {ref}",
      accepted: "{band} — Presupuesto {ref}",
    },
    preheader: {
      sent: "{band} te ha enviado un presupuesto para {event}. Acéptalo, recházalo o haz una pregunta.",
      updated: "{band} ha actualizado tu presupuesto para {event}.",
      reminder: "Tu presupuesto de {band} para {event} espera tu respuesta.",
      reply: "{band} ha respondido a tu mensaje sobre {event}.",
      final: "Elegiste {option}. Aquí tienes el presupuesto definitivo para {event}.",
      change: "{band} te pide un sí o un no a un cambio para {event}.",
      accepted: "El presupuesto que aceptaste para {event}, con los siguientes pasos.",
    },
    kicker: "Presupuesto · {ref}",
    kickerReply: "Mensaje de {band}",
    headline: {
      sent: "Tu presupuesto\nestá listo.",
      updated: "Presupuesto\nactualizado.",
      reminder: "Tu presupuesto\nte espera.",
      reply: "Una nueva\nrespuesta.",
      final: "Presupuesto\nconfirmado.",
      change: "Un cambio:\n¿sí o no?",
      accepted: "El presupuesto\nque aceptaste.",
    },
    intro: {
      sent: "{band} te ha enviado un presupuesto para {event}. Ábrelo para ver los detalles y luego acéptalo, recházalo o haz una pregunta. No necesitas cuenta.",
      updated: "{band} ha actualizado tu presupuesto para {event}. La página siempre muestra la versión más reciente.",
      reminder: "Te recordamos que el presupuesto de {band} para {event} está esperando tu respuesta.",
      reply: "{band} ha respondido a tu mensaje sobre {event}:",
      final: "Elegiste {option} y aceptaste el presupuesto para {event}. Este es el presupuesto definitivo: la página lo guarda, con los siguientes pasos.",
      change: "{band} pide cambiar el presupuesto que aceptaste para {event}. Abre la página para ver cómo era y cómo quedaría, y luego di sí o no. Hasta que digas que sí, el presupuesto queda como lo aceptaste.",
      accepted: "Aquí tienes el presupuesto que aceptaste para {event}. La página lo guarda, con los siguientes pasos.",
    },
    cta: "Abrir el presupuesto",
    ctaReply: "Responder en la página",
    event: "Evento",
    date: "Fecha",
    total: "Total",
    pdfTitle: "El PDF",
    pdfAttached: "El presupuesto va adjunto a este email en PDF.",
    pdfOnPage: "Puedes descargar el PDF desde la página del presupuesto.",
    pdfFinal: "Tu presupuesto final está en la página del presupuesto, desde donde puedes guardarlo en PDF.",
    noteTitle: "Sobre la aceptación",
    noteText: "Al aceptar en la página queda registrada tu respuesta con tu nombre y la hora. No es una firma: si hace falta un contrato, {band} lo envía aparte.",
    depositNote: "Para confirmar la fecha, {band} pide un anticipo de {deposit}. Cuando aceptes, la página muestra cómo pagarlo: datos bancarios y concepto.",
    noteFinal: "{band} tiene registrada tu aceptación con tu nombre y la hora. No es una firma: si hace falta un contrato, {band} lo envía aparte.",
    depositNoteFinal: "Para confirmar la fecha, {band} pide un anticipo de {deposit}. La página del presupuesto muestra cómo pagarlo: datos bancarios y concepto.",
    noteAccepted: "{band} ya tiene tu sí: no hace falta aceptar otra vez. No es una firma: si hace falta un contrato, {band} lo envía aparte.",
    stepAcceptedNote: "{band} tiene tu sí",
    change: {
      cta: "Ver el cambio", total: "Total con el cambio", step: "Di que sí",
      pdfAttached: "El presupuesto completo con el cambio va adjunto a este email en PDF.",
      pdfOnPage: "El presupuesto completo con el cambio está en la página.",
      noteTitle: "Si dices que no", note: "El presupuesto queda como lo aceptaste: {agreed}.", paidStays: "Lo que ya pagaste cuenta en cualquier caso.",
      deposit: "Si dices que sí, el anticipo que confirma la fecha es de {deposit}. La página muestra entonces cómo pagarlo.",
    },
    fallbackTitle: "¿El botón no funciona?",
    fallbackText: "Pega este enlace en tu navegador:",
    footer: "Recibes este email porque {band} envió un presupuesto a {to} a través de BandWith. Para responder, usa la página del presupuesto: las respuestas a este email no se leen.",
    howTitle: "Cómo funciona",
    stepAccept: "Aceptar",
    stepAcceptNote: "Tu nombre y un toque en la página",
    stepDeposit: "Anticipo {deposit}",
    stepDepositNote: "Confirma la fecha",
    stepBalance: "Saldo",
    stepPayment: "Pago",
    stepLater: "{band} te lo pedirá cerca de la fecha",
    depositLabel: "Anticipo",
  },
  fr: {
    locale: "fr-FR",
    greet: "Bonjour {name},",
    greetNoName: "Bonjour,",
    subject: {
      sent: "{band} — Devis {ref}",
      updated: "{band} — Devis {ref} mis à jour",
      reminder: "Rappel : devis {ref} de {band}",
      reply: "{band} a répondu au sujet du devis {ref}",
      final: "{band} — Votre devis définitif {ref}",
      change: "{band} vous demande une modification du devis {ref}",
      accepted: "{band} — Devis {ref}",
    },
    preheader: {
      sent: "{band} vous a envoyé un devis pour {event}. Acceptez-le, refusez-le ou posez une question.",
      updated: "{band} a mis à jour votre devis pour {event}.",
      reminder: "Votre devis de {band} pour {event} attend votre réponse.",
      reply: "{band} a répondu à votre message au sujet de {event}.",
      final: "Vous avez choisi {option}. Voici votre devis définitif pour {event}.",
      change: "{band} vous demande un oui ou un non pour une modification concernant {event}.",
      accepted: "Le devis que vous avez accepté pour {event}, avec les prochaines étapes.",
    },
    kicker: "Devis · {ref}",
    kickerReply: "Message de {band}",
    headline: {
      sent: "Votre devis\nest prêt.",
      updated: "Devis\nmis à jour.",
      reminder: "Votre devis\nvous attend.",
      reply: "Une nouvelle\nréponse.",
      final: "Devis\nconfirmé.",
      change: "Une modification :\noui ou non ?",
      accepted: "Le devis\nque vous avez accepté.",
    },
    intro: {
      sent: "{band} vous a envoyé un devis pour {event}. Ouvrez-le pour voir le détail, puis acceptez-le, refusez-le ou posez une question. Aucun compte n’est nécessaire.",
      updated: "{band} a mis à jour votre devis pour {event}. La page affiche toujours la dernière version.",
      reminder: "Petit rappel : le devis de {band} pour {event} attend votre réponse.",
      reply: "{band} a répondu à votre message au sujet de {event} :",
      final: "Vous avez choisi {option} et accepté le devis pour {event}. Voici votre devis définitif : la page le conserve, avec les prochaines étapes.",
      change: "{band} demande à modifier le devis que vous avez accepté pour {event}. Ouvrez la page pour voir ce qui était prévu et ce qui changerait, puis répondez oui ou non. Tant que vous n’avez pas dit oui, le devis reste comme vous l’avez accepté.",
      accepted: "Voici le devis que vous avez accepté pour {event}. La page le conserve, avec les prochaines étapes.",
    },
    cta: "Ouvrir le devis",
    ctaReply: "Répondre sur la page",
    event: "Événement",
    date: "Date",
    total: "Total",
    pdfTitle: "Le PDF",
    pdfAttached: "Le devis est joint à cet e-mail en PDF.",
    pdfOnPage: "Vous pouvez télécharger le PDF depuis la page du devis.",
    pdfFinal: "Votre devis final est sur la page du devis, d’où vous pouvez l’enregistrer en PDF.",
    noteTitle: "À propos de l’acceptation",
    noteText: "Accepter sur la page enregistre votre réponse avec votre nom et l’heure. Ce n’est pas une signature : si un contrat est nécessaire, {band} vous l’envoie séparément.",
    depositNote: "Pour confirmer la date, {band} demande un acompte de {deposit}. Après votre acceptation, la page indique comment le régler : coordonnées bancaires et référence.",
    noteFinal: "{band} a enregistré votre acceptation avec votre nom et l’heure. Ce n’est pas une signature : si un contrat est nécessaire, {band} vous l’envoie séparément.",
    depositNoteFinal: "Pour confirmer la date, {band} demande un acompte de {deposit}. La page du devis indique comment le régler : coordonnées bancaires et référence.",
    noteAccepted: "{band} a déjà votre oui : vous n’avez rien à accepter de nouveau. Ce n’est pas une signature : si un contrat est nécessaire, {band} vous l’envoie séparément.",
    stepAcceptedNote: "{band} a votre oui",
    change: {
      cta: "Voir la modification", total: "Total avec la modification", step: "Dites oui",
      pdfAttached: "Le devis complet avec la modification est joint à cet e-mail en PDF.",
      pdfOnPage: "Le devis complet avec la modification est sur la page.",
      noteTitle: "Si vous dites non", note: "Le devis reste comme vous l’avez accepté : {agreed}.", paidStays: "Ce que vous avez déjà payé compte dans tous les cas.",
      deposit: "Si vous dites oui, l’acompte qui confirme la date est de {deposit}. La page indique alors comment le régler.",
    },
    fallbackTitle: "Le bouton ne fonctionne pas ?",
    fallbackText: "Collez ce lien dans votre navigateur :",
    footer: "Vous recevez cet e-mail parce que {band} a envoyé un devis à {to} via BandWith. Pour répondre, utilisez la page du devis : les réponses à cet e-mail ne sont pas lues.",
    howTitle: "Comment ça se passe",
    stepAccept: "Accepter",
    stepAcceptNote: "Votre nom et un clic sur la page",
    stepDeposit: "Acompte {deposit}",
    stepDepositNote: "Confirme la date",
    stepBalance: "Solde",
    stepPayment: "Paiement",
    stepLater: "{band} vous le demandera près de la date",
    depositLabel: "Acompte",
  },
  de: {
    locale: "de-DE",
    greet: "Hallo {name},",
    greetNoName: "Hallo,",
    subject: {
      sent: "{band} — Angebot {ref}",
      updated: "{band} — Angebot {ref} aktualisiert",
      reminder: "Erinnerung: Angebot {ref} von {band}",
      reply: "{band} hat zum Angebot {ref} geantwortet",
      final: "{band} — Dein endgültiges Angebot {ref}",
      change: "{band} fragt dich nach einer Änderung am Angebot {ref}",
      accepted: "{band} — Angebot {ref}",
    },
    preheader: {
      sent: "{band} hat dir ein Angebot für {event} gesendet. Nimm es an, lehne es ab oder stell eine Frage.",
      updated: "{band} hat dein Angebot für {event} aktualisiert.",
      reminder: "Dein Angebot von {band} für {event} wartet auf deine Antwort.",
      reply: "{band} hat auf deine Nachricht zu {event} geantwortet.",
      final: "Du hast {option} gewählt. Hier ist dein endgültiges Angebot für {event}.",
      change: "{band} bittet dich um ein Ja oder Nein zu einer Änderung für {event}.",
      accepted: "Das Angebot, das du für {event} angenommen hast, mit den nächsten Schritten.",
    },
    kicker: "Angebot · {ref}",
    kickerReply: "Nachricht von {band}",
    headline: {
      sent: "Dein Angebot\nist da.",
      updated: "Angebot\naktualisiert.",
      reminder: "Dein Angebot\nwartet.",
      reply: "Eine neue\nAntwort.",
      final: "Angebot\nbestätigt.",
      change: "Eine Änderung:\nJa oder Nein?",
      accepted: "Dein angenommenes\nAngebot.",
    },
    intro: {
      sent: "{band} hat dir ein Angebot für {event} gesendet. Öffne es, um die Details zu sehen, und nimm es an, lehne es ab oder stell eine Frage. Ein Konto ist nicht nötig.",
      updated: "{band} hat dein Angebot für {event} aktualisiert. Die Seite zeigt immer die neueste Version.",
      reminder: "Eine kurze Erinnerung: Das Angebot von {band} für {event} wartet auf deine Antwort.",
      reply: "{band} hat auf deine Nachricht zu {event} geantwortet:",
      final: "Du hast {option} gewählt und das Angebot für {event} angenommen. Das ist dein endgültiges Angebot: Die Seite bewahrt es auf, mit den nächsten Schritten.",
      change: "{band} möchte das Angebot ändern, das du für {event} angenommen hast. Öffne die Seite, um zu sehen, was war und was wäre, und sag dann Ja oder Nein. Bis du Ja sagst, bleibt das Angebot so, wie du es angenommen hast.",
      accepted: "Hier ist das Angebot, das du für {event} angenommen hast. Die Seite bewahrt es auf, mit den nächsten Schritten.",
    },
    cta: "Angebot öffnen",
    ctaReply: "Auf der Seite antworten",
    event: "Veranstaltung",
    date: "Datum",
    total: "Gesamt",
    pdfTitle: "Das PDF",
    pdfAttached: "Das Angebot ist dieser E-Mail als PDF angehängt.",
    pdfOnPage: "Du kannst das PDF auf der Angebotsseite herunterladen.",
    pdfFinal: "Dein endgültiges Angebot steht auf der Angebotsseite, dort kannst du es als PDF speichern.",
    noteTitle: "Zur Annahme",
    noteText: "Wenn du auf der Seite annimmst, wird deine Antwort mit Name und Uhrzeit erfasst. Das ist keine Unterschrift: Falls ein Vertrag nötig ist, sendet {band} ihn separat.",
    depositNote: "Um den Termin zu bestätigen, bittet {band} um eine Anzahlung von {deposit}. Nach der Annahme zeigt die Seite, wie du sie bezahlst: Bankverbindung und Verwendungszweck.",
    noteFinal: "{band} hat deine Annahme mit Name und Uhrzeit erfasst. Das ist keine Unterschrift: Falls ein Vertrag nötig ist, sendet {band} ihn separat.",
    depositNoteFinal: "Um den Termin zu bestätigen, bittet {band} um eine Anzahlung von {deposit}. Die Angebotsseite zeigt, wie du sie bezahlst: Bankverbindung und Verwendungszweck.",
    noteAccepted: "{band} hat dein Ja: Du musst nichts noch einmal annehmen. Das ist keine Unterschrift: Falls ein Vertrag nötig ist, sendet {band} ihn separat.",
    stepAcceptedNote: "{band} hat dein Ja",
    change: {
      cta: "Änderung ansehen", total: "Gesamt mit der Änderung", step: "Sag Ja",
      pdfAttached: "Das ganze Angebot mit der Änderung ist dieser E-Mail als PDF angehängt.",
      pdfOnPage: "Das ganze Angebot mit der Änderung steht auf der Seite.",
      noteTitle: "Wenn du Nein sagst", note: "Das Angebot bleibt so, wie du es angenommen hast: {agreed}.", paidStays: "Was du schon bezahlt hast, zählt in jedem Fall.",
      deposit: "Wenn du Ja sagst, beträgt die Anzahlung, die den Termin bestätigt, {deposit}. Die Seite zeigt dir dann, wie du sie bezahlst.",
    },
    fallbackTitle: "Funktioniert der Button nicht?",
    fallbackText: "Füg diesen Link in deinen Browser ein:",
    footer: "Du erhältst diese E-Mail, weil {band} über BandWith ein Angebot an {to} gesendet hat. Bitte antworte über die Angebotsseite: Antworten auf diese E-Mail werden nicht gelesen.",
    howTitle: "So läuft es",
    stepAccept: "Annehmen",
    stepAcceptNote: "Dein Name und ein Klick auf der Seite",
    stepDeposit: "Anzahlung {deposit}",
    stepDepositNote: "Bestätigt den Termin",
    stepBalance: "Restbetrag",
    stepPayment: "Zahlung",
    stepLater: "{band} fragt dich kurz vor dem Termin danach",
    depositLabel: "Anzahlung",
  },
  pt: {
    locale: "pt-BR",
    greet: "Olá, {name},",
    greetNoName: "Olá,",
    subject: {
      sent: "{band} — Orçamento {ref}",
      updated: "{band} — Orçamento {ref} atualizado",
      reminder: "Lembrete: orçamento {ref} de {band}",
      reply: "{band} respondeu sobre o orçamento {ref}",
      final: "{band} — Seu orçamento final {ref}",
      change: "{band} pede uma mudança no orçamento {ref}",
      accepted: "{band} — Orçamento {ref}",
    },
    preheader: {
      sent: "{band} enviou um orçamento para {event}. Aceite, recuse ou faça uma pergunta.",
      updated: "{band} atualizou seu orçamento para {event}.",
      reminder: "Seu orçamento de {band} para {event} está aguardando sua resposta.",
      reply: "{band} respondeu à sua mensagem sobre {event}.",
      final: "Você escolheu {option}. Aqui está o orçamento final para {event}.",
      change: "{band} pede seu sim ou não para uma mudança em {event}.",
      accepted: "O orçamento que você aceitou para {event}, com os próximos passos.",
    },
    kicker: "Orçamento · {ref}",
    kickerReply: "Mensagem de {band}",
    headline: {
      sent: "Seu orçamento\nestá pronto.",
      updated: "Orçamento\natualizado.",
      reminder: "Seu orçamento\nespera você.",
      reply: "Uma nova\nresposta.",
      final: "Orçamento\nconfirmado.",
      change: "Uma mudança:\nsim ou não?",
      accepted: "O orçamento\nque você aceitou.",
    },
    intro: {
      sent: "{band} enviou um orçamento para {event}. Abra para ver os detalhes e depois aceite, recuse ou faça uma pergunta. Não precisa de conta.",
      updated: "{band} atualizou seu orçamento para {event}. A página sempre mostra a versão mais recente.",
      reminder: "Só um lembrete: o orçamento de {band} para {event} está aguardando sua resposta.",
      reply: "{band} respondeu à sua mensagem sobre {event}:",
      final: "Você escolheu {option} e aceitou o orçamento para {event}. Este é o orçamento final: a página o guarda, com os próximos passos.",
      change: "{band} pede para mudar o orçamento que você aceitou para {event}. Abra a página para ver como era e como ficaria, e depois diga sim ou não. Até você dizer sim, o orçamento fica como você aceitou.",
      accepted: "Aqui está o orçamento que você aceitou para {event}. A página o guarda, com os próximos passos.",
    },
    cta: "Abrir o orçamento",
    ctaReply: "Responder na página",
    event: "Evento",
    date: "Data",
    total: "Total",
    pdfTitle: "O PDF",
    pdfAttached: "O orçamento está anexado a este e-mail em PDF.",
    pdfOnPage: "Você pode baixar o PDF na página do orçamento.",
    pdfFinal: "Seu orçamento final está na página do orçamento, de onde você pode salvá-lo em PDF.",
    noteTitle: "Sobre o aceite",
    noteText: "Ao aceitar na página, sua resposta fica registrada com seu nome e o horário. Não é uma assinatura: se for preciso um contrato, {band} envia separadamente.",
    depositNote: "Para confirmar a data, {band} pede um sinal de {deposit}. Depois que você aceitar, a página mostra como pagar: dados bancários e referência.",
    noteFinal: "{band} registrou sua aceitação com seu nome e o horário. Não é uma assinatura: se for preciso um contrato, {band} envia separadamente.",
    depositNoteFinal: "Para confirmar a data, {band} pede um sinal de {deposit}. A página do orçamento mostra como pagar: dados bancários e referência.",
    noteAccepted: "{band} já tem o seu sim: não é preciso aceitar de novo. Não é uma assinatura: se for preciso um contrato, {band} envia separadamente.",
    stepAcceptedNote: "{band} tem o seu sim",
    change: {
      cta: "Ver a mudança", total: "Total com a mudança", step: "Diga sim",
      pdfAttached: "O orçamento completo com a mudança está anexado a este e-mail em PDF.",
      pdfOnPage: "O orçamento completo com a mudança está na página.",
      noteTitle: "Se você disser não", note: "O orçamento fica como você aceitou: {agreed}.", paidStays: "O que você já pagou conta de qualquer forma.",
      deposit: "Se você disser sim, o sinal que confirma a data é de {deposit}. A página mostra então como pagar.",
    },
    fallbackTitle: "O botão não funciona?",
    fallbackText: "Cole este link no seu navegador:",
    footer: "Você está recebendo este e-mail porque {band} enviou um orçamento para {to} pelo BandWith. Para responder, use a página do orçamento: respostas a este e-mail não são lidas.",
    howTitle: "Como funciona",
    stepAccept: "Aceitar",
    stepAcceptNote: "Seu nome e um toque na página",
    stepDeposit: "Sinal {deposit}",
    stepDepositNote: "Confirma a data",
    stepBalance: "Saldo",
    stepPayment: "Pagamento",
    stepLater: "{band} vai pedir mais perto da data",
    depositLabel: "Sinal",
  },
};

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

export const pickQuoteEmailLang = (lang: unknown): QuoteEmailLang =>
  typeof lang === "string" && lang in QUOTE_EMAIL_STRINGS ? (lang as QuoteEmailLang) : "en";

/** "2027-03-20" in the client's language ("20 March 2027"); "" when unknown. */
export function quoteEmailDate(date: unknown, lang: QuoteEmailLang): string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(date)) return "";
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(QUOTE_EMAIL_STRINGS[lang].locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

export interface QuoteEmailInput {
  kind: QuoteEmailKind;
  lang: QuoteEmailLang;
  band: string;
  ref: string;
  event: string;
  date: string; // already formatted
  total: string;
  clientName: string; // "" when unknown
  to: string;
  url: string;
  pdfAttached: boolean;
  reply?: string;
  /** The deposit asked to confirm the date, already formatted ("€1,171"); "" when none. */
  deposit?: string;
  /** What the client already paid (F1): the email then says it and what is left, and asks for no deposit. */
  moneyIn?: QuoteEmailMoneyIn | null;
  /** 245: the option the client chose ("final"). */
  option?: string;
  /** 352: what they accepted, already formatted ("change"): what stays if they say no. */
  agreed?: string;
  /** The band's colour and logo from the client summary (snapshot.brand). */
  brand?: QuoteEmailBrand | null;
}

export type QuoteEmailMoneyIn = Pick<PaidAndLeft, "paid" | "left" | "total" | "currency" | "dueDate">;

/**
 * What came in on an accepted quote, from what its client's page reads (quote-money.ts): on the total of the change they
 * are asked about, when they are. null: nothing came in. "unsaid": something did, or could have, and the amounts don't
 * say what is left: the email then names no sum to pay.
 */
export function quoteEmailMoneyIn(view: unknown): QuoteEmailMoneyIn | "unsaid" | null {
  const status = (view as { status?: unknown } | null)?.status;
  if (status && status !== "accepted") return null;
  const m = paidAndLeft(view, { change: true });
  return m === "unsaid" || m.paid > 0 ? m : null;
}

/**
 * An accepted quote whose page couldn't be read: which numbers are right (what they accepted, or a change that waits for
 * their answer), and what they paid, isn't known. No email then: the app says it wasn't sent, and it is tried again.
 */
export const quoteEmailUnread = (kind: QuoteEmailKind, accepted: boolean, view: unknown): boolean =>
  accepted && kind !== "reply" && kind !== "final" && (view as { status?: unknown } | null)?.status !== "accepted";

/**
 * What an email about a quote is about (352), and the one set of numbers it says. An accepted quote is never offered to
 * be accepted again: it is a change they are asked about, with that change's own numbers, or the quote as they accepted it.
 */
export function quoteEmailAbout(kind: QuoteEmailKind, accepted: boolean, snapshot: Record<string, unknown>, view: unknown): {
  kind: QuoteEmailKind; snapshot: Record<string, unknown>; moneyIn: QuoteEmailMoneyIn | "unsaid" | null; agreed: string;
} {
  if (!accepted || kind === "reply" || kind === "final") return { kind, snapshot, moneyIn: null, agreed: "" };
  const v = view as { quote?: Record<string, unknown> | null; change?: { status?: string; quote?: Record<string, unknown> } | null } | null;
  const moneyIn = quoteEmailMoneyIn(view);
  const agreed = typeof v?.quote?.totalLabel === "string" ? v.quote.totalLabel : "";
  if (v?.change?.status === "asked") return { kind: "change", snapshot: v.change.quote ?? snapshot, moneyIn, agreed };
  return { kind: "accepted", snapshot: v?.quote ?? snapshot, moneyIn, agreed };
}

export interface QuoteEmailBrand {
  color?: unknown;
  logo?: unknown;
}

/**
 * The ticket at the top of a client email, as on the client's page: the
 * band's logo (or name) and its colour, BandWith ink/lime by default. The
 * button sits on the ticket in its accent colour.
 */
function ticketVars(band: string, brand: QuoteEmailBrand | null | undefined, which: "quote" | "invoice"): Record<string, string> {
  const color = normalizeBrandColor(brand?.color);
  const t: TicketColors = brandTheme(color)[which];
  return {
    BandName: band,
    BandLogoURL: safeBrandLogo(brand?.logo) ?? "",
    TicketBg: t.bg,
    TicketFg: t.fg,
    TicketAccent: t.accent,
    TicketSoft: withAlpha(t.fg, 0.72),
    TicketLine: withAlpha(t.fg, 0.22),
    ActionBg: t.accent,
    ActionFg: textOn(t.accent),
  };
}

/** Template variables for "quote-link" / "quote-reply" (raw values). */
export function quoteEmailVars(i: QuoteEmailInput): Record<string, string> {
  const s = QUOTE_EMAIL_STRINGS[i.lang];
  const v = { band: i.band, ref: i.ref, event: i.event, to: i.to, option: i.option ?? "" };
  const final = i.kind === "final";
  const change = i.kind === "change";
  // They said yes already: nothing here says "after you accept".
  const yes = final || i.kind === "accepted";
  const greet = i.clientName ? fill(s.greet, { name: i.clientName }) : s.greetNoName;
  const reply = i.kind === "reply";
  const m = reply ? null : i.moneyIn ?? null;
  const b = QUOTE_BALANCE_STRINGS[i.lang];
  const sum = (n: number) => quoteEmailMoney(n, m!.currency, s.locale);
  const due = m ? quoteEmailDate(m.dueDate, i.lang) : "";
  const deposit = { ...v, deposit: i.deposit ?? "" };
  const note = change
    ? [i.deposit && !m ? fill(s.change.deposit, deposit) : "", fill(s.change.note, { agreed: i.agreed || "—" }), m ? s.change.paidStays : ""]
    : yes
      ? [i.deposit && !m ? fill(s.depositNoteFinal, deposit) : "", fill(final ? s.noteFinal : s.noteAccepted, v)]
      : [i.deposit && !reply && !m ? fill(s.depositNote, deposit) : "", fill(s.noteText, v)];
  const paidSteps: Record<string, string> = !m ? {} : {
    DepositLabel: b.received,
    Deposit: sum(m.paid),
    // A change: their yes first, then the money, both on the change's total.
    ...(change
      ? { StepDeposit: b.received, StepDepositNote: fill(b.paidOf, { paid: sum(m.paid), total: sum(m.total) }) }
      : { StepAccept: b.received, StepAcceptNote: fill(b.paidOf, { paid: sum(m.paid), total: sum(m.total) }), StepDeposit: "" }),
    StepLast: `${s.stepBalance} ${sum(m.left)}`,
    StepLastNo: change ? "03" : "02",
    StepLastNote: !(m.left > 0) ? "" : due ? fill(b.dueBy, { date: due }) : fill(s.stepLater, v),
  };
  return {
    Subject: fill(s.subject[i.kind], v),
    Preheader: fill(s.preheader[i.kind], v),
    Kicker: reply ? fill(s.kickerReply, v) : fill(s.kicker, v),
    Headline: s.headline[i.kind],
    Intro: `${greet}\n${fill(s.intro[i.kind], v)}`,
    CtaLabel: reply ? s.ctaReply : change ? s.change.cta : s.cta,
    QuoteURL: i.url,
    EventLabel: s.event,
    EventName: i.event,
    DateLabel: s.date,
    EventDate: i.date || "—",
    TotalLabel: change ? s.change.total : s.total,
    Total: i.total || "—",
    PdfTitle: s.pdfTitle,
    PdfText: change ? (i.pdfAttached ? s.change.pdfAttached : s.change.pdfOnPage) : i.pdfAttached ? s.pdfAttached : yes || m ? s.pdfFinal : s.pdfOnPage,
    NoteTitle: change ? s.change.noteTitle : s.noteTitle,
    // Before the answer, the client knows a deposit confirms the date and where to pay it (deposit tweaks).
    NoteText: note.filter(Boolean).join("\n"),
    FallbackTitle: s.fallbackTitle,
    FallbackText: s.fallbackText,
    FooterReason: fill(s.footer, v),
    Reply: i.reply ?? "",
    To: i.to,
    ...ticketVars(i.band, i.brand, "quote"),
    // The stub and "How it goes" (not on a reply).
    DepositLabel: s.depositLabel,
    Deposit: reply ? "" : i.deposit ?? "",
    HowTitle: s.howTitle,
    StepAccept: change ? s.change.step : s.stepAccept,
    StepAcceptNote: yes ? fill(s.stepAcceptedNote, v) : s.stepAcceptNote,
    StepDeposit: i.deposit ? fill(s.stepDeposit, { deposit: i.deposit }) : "",
    StepDepositNote: s.stepDepositNote,
    StepLast: i.deposit ? s.stepBalance : s.stepPayment,
    StepLastNo: i.deposit ? "03" : "02",
    StepLastNote: fill(s.stepLater, v),
    ...paidSteps,
  };
}

// ------------------------------------------------------------------ balance (168)
// Template "quote-balance": the final balance of an accepted quote, in the
// client's language. The page's words are in src/quote/strings.ts (balance*).

export type QuoteBalanceKind = "sent" | "updated" | "reminder";

interface BalanceStrings {
  subject: Record<QuoteBalanceKind, string>; // {band} {ref}
  preheader: Record<QuoteBalanceKind, string>; // {band} {event} {amount}
  kicker: string; // {ref}
  headline: Record<QuoteBalanceKind, string>;
  intro: Record<QuoteBalanceKind, string>; // {band} {event} {amount}
  dueBy: string; // {date}
  cta: string;
  event: string;
  date: string;
  total: string;
  received: string;
  balance: string;
  dueLabel: string;
  howTitle: string;
  bank: string;
  reference: string;
  card: string;
  cash: string;
  noteTitle: string;
  noteText: string; // {band}
  footer: string; // {band} {to}
  paidOf: string; // {paid} {total}
}

export const QUOTE_BALANCE_STRINGS: Record<QuoteEmailLang, BalanceStrings> = {
  en: {
    subject: { sent: "{band} — Balance for {ref}", updated: "{band} — Updated balance for {ref}", reminder: "Reminder: balance for {ref} from {band}" },
    preheader: {
      sent: "Thank you! The balance for {event} is {amount}. Bank details and the other ways to pay are inside.",
      updated: "{band} updated the balance for {event}: {amount}.",
      reminder: "A friendly reminder: the balance of {amount} for {event} is still open.",
    },
    kicker: "Balance · {ref}",
    headline: { sent: "Your balance\nis ready.", updated: "Balance\nupdated.", reminder: "A friendly\nreminder." },
    intro: {
      sent: "Thank you for choosing {band}! Here is the balance for {event}: {amount}.",
      updated: "{band} updated the balance for {event}: {amount}. The page always shows the latest amount.",
      reminder: "A friendly reminder: the balance of {amount} for {event} is still open.",
    },
    dueBy: "Please pay by {date}.",
    cta: "See how to pay",
    event: "Event",
    date: "Date",
    total: "Agreed total",
    received: "Already paid",
    balance: "Balance due",
    dueLabel: "Due by",
    howTitle: "How to pay",
    bank: "Bank transfer",
    reference: "Reference",
    card: "By card: use the card button on the page.",
    cash: "Cash",
    noteTitle: "Already paid?",
    noteText: "Then you can ignore this email: {band} marks the balance as received and the page will say so.",
    footer: "You’re getting this because {band} sent the balance of a quote to {to} through BandWith. BandWith does not take payments: you pay {band} directly. To write to {band}, use the quote page.",
    paidOf: "Paid {paid} of {total}",
  },
  it: {
    subject: { sent: "{band} — Saldo del preventivo {ref}", updated: "{band} — Saldo aggiornato del preventivo {ref}", reminder: "Promemoria: saldo del preventivo {ref} di {band}" },
    preheader: {
      sent: "Grazie! Il saldo per {event} è di {amount}. Dentro trovi le coordinate bancarie e gli altri modi per pagare.",
      updated: "{band} ha aggiornato il saldo per {event}: {amount}.",
      reminder: "Un piccolo promemoria: il saldo di {amount} per {event} è ancora aperto.",
    },
    kicker: "Saldo · {ref}",
    headline: { sent: "Il tuo\nsaldo.", updated: "Saldo\naggiornato.", reminder: "Un piccolo\npromemoria." },
    intro: {
      sent: "Grazie per aver scelto {band}! Ecco il saldo per {event}: {amount}.",
      updated: "{band} ha aggiornato il saldo per {event}: {amount}. La pagina mostra sempre l’importo più recente.",
      reminder: "Un piccolo promemoria: il saldo di {amount} per {event} è ancora aperto.",
    },
    dueBy: "Da pagare entro il {date}.",
    cta: "Come pagare",
    event: "Evento",
    date: "Data",
    total: "Totale concordato",
    received: "Già pagato",
    balance: "Saldo da pagare",
    dueLabel: "Entro il",
    howTitle: "Come pagare",
    bank: "Bonifico bancario",
    reference: "Causale",
    card: "Con carta: usa il pulsante per la carta sulla pagina.",
    cash: "Contanti",
    noteTitle: "Hai già pagato?",
    noteText: "Allora puoi ignorare questa email: {band} segna il saldo come ricevuto e la pagina lo mostrerà.",
    footer: "Ricevi questa email perché {band} ha inviato il saldo di un preventivo a {to} tramite BandWith. BandWith non riceve pagamenti: paga direttamente {band}. Per scrivere a {band} usa la pagina del preventivo.",
    paidOf: "Pagato {paid} su {total}",
  },
  es: {
    subject: { sent: "{band} — Saldo del presupuesto {ref}", updated: "{band} — Saldo actualizado del presupuesto {ref}", reminder: "Recordatorio: saldo del presupuesto {ref} de {band}" },
    preheader: {
      sent: "¡Gracias! El saldo de {event} es de {amount}. Dentro tienes los datos bancarios y las otras formas de pago.",
      updated: "{band} ha actualizado el saldo de {event}: {amount}.",
      reminder: "Un recordatorio amable: el saldo de {amount} de {event} sigue pendiente.",
    },
    kicker: "Saldo · {ref}",
    headline: { sent: "Tu saldo\nestá listo.", updated: "Saldo\nactualizado.", reminder: "Un recordatorio\namable." },
    intro: {
      sent: "¡Gracias por elegir a {band}! Aquí tienes el saldo de {event}: {amount}.",
      updated: "{band} ha actualizado el saldo de {event}: {amount}. La página siempre muestra el importe más reciente.",
      reminder: "Un recordatorio amable: el saldo de {amount} de {event} sigue pendiente.",
    },
    dueBy: "Por favor, paga antes del {date}.",
    cta: "Cómo pagar",
    event: "Evento",
    date: "Fecha",
    total: "Total acordado",
    received: "Ya pagado",
    balance: "Saldo pendiente",
    dueLabel: "Antes del",
    howTitle: "Cómo pagar",
    bank: "Transferencia bancaria",
    reference: "Concepto",
    card: "Con tarjeta: usa el botón de la tarjeta en la página.",
    cash: "Efectivo",
    noteTitle: "¿Ya has pagado?",
    noteText: "Entonces puedes ignorar este email: {band} marca el saldo como recibido y la página lo indicará.",
    footer: "Recibes este email porque {band} envió el saldo de un presupuesto a {to} a través de BandWith. BandWith no cobra pagos: pagas directamente a {band}. Para escribir a {band}, usa la página del presupuesto.",
    paidOf: "Pagado {paid} de {total}",
  },
  fr: {
    subject: { sent: "{band} — Solde du devis {ref}", updated: "{band} — Solde mis à jour du devis {ref}", reminder: "Rappel : solde du devis {ref} de {band}" },
    preheader: {
      sent: "Merci ! Le solde pour {event} est de {amount}. Les coordonnées bancaires et les autres moyens de paiement sont à l’intérieur.",
      updated: "{band} a mis à jour le solde pour {event} : {amount}.",
      reminder: "Petit rappel : le solde de {amount} pour {event} est toujours ouvert.",
    },
    kicker: "Solde · {ref}",
    headline: { sent: "Votre solde\nest prêt.", updated: "Solde\nmis à jour.", reminder: "Petit\nrappel." },
    intro: {
      sent: "Merci d’avoir choisi {band} ! Voici le solde pour {event} : {amount}.",
      updated: "{band} a mis à jour le solde pour {event} : {amount}. La page affiche toujours le montant le plus récent.",
      reminder: "Petit rappel : le solde de {amount} pour {event} est toujours ouvert.",
    },
    dueBy: "À régler avant le {date}.",
    cta: "Comment payer",
    event: "Événement",
    date: "Date",
    total: "Total convenu",
    received: "Déjà payé",
    balance: "Solde à payer",
    dueLabel: "Avant le",
    howTitle: "Comment payer",
    bank: "Virement bancaire",
    reference: "Référence",
    card: "Par carte : utilisez le bouton de paiement par carte sur la page.",
    cash: "Espèces",
    noteTitle: "Déjà payé ?",
    noteText: "Vous pouvez alors ignorer cet email : {band} marque le solde comme reçu et la page l’indiquera.",
    footer: "Vous recevez cet email car {band} a envoyé le solde d’un devis à {to} via BandWith. BandWith n’encaisse aucun paiement : vous payez directement {band}. Pour écrire à {band}, utilisez la page du devis.",
    paidOf: "Payé {paid} sur {total}",
  },
  de: {
    subject: { sent: "{band} — Restbetrag zum Angebot {ref}", updated: "{band} — Aktualisierter Restbetrag zum Angebot {ref}", reminder: "Erinnerung: Restbetrag zum Angebot {ref} von {band}" },
    preheader: {
      sent: "Danke! Der Restbetrag für {event} beträgt {amount}. Bankverbindung und weitere Zahlungswege findest du hier.",
      updated: "{band} hat den Restbetrag für {event} aktualisiert: {amount}.",
      reminder: "Eine freundliche Erinnerung: Der Restbetrag von {amount} für {event} ist noch offen.",
    },
    kicker: "Restbetrag · {ref}",
    headline: { sent: "Dein Rest-\nbetrag.", updated: "Restbetrag\naktualisiert.", reminder: "Eine kleine\nErinnerung." },
    intro: {
      sent: "Danke, dass du dich für {band} entschieden hast! Hier ist der Restbetrag für {event}: {amount}.",
      updated: "{band} hat den Restbetrag für {event} aktualisiert: {amount}. Die Seite zeigt immer den aktuellen Betrag.",
      reminder: "Eine freundliche Erinnerung: Der Restbetrag von {amount} für {event} ist noch offen.",
    },
    dueBy: "Bitte bis zum {date} bezahlen.",
    cta: "So bezahlst du",
    event: "Veranstaltung",
    date: "Datum",
    total: "Vereinbarte Summe",
    received: "Bereits bezahlt",
    balance: "Offener Betrag",
    dueLabel: "Fällig bis",
    howTitle: "So bezahlst du",
    bank: "Überweisung",
    reference: "Verwendungszweck",
    card: "Mit Karte: Nutz die Schaltfläche für die Kartenzahlung auf der Seite.",
    cash: "Bar",
    noteTitle: "Schon bezahlt?",
    noteText: "Dann kannst du diese E-Mail ignorieren: {band} markiert den Restbetrag als erhalten, und die Seite zeigt es an.",
    footer: "Du erhältst diese E-Mail, weil {band} über BandWith den Restbetrag eines Angebots an {to} gesendet hat. BandWith nimmt keine Zahlungen an: Du bezahlst {band} direkt. Um {band} zu schreiben, nutz die Angebotsseite.",
    paidOf: "{paid} von {total} bezahlt",
  },
  pt: {
    subject: { sent: "{band} — Saldo do orçamento {ref}", updated: "{band} — Saldo atualizado do orçamento {ref}", reminder: "Lembrete: saldo do orçamento {ref} de {band}" },
    preheader: {
      sent: "Obrigado! O saldo de {event} é {amount}. Os dados bancários e as outras formas de pagamento estão aqui dentro.",
      updated: "{band} atualizou o saldo de {event}: {amount}.",
      reminder: "Um lembrete gentil: o saldo de {amount} de {event} ainda está em aberto.",
    },
    kicker: "Saldo · {ref}",
    headline: { sent: "Seu saldo\nestá pronto.", updated: "Saldo\natualizado.", reminder: "Um lembrete\ngentil." },
    intro: {
      sent: "Obrigado por escolher {band}! Aqui está o saldo de {event}: {amount}.",
      updated: "{band} atualizou o saldo de {event}: {amount}. A página sempre mostra o valor mais recente.",
      reminder: "Um lembrete gentil: o saldo de {amount} de {event} ainda está em aberto.",
    },
    dueBy: "Por favor, pague até {date}.",
    cta: "Como pagar",
    event: "Evento",
    date: "Data",
    total: "Total combinado",
    received: "Já pago",
    balance: "Saldo a pagar",
    dueLabel: "Até",
    howTitle: "Como pagar",
    bank: "Transferência bancária",
    reference: "Referência",
    card: "Com cartão: use o botão de pagamento com cartão na página.",
    cash: "Dinheiro",
    noteTitle: "Já pagou?",
    noteText: "Então pode ignorar este e-mail: {band} marca o saldo como recebido e a página vai mostrar isso.",
    footer: "Você está recebendo este e-mail porque {band} enviou o saldo de um orçamento para {to} pelo BandWith. O BandWith não recebe pagamentos: você paga {band} diretamente. Para escrever para {band}, use a página do orçamento.",
    paidOf: "Pago {paid} de {total}",
  },
};

/** The balance as the page stores it (quote_links.balance, src/quote/types.ts ClientBalance). */
export interface QuoteBalanceData {
  currency?: unknown;
  total?: unknown;
  received?: unknown;
  amount?: unknown;
  amountLabel?: unknown;
  dueDate?: unknown;
  reference?: unknown;
  bank?: unknown;
  stripeUrl?: unknown;
  cash?: unknown;
}

export interface QuoteBalanceEmailInput {
  kind: QuoteBalanceKind;
  lang: QuoteEmailLang;
  band: string;
  ref: string;
  event: string;
  date: string; // the gig date, already formatted
  clientName: string;
  to: string;
  url: string;
  balance: QuoteBalanceData;
  brand?: QuoteEmailBrand | null;
}

const plain = (v: unknown, max = 300) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, max) : "");
/** An amount in the client's language ("1.171 €", "€1,171"). */
export const quoteEmailMoney = (v: unknown, currency: string, locale: string) => {
  const n = Number(v);
  if (!isFinite(n)) return "";
  try {
    // Whole amounts without cents; otherwise always two digits ("€1,171.20", never "€1,171.2").
    const digits = Number.isInteger(n) ? 0 : 2;
    return new Intl.NumberFormat(locale, { style: "currency", currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
};

/** Template variables for "quote-balance" (raw values; renderEmail escapes them). */
export function quoteBalanceEmailVars(i: QuoteBalanceEmailInput): Record<string, string> {
  const s = QUOTE_BALANCE_STRINGS[i.lang];
  const base = QUOTE_EMAIL_STRINGS[i.lang];
  const b = i.balance ?? {};
  const currency = /^[A-Z]{3}$/.test(String(b.currency ?? "")) ? String(b.currency) : "EUR";
  const amount = plain(b.amountLabel, 40) || quoteEmailMoney(b.amount, currency, base.locale);
  const v = { band: i.band, ref: i.ref, event: i.event, to: i.to, amount };
  const greet = i.clientName ? fill(base.greet, { name: i.clientName }) : base.greetNoName;
  const due = quoteEmailDate(b.dueDate, i.lang);
  const paid = (Array.isArray(b.received) ? b.received : [])
    .reduce((sum: number, r: { amount?: unknown }) => sum + (Number(r?.amount) || 0), 0);

  const how: string[] = [];
  const bank = (Array.isArray(b.bank) ? b.bank : [])
    .map((r: { label?: unknown; value?: unknown }) => [plain(r?.label, 40), plain(r?.value, 80)])
    .filter(([l, val]) => l && val)
    .slice(0, 8);
  if (bank.length) {
    how.push(
      [s.bank, ...bank.map(([l, val]) => `${l}: ${val}`), plain(b.reference, 80) ? `${s.reference}: ${plain(b.reference, 80)}` : ""]
        .filter(Boolean)
        .join("\n"),
    );
  }
  if (typeof b.stripeUrl === "string" && /^https:\/\//.test(b.stripeUrl)) how.push(s.card);
  if (plain(b.cash)) how.push(`${s.cash}: ${plain(b.cash)}`);

  return {
    Subject: fill(s.subject[i.kind], v),
    Preheader: fill(s.preheader[i.kind], v),
    Kicker: fill(s.kicker, v),
    Headline: s.headline[i.kind],
    Intro: `${greet}\n${fill(s.intro[i.kind], v)}${due ? ` ${fill(s.dueBy, { date: due })}` : ""}`,
    CtaLabel: s.cta,
    QuoteURL: i.url,
    EventLabel: s.event,
    EventName: i.event,
    DateLabel: s.date,
    EventDate: i.date || "—",
    TotalLabel: s.total,
    Total: quoteEmailMoney(b.total, currency, base.locale) || "—",
    ReceivedLabel: s.received,
    Received: paid > 0 ? quoteEmailMoney(paid, currency, base.locale) : "—",
    BalanceLabel: s.balance,
    Balance: amount || "—",
    DueLabel: s.dueLabel,
    DueDate: due || "—",
    HowTitle: s.howTitle,
    HowText: how.join("\n\n") || "—",
    NoteTitle: s.noteTitle,
    NoteText: fill(s.noteText, v),
    FallbackTitle: base.fallbackTitle,
    FallbackText: base.fallbackText,
    FooterReason: fill(s.footer, v),
    To: i.to,
    ...ticketVars(i.band, i.brand, "invoice"),
    PaidOf: paid > 0 ? fill(s.paidOf, { paid: quoteEmailMoney(paid, currency, base.locale), total: quoteEmailMoney(b.total, currency, base.locale) }) : "",
  };
}
