// The words of /unsubscribe.html, for a musician who has the app: as the app speaks to them (tu, du, você),
// with its own names for Settings, Notifications and Product news.
export interface UnsubscribeStrings {
  title: string;
  kicker: string;
  ask: string;
  askBody: string;
  unsubscribe: string;
  done: string;
  doneTitle: string;
  doneBody: string;
  open: string;
  invalid: string;
  invalidTitle: string;
  invalidBody: string;
  error: string;
}
export type UnsubscribeLang = 'en' | 'it' | 'es' | 'fr' | 'de' | 'pt';

export const UNSUBSCRIBE_STRINGS: Record<UnsubscribeLang, UnsubscribeStrings> = {
  en: {
    title: 'Unsubscribe · BandWith',
    kicker: 'BandWith · Product news',
    ask: 'Unsubscribe?',
    askBody: 'You’ll stop getting “What’s new in BandWith” emails. Invites and band emails keep coming.',
    unsubscribe: 'Unsubscribe',
    done: 'Done',
    doneTitle: 'You’re unsubscribed.',
    doneBody: 'No more product news. Changed your mind? Turn it back on in Settings, under Notifications.',
    open: 'Open BandWith',
    invalid: 'Link not valid',
    invalidTitle: 'This link doesn’t work.',
    invalidBody: 'Use the Unsubscribe link from your latest email, or turn product news off in Settings, under Notifications.',
    error: 'Something went wrong. Please try again in a moment.',
  },
  it: {
    title: 'Annulla iscrizione · BandWith',
    kicker: 'BandWith · Novità del prodotto',
    ask: 'Annullare l’iscrizione?',
    askBody: 'Non riceverai più le email sulle novità di BandWith. Gli inviti e le email delle band continuano ad arrivare.',
    unsubscribe: 'Annulla iscrizione',
    done: 'Fatto',
    doneTitle: 'Iscrizione annullata.',
    doneBody: 'Niente più novità del prodotto. Hai cambiato idea? Riattivale in Impostazioni, alla voce Notifiche.',
    open: 'Apri BandWith',
    invalid: 'Link non valido',
    invalidTitle: 'Questo link non funziona.',
    invalidBody: 'Usa il link per annullare l’iscrizione dell’ultima email, o disattiva le novità del prodotto in Impostazioni, alla voce Notifiche.',
    error: 'Qualcosa è andato storto. Riprova tra un momento.',
  },
  es: {
    title: 'Darse de baja · BandWith',
    kicker: 'BandWith · Novedades del producto',
    ask: '¿Darte de baja?',
    askBody: 'Dejarás de recibir los correos con las novedades de BandWith. Las invitaciones y los correos de las bandas siguen llegando.',
    unsubscribe: 'Darse de baja',
    done: 'Listo',
    doneTitle: 'Te has dado de baja.',
    doneBody: 'No más novedades del producto. ¿Has cambiado de idea? Vuelve a activarlas en Ajustes, en Notificaciones.',
    open: 'Abrir BandWith',
    invalid: 'Enlace no válido',
    invalidTitle: 'Este enlace no funciona.',
    invalidBody: 'Usa el enlace para darte de baja del último correo, o desactiva las novedades del producto en Ajustes, en Notificaciones.',
    error: 'Algo salió mal. Inténtalo de nuevo en un momento.',
  },
  fr: {
    title: 'Se désabonner · BandWith',
    kicker: 'BandWith · Nouveautés',
    ask: 'Te désabonner ?',
    askBody: 'Tu ne recevras plus les e-mails sur les nouveautés de BandWith. Les invitations et les e-mails des groupes continuent d’arriver.',
    unsubscribe: 'Se désabonner',
    done: 'C’est fait',
    doneTitle: 'Désabonnement confirmé.',
    doneBody: 'Plus de nouveautés. Tu as changé d’avis ? Réactive-les dans Réglages, sous Notifications.',
    open: 'Ouvrir BandWith',
    invalid: 'Lien non valide',
    invalidTitle: 'Ce lien ne fonctionne pas.',
    invalidBody: 'Utilise le lien de désabonnement de ton dernier e-mail, ou désactive les nouveautés dans Réglages, sous Notifications.',
    error: 'Un problème est survenu. Réessaie dans un instant.',
  },
  de: {
    title: 'Abbestellen · BandWith',
    kicker: 'BandWith · Produktneuigkeiten',
    ask: 'Abbestellen?',
    askBody: 'Du bekommst keine E-Mails mehr zu Neuigkeiten von BandWith. Einladungen und E-Mails deiner Bands kommen weiterhin.',
    unsubscribe: 'Abbestellen',
    done: 'Fertig',
    doneTitle: 'Du hast abbestellt.',
    doneBody: 'Keine Produktneuigkeiten mehr. Anders überlegt? Schalte sie in den Einstellungen unter Mitteilungen wieder ein.',
    open: 'BandWith öffnen',
    invalid: 'Link ungültig',
    invalidTitle: 'Dieser Link funktioniert nicht.',
    invalidBody: 'Nimm den Link zum Abbestellen aus deiner letzten E-Mail, oder schalte die Produktneuigkeiten in den Einstellungen unter Mitteilungen aus.',
    error: 'Etwas ist schiefgelaufen. Bitte versuch es gleich noch einmal.',
  },
  pt: {
    title: 'Descadastrar · BandWith',
    kicker: 'BandWith · Novidades do produto',
    ask: 'Quer se descadastrar?',
    askBody: 'Você não vai mais receber os e-mails com as novidades do BandWith. Os convites e os e-mails das bandas continuam chegando.',
    unsubscribe: 'Descadastrar',
    done: 'Pronto',
    doneTitle: 'Você se descadastrou.',
    doneBody: 'Sem mais novidades do produto. Mudou de ideia? Ative de novo em Ajustes, em Notificações.',
    open: 'Abrir o BandWith',
    invalid: 'Link inválido',
    invalidTitle: 'Este link não funciona.',
    invalidBody: 'Use o link para se descadastrar do seu último e-mail, ou desative as novidades do produto em Ajustes, em Notificações.',
    error: 'Algo deu errado. Tente de novo em instantes.',
  },
};

/** The first language the page has: the link's own (`l`, as in its siblings) if there is one, then the browser's. */
export function pickUnsubscribeLang(preferred: readonly string[]): UnsubscribeLang {
  for (const raw of preferred) {
    const code = raw.slice(0, 2).toLowerCase();
    if (code in UNSUBSCRIBE_STRINGS) return code as UnsubscribeLang;
  }
  return 'en';
}
