/**
 * The guide inside the iPhone and iPad app (App Review Guideline 2.3.10: an
 * iOS app doesn't talk about other mobile platforms), and inside the Google
 * Play app (forPlay: only the ways to pay on the web are left out). The website
 * keeps the full text; this file is loaded only when the app opens the guide
 * with `os=ios` or `os=android` (src/lib/academy.ts).
 *
 * - The "On Android" article, the rows and items about Android only, and the
 *   search words that name another platform are left out.
 * - A sentence about more than one platform says the part that is true here:
 *   EDITS holds what to find in it and what to say instead, per language.
 * - Nothing about buying or managing a plan outside the App Store (Guideline
 *   3.1.1): PLAN_EDITS.
 *
 * src/lib/__tests__/academyIos.test.ts fails when a new text names another
 * platform, or when an edit no longer finds its sentence.
 */
import type { AreaModule, Article, Block } from './types';

type Lang = 'en' | 'it' | 'es' | 'fr' | 'de' | 'pt';

/** What must not be read in the iOS app, in any language. */
export const OTHER_PLATFORMS = /android|google\s*play|play\s*store|\bapk\b|testflight|surface duo|samsung|galaxy|keystore/i;

/** The button for a plan paid on the web, by its name in each language: the iOS app never shows it (PlanSection, checkoutHere). */
export const WEB_BILLING = /manage billing|gestisci pagamento|gestionar el pago|gérer le paiement|zahlung verwalten|gerenciar pagamento/i;

/** Articles about another platform. */
export const DROP_ARTICLES = ['android-app'];

/** List items, table and device rows about another platform, or about paying on the web: `<article>/<block>.<index>`. */
export const DROP_ITEMS = ['back-behaviour/1.5', 'device-differences/1.7', 'choose-a-plan/1.0', 'live-v2-screen/5.1', 'live-lock/5.1'];

type Edit = [find: string, say: string];

/** Per sentence (`<article>/<block>`, plus `.<index>` inside a list, role or device rows; `<article>/summary`). */
export const EDITS: Record<string, Record<Lang, Edit>> = {
  'app-lock/6': {
    en: [' (Recents on Android)', ''],
    it: [' (Recenti su Android)', ''],
    es: [' (Recientes en Android)', ''],
    fr: [' (Récents sur Android)', ''],
    de: [' (unter Android „Zuletzt verwendet“)', ''],
    pt: [' (Recentes no Android)', ''],
  },
  'quick-sign-in/0': {
    en: ['(Keychain or Keystore)', '(Keychain)'],
    it: ['Portachiavi o Keystore', 'Portachiavi'],
    es: ['Keychain o Keystore', 'Keychain'],
    fr: ['Trousseau ou Keystore', 'Trousseau'],
    de: ['Schlüsselbund oder Keystore', 'Schlüsselbund'],
    pt: ['Keychain ou Keystore', 'Keychain'],
  },
  'back-behaviour/3.2': {
    en: ["the browser's Back works like Android Back but never exits;", "the browser's Back closes one layer at a time;"],
    it: ['Indietro del browser funziona come Indietro di Android ma non chiude mai l’app;', 'Indietro del browser chiude un livello alla volta;'],
    es: ['el Atrás del navegador funciona como el Atrás de Android, pero nunca cierra la app;', 'el Atrás del navegador cierra una capa cada vez;'],
    fr: ['le Retour du navigateur fonctionne comme le Retour Android mais ne quitte jamais l’app ;', 'le Retour du navigateur ferme une couche à la fois ;'],
    de: ['Im Web funktioniert „Zurück“ im Browser wie Zurück unter Android, beendet aber nie etwas;', 'Im Web schließt „Zurück“ im Browser eine Ebene nach der anderen;'],
    pt: ['o Voltar do navegador funciona como o Voltar do Android, mas nunca fecha o app;', 'o Voltar do navegador fecha uma camada por vez;'],
  },
  'calendar-sync/2': {
    en: ['Google Calendar (Android and the web)', 'Google Calendar (in the browser)'],
    it: ['Google Calendar (Android e web)', 'Google Calendar (nel browser)'],
    es: ['Google Calendar (Android y la web)', 'Google Calendar (en el navegador)'],
    fr: ['Google Agenda (Android et le web)', 'Google Agenda (dans le navigateur)'],
    de: ['Google Kalender (Android und Web)', 'Google Kalender (im Browser)'],
    pt: ['Google Agenda (Android e web)', 'Google Agenda (no navegador)'],
  },
  'privacy-and-account-settings/1.1': {
    en: ['(Android and iOS apps only)', '(phone and tablet apps only)'],
    it: ['(solo app Android e iOS)', '(solo app per telefono e tablet)'],
    es: ['(solo apps de Android e iOS)', '(solo apps de móvil y tablet)'],
    fr: ['(apps Android et iOS uniquement)', '(apps pour téléphone et tablette uniquement)'],
    de: ['(nur Android- und iOS-Apps)', '(nur Handy- und Tablet-Apps)'],
    pt: ['(só apps Android e iOS)', '(só apps de celular e tablet)'],
  },
  'delete-your-account/2': {
    en: ['in the App Store or Google Play', 'in an app store'],
    it: ['su App Store o Google Play', 'in uno store di app'],
    es: ['en el App Store o Google Play', 'en una tienda de apps'],
    fr: ['sur l’App Store ou Google Play', 'dans une boutique d’apps'],
    de: ['über den App Store oder Google Play', 'über einen App-Store'],
    pt: ['na App Store ou no Google Play', 'em uma loja de apps'],
  },
  'device-differences/4': {
    en: ['[[duo-landscape]], [[android-app]] and', '[[duo-landscape]] and'],
    it: ['[[duo-landscape]], [[android-app]] e', '[[duo-landscape]] e'],
    es: ['[[duo-landscape]], [[android-app]] y', '[[duo-landscape]] y'],
    fr: ['[[duo-landscape]], [[android-app]] et', '[[duo-landscape]] et'],
    de: ['[[duo-landscape]], [[android-app]] und', '[[duo-landscape]] und'],
    pt: ['[[duo-landscape]], [[android-app]] e', '[[duo-landscape]] e'],
  },
  'iphone-and-android-phones/0': {
    en: ['with their close button, by swiping them down, or with Back on Android.', 'with their close button or by swiping them down.'],
    it: ['con il loro pulsante di chiusura, trascinandoli giù o con Indietro su Android.', 'con il loro pulsante di chiusura o trascinandoli giù.'],
    es: ['con su botón de cerrar, deslizándolas hacia abajo o con Atrás en Android.', 'con su botón de cerrar o deslizándolas hacia abajo.'],
    fr: ['avec leur bouton de fermeture, en les faisant glisser vers le bas, ou avec Retour sur Android.', 'avec leur bouton de fermeture ou en les faisant glisser vers le bas.'],
    de: ['mit ihrem Schließen-Button, durch Wischen nach unten oder unter Android mit Zurück.', 'mit ihrem Schließen-Button oder durch Wischen nach unten.'],
    pt: ['com o botão de fechar, deslizando para baixo ou com Voltar no Android.', 'com o botão de fechar ou deslizando para baixo.'],
  },
  'using-the-web-app/2': {
    en: ["The browser's Back works like Android Back, but never closes anything outside the app;", "The browser's Back closes one layer at a time and nothing outside the app;"],
    it: ['Indietro del browser funziona come Indietro di Android, ma non chiude mai nulla fuori dall’app;', 'Indietro del browser chiude un livello alla volta e nulla fuori dall’app;'],
    es: ['El Atrás del navegador funciona como el Atrás de Android, pero nunca cierra nada fuera de la app;', 'El Atrás del navegador cierra una capa cada vez y nada fuera de la app;'],
    fr: ['Le Retour du navigateur fonctionne comme le Retour Android, mais ne ferme jamais rien en dehors de l’app ;', 'Le Retour du navigateur ferme une couche à la fois et rien en dehors de l’app ;'],
    de: ['„Zurück“ im Browser funktioniert wie Zurück unter Android, schließt aber nie etwas außerhalb der App;', '„Zurück“ im Browser schließt eine Ebene nach der anderen und nichts außerhalb der App;'],
    pt: ['O Voltar do navegador funciona como o Voltar do Android, mas nunca fecha nada fora do app;', 'O Voltar do navegador fecha uma camada por vez e nada fora do app;'],
  },
  'stage-bluetooth-sync/2.0': {
    en: ['**Open Settings** on iPhone and iPad, **Allow** on Android.', '**Open Settings**.'],
    it: ['**Apri Impostazioni** su iPhone e iPad, **Consenti** su Android.', '**Apri Impostazioni**.'],
    es: ['**Abrir Ajustes** en iPhone y iPad, **Permitir** en Android.', '**Abrir Ajustes**.'],
    fr: ['**Ouvrir Réglages** sur iPhone et iPad, **Autoriser** sur Android.', '**Ouvrir Réglages**.'],
    de: ['**Einstellungen öffnen** auf iPhone und iPad, **Erlauben** auf Android.', '**Einstellungen öffnen**.'],
    pt: ['**Abrir Ajustes** no iPhone e no iPad, **Permitir** no Android.', '**Abrir Ajustes**.'],
  },
  'stage-bluetooth-sync/2.1': {
    en: ['** on iPhone and iPad. On Android it says **Bluetooth is off: turn it on to stay in sync without internet.**, with a **Turn on** button.', '** on iPhone and iPad.'],
    it: ['** su iPhone e iPad. Su Android dice **Bluetooth spento: attivalo per restare sincronizzato senza internet.**, con il pulsante **Attiva**.', '** su iPhone e iPad.'],
    es: ['** en iPhone y iPad. En Android dice **El Bluetooth está apagado: actívalo para seguir sincronizado sin internet.**, con el botón **Activar**.', '** en iPhone y iPad.'],
    fr: ['** sur iPhone et iPad. Sur Android, la ligne indique **Le Bluetooth est désactivé : active-le pour rester synchronisé sans internet.**, avec un bouton **Activer**.', '** sur iPhone et iPad.'],
    de: ['** auf iPhone und iPad. Auf Android steht dort **Bluetooth ist aus: schalte es ein, um ohne Internet synchron zu bleiben.**, mit dem Button **Einschalten**.', '** auf iPhone und iPad.'],
    pt: ['** no iPhone e no iPad. No Android ela diz **O Bluetooth está desligado: ative-o para continuar sincronizado sem internet.**, com o botão **Ativar**.', '** no iPhone e no iPad.'],
  },
  'choose-a-plan/1.1': {
    en: ['your App Store or Google Play account', 'your App Store account'],
    it: ['tuo account App Store o Google Play', 'tuo account App Store'],
    es: ['tu cuenta de App Store o de Google Play', 'tu cuenta de App Store'],
    fr: ['ton compte App Store ou Google Play', 'ton compte App Store'],
    de: ['dein Konto im App Store oder bei Google Play', 'dein Konto im App Store'],
    pt: ['sua conta da App Store ou do Google Play', 'sua conta da App Store'],
  },
  'bandleader-plan/3.0': {
    en: ['A Pro you pay on the web or in Google Play is canceled first', 'Any other Pro you pay for is canceled first'],
    it: ['Un Pro pagato sul web o su Google Play va annullato prima', 'Ogni altro Pro che paghi va annullato prima'],
    es: ['Un Pro que pagas en la web o en Google Play se cancela primero', 'Cualquier otro Pro que pagas se cancela primero'],
    fr: ['Un Pro payé sur le web ou sur Google Play s’annule d’abord', 'Tout autre Pro que tu paies s’annule d’abord'],
    de: ['Ein Pro, das du im Web oder bei Google Play bezahlst, kündigst du zuerst', 'Jedes andere Pro, das du bezahlst, kündigst du zuerst'],
    pt: ['Um Pro pago na web ou no Google Play é cancelado antes', 'Qualquer outro Pro que você paga é cancelado antes'],
  },
  'stage-mode-on-devices/1': {
    en: ['Android Back and Escape close the song screen first,', 'Escape closes the song screen first,'],
    it: ['Il tasto Indietro di Android ed Esc chiudono prima la schermata del brano,', 'Esc chiude prima la schermata del brano,'],
    es: ['Atrás en Android y Escape salen primero de la pantalla de la canción,', 'Escape sale primero de la pantalla de la canción,'],
    fr: ['Le bouton Retour d’Android et Échap quittent d’abord l’écran du morceau,', 'Échap quitte d’abord l’écran du morceau,'],
    de: ['Zurück auf Android und Escape verlassen zuerst den Song-Bildschirm,', 'Escape verlässt zuerst den Song-Bildschirm,'],
    pt: ['O Voltar do Android e o Esc saem primeiro da tela da música,', 'O Esc sai primeiro da tela da música,'],
  },
};

/**
 * Same idea, for what must not be read about money: buying or managing a plan
 * outside the App Store (App Review Guideline 3.1.1). Said after EDITS.
 */
export const PLAN_EDITS: Record<string, Record<Lang, Edit>> = {
  'delete-your-account/2': {
    en: ['a Pro paid on the web is canceled with the account', 'any other Pro you pay for is canceled with the account'],
    it: ['un Pro pagato sul web viene annullato insieme all’account', 'ogni altro Pro che paghi viene annullato insieme all’account'],
    es: ['un Pro pagado en la web se cancela con la cuenta', 'cualquier otro Pro que pagues se cancela con la cuenta'],
    fr: ['un Pro payé sur le web est annulé avec le compte', 'tout autre Pro que tu paies est annulé avec le compte'],
    de: ['ein im Web bezahltes Pro wird mit dem Konto gekündigt', 'jedes andere Pro, das du bezahlst, wird mit dem Konto gekündigt'],
    pt: ['um Pro pago na web é cancelado junto com a conta', 'qualquer outro Pro que você paga é cancelado junto com a conta'],
  },
  'plan-screen/2.6': {
    en: ['For whoever pays, an admin or not: **Manage billing** or **Manage subscription**.', 'For whoever pays in the App Store, an admin or not: **Manage subscription**.'],
    it: ['Per chi paga, admin o no: **Gestisci pagamento** o **Gestisci abbonamento**.', 'Per chi paga nell’App Store, admin o no: **Gestisci abbonamento**.'],
    es: ['Para quien paga, sea admin o no: **Gestionar el pago** o **Gestionar suscripción**.', 'Para quien paga en el App Store, sea admin o no: **Gestionar suscripción**.'],
    fr: ['Pour la personne qui paie, admin ou non : **Gérer le paiement** ou **Gérer l’abonnement**.', 'Pour la personne qui paie sur l’App Store, admin ou non : **Gérer l’abonnement**.'],
    de: ['Für die Person, die zahlt, ob Admin oder nicht: **Zahlung verwalten** oder **Abo verwalten**.', 'Für die Person, die im App Store zahlt, ob Admin oder nicht: **Abo verwalten**.'],
    pt: ['Para quem paga, admin ou não: **Gerenciar pagamento** ou **Gerenciar assinatura**.', 'Para quem paga na App Store, admin ou não: **Gerenciar assinatura**.'],
  },
  'plan-screen/3.1': {
    en: ['A member who pays for the band reads “Paid by you.” and gets **Manage billing** or **Manage subscription**.', 'A member who pays for the band in the App Store reads “Paid by you.” and gets **Manage subscription**.'],
    it: ['Un membro che paga per la band legge “Pagato da te.” e ha **Gestisci pagamento** o **Gestisci abbonamento**.', 'Un membro che paga per la band nell’App Store legge “Pagato da te.” e ha **Gestisci abbonamento**.'],
    es: ['Un miembro que paga por la banda lee «Lo pagas tú.» y tiene **Gestionar el pago** o **Gestionar suscripción**.', 'Un miembro que paga por la banda en el App Store lee «Lo pagas tú.» y tiene **Gestionar suscripción**.'],
    fr: ['Un membre qui paie pour le groupe lit « Payé par toi. » et a **Gérer le paiement** ou **Gérer l’abonnement**.', 'Un membre qui paie pour le groupe sur l’App Store lit « Payé par toi. » et a **Gérer l’abonnement**.'],
    de: ['Ein Mitglied, das für die Band zahlt, liest „Von dir bezahlt.“ und bekommt **Zahlung verwalten** oder **Abo verwalten**.', 'Ein Mitglied, das für die Band im App Store zahlt, liest „Von dir bezahlt.“ und bekommt **Abo verwalten**.'],
    pt: ['Um membro que paga pela banda lê “Pago por você.” e tem **Gerenciar pagamento** ou **Gerenciar assinatura**.', 'Um membro que paga pela banda na App Store lê “Pago por você.” e tem **Gerenciar assinatura**.'],
  },
  'choose-a-plan/summary': {
    en: ['on the web or in the phone and tablet apps', 'in the app'],
    it: ['sul web o nelle app per telefono e tablet', 'nell’app'],
    es: ['en la web o en las apps para teléfono y tablet', 'en la app'],
    fr: ['sur le web ou dans les apps pour téléphone et tablette', 'dans l’app'],
    de: ['im Web oder in den Apps für Handy und Tablet', 'in der App'],
    pt: ['na web ou nos apps para celular e tablet', 'no app'],
  },
  'choose-a-plan/0.1': {
    en: ['; on the web the yearly one also says how much it saves.', '.'],
    it: ['; sul web quello annuale dice anche quanto risparmi.', '.'],
    es: ['; en la web el anual también dice cuánto ahorras.', '.'],
    fr: [' ; sur le web, l’annuel indique aussi l’économie.', '.'],
    de: ['; im Web sagt der Jahres-Button auch, wie viel du sparst.', '.'],
    pt: ['; na web o anual também diz quanto você economiza.', '.'],
  },
  'choose-a-plan/2.0': {
    en: ['Whoever pays sees **Manage billing** (plans paid on the web) or **Manage subscription** (plans paid in a store). Change the card, switch', 'Whoever pays in the App Store sees **Manage subscription**. Switch'],
    it: ['Chi paga vede **Gestisci pagamento** (piani pagati sul web) o **Gestisci abbonamento** (piani pagati in uno store). Da lì cambi la carta, passi', 'Chi paga nell’App Store vede **Gestisci abbonamento**. Da lì passi'],
    es: ['Quien paga ve **Gestionar el pago** (planes pagados en la web) o **Gestionar suscripción** (planes pagados en una tienda). Ahí puedes cambiar la tarjeta, pasar', 'Quien paga en el App Store ve **Gestionar suscripción**. Ahí puedes pasar'],
    fr: ['La personne qui paie voit **Gérer le paiement** (formules payées sur le web) ou **Gérer l’abonnement** (formules payées dans un store). C’est là que tu changes de carte, passes du mensuel', 'La personne qui paie sur l’App Store voit **Gérer l’abonnement**. C’est là que tu passes du mensuel'],
    de: ['Wer zahlt, sieht **Zahlung verwalten** (im Web bezahlte Tarife) oder **Abo verwalten** (in einem Store bezahlte Tarife). Dort änderst du die Karte, wechselst zwischen monatlich', 'Wer im App Store zahlt, sieht **Abo verwalten**. Dort wechselst du zwischen monatlich'],
    pt: ['Quem paga vê **Gerenciar pagamento** (planos pagos na web) ou **Gerenciar assinatura** (planos pagos numa loja). Ali você troca o cartão, passa', 'Quem paga na App Store vê **Gerenciar assinatura**. Ali você passa'],
  },
  'choose-a-plan/2.1': {
    en: [' On the web and in Google Play, cancel Pro first, then choose Bandleader: it covers the band when Pro ends.', ''],
    it: [' Sul web e su Google Play disdici prima Pro, poi scegli Bandleader: copre la band quando Pro finisce.', ''],
    es: [' En la web y en Google Play, cancela primero Pro y luego elige Bandleader: cubre la banda cuando termina Pro.', ''],
    fr: [' Sur le web et dans Google Play, résilie d’abord Pro, puis choisis Bandleader : il couvre le groupe quand Pro se termine.', ''],
    de: [' Im Web und bei Google Play kündigst du zuerst Pro und wählst dann Bandleader: Es deckt die Band ab, wenn Pro endet.', ''],
    pt: [' Na web e no Google Play, cancele primeiro o Pro e depois escolha o Bandleader: ele cobre a banda quando o Pro termina.', ''],
  },
};

const onlyAndroid = (devices: string[]) => devices.every((d) => d === 'android');

interface Fit {
  edits: Record<string, Record<Lang, Edit>>[];
  dropItems: string[];
  dropArticles: string[];
  /** A device this app never runs on. */
  not?: 'android';
  /** A search word this app leaves out. */
  notKeyword: (k: string) => boolean;
}

/** One area as the iOS app shows it. `lang`: the texts' language; what was left in English is edited as English. */
export const forIos = (m: AreaModule, lang: Lang): AreaModule =>
  fitArea(m, lang, {
    edits: [EDITS, PLAN_EDITS],
    dropItems: DROP_ITEMS,
    dropArticles: DROP_ARTICLES,
    not: 'android',
    notKeyword: (k) => OTHER_PLATFORMS.test(k) || WEB_BILLING.test(k),
  });

/** The App Store's words of PLAN_EDITS, said of Google Play. */
const PLAY_WORDS: Record<Lang, [RegExp, string][]> = {
  en: [[/\bin the App Store/g, 'on Google Play'], [/In the App Store/g, 'On Google Play']],
  it: [[/nell’App Store/g, 'su Google Play'], [/Nell’App Store/g, 'Su Google Play']],
  es: [[/\ben el App Store/g, 'en Google Play'], [/En el App Store/g, 'En Google Play']],
  fr: [[/\bsur l’App Store/g, 'sur Google Play'], [/Sur l’App Store/g, 'Sur Google Play']],
  de: [[/\bim App Store/g, 'bei Google Play'], [/Im App Store/g, 'Bei Google Play']],
  pt: [[/\bna App Store/g, 'no Google Play'], [/Na App Store/g, 'No Google Play']],
};
const onPlay = (lang: Lang, text: string) => PLAY_WORDS[lang].reduce((s, [from, to]) => s.replace(from, to), text);

/**
 * The same edits for the Google Play app: its plans are bought and managed on
 * Google Play, so it names no other place to pay either.
 */
export const PLAY_EDITS: Record<string, Record<Lang, Edit>> = {
  ...Object.fromEntries(
    Object.entries(PLAN_EDITS).map(([at, e]) => [at, Object.fromEntries(Object.entries(e).map(([l, [find, say]]) => [l, [find, onPlay(l as Lang, say)]])) as Record<Lang, Edit>]),
  ),
  'choose-a-plan/2.1': {
    en: ['in the App Store it starts at once. On the web and in Google Play, cancel', 'cancel'],
    it: ['nell’App Store parte subito. Sul web e su Google Play disdici', 'disdici'],
    es: ['en el App Store empieza al momento. En la web y en Google Play, cancela', 'cancela'],
    fr: ['dans l’App Store, ça commence aussitôt. Sur le web et dans Google Play, résilie', 'résilie'],
    de: ['Im App Store gilt der Wechsel sofort. Im Web und bei Google Play kündigst du zuerst Pro und wählst dann', 'Kündige zuerst Pro und wähle dann'],
    pt: ['na App Store começa na hora. Na web e no Google Play, cancele', 'cancele'],
  },
  'bandleader-plan/3.0': {
    en: ['A Pro you pay on the web or in Google Play is canceled first', 'A Pro you pay on Google Play is canceled first'],
    it: ['Un Pro pagato sul web o su Google Play va annullato prima', 'Un Pro pagato su Google Play va annullato prima'],
    es: ['Un Pro que pagas en la web o en Google Play se cancela primero', 'Un Pro que pagas en Google Play se cancela primero'],
    fr: ['Un Pro payé sur le web ou sur Google Play s’annule d’abord', 'Un Pro payé sur Google Play s’annule d’abord'],
    de: ['Ein Pro, das du im Web oder bei Google Play bezahlst, kündigst du zuerst', 'Ein Pro, das du bei Google Play bezahlst, kündigst du zuerst'],
    pt: ['Um Pro pago na web ou no Google Play é cancelado antes', 'Um Pro pago no Google Play é cancelado antes'],
  },
};

/** One area as the Google Play app shows it: everything but the ways to pay on the web. */
export const forPlay = (m: AreaModule, lang: Lang): AreaModule =>
  fitArea(m, lang, { edits: [PLAY_EDITS], dropItems: ['choose-a-plan/1.0'], dropArticles: [], notKeyword: (k) => WEB_BILLING.test(k) });

function fitArea(m: AreaModule, lang: Lang, fit: Fit): AreaModule {
  const say = (at: string, text: string): string => {
    for (const e of fit.edits.map((x) => x[at])) {
      const edit = e && [e[lang], e.en].find(([find]) => text.includes(find));
      if (edit) text = text.replace(edit[0], () => edit[1]);
    }
    return text;
  };
  const keep = (at: string, i: number) => !fit.dropItems.includes(`${at}.${i}`);

  const block = (b: Block, at: string): Block | null => {
    switch (b.type) {
      case 'p':
      case 'note':
        return { ...b, text: say(at, b.text) };
      case 'steps':
      case 'list':
        return {
          ...b,
          ...(b.title ? { title: say(at, b.title) } : {}),
          items: b.items.map((x, i) => say(`${at}.${i}`, x)).filter((_, i) => keep(at, i)),
        };
      case 'roles':
        return { ...b, rows: b.rows.map((r, i) => ({ ...r, text: say(`${at}.${i}`, r.text) })) };
      case 'table':
        return { ...b, rows: b.rows.filter((_, i) => keep(at, i)) };
      case 'devices': {
        const rows = b.rows
          .map((r, i) => ({ devices: r.devices.filter((d) => d !== fit.not), text: say(`${at}.${i}`, r.text), only: fit.not === 'android' && onlyAndroid(r.devices) }))
          .filter((r, i) => !r.only && keep(at, i))
          .map(({ devices, text }) => ({ devices, text }));
        return rows.length ? { ...b, rows } : null;
      }
      default:
        return b;
    }
  };

  const article = (a: Article): Article => ({
    ...a,
    summary: say(`${a.id}/summary`, a.summary),
    body: a.body.map((b, i) => block(b, `${a.id}/${i}`)).filter((b): b is Block => b !== null),
    ...(a.keywords ? { keywords: a.keywords.filter((k) => !fit.notKeyword(k)) } : {}),
    ...(a.related ? { related: a.related.filter((r) => !fit.dropArticles.includes(r)) } : {}),
  });

  return { ...m, articles: m.articles.filter((a) => !fit.dropArticles.includes(a.id)).map(article) };
}
