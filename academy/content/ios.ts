/**
 * The guide inside the iPhone and iPad app (App Review Guideline 2.3.10: an
 * iOS app doesn't talk about other mobile platforms). The website and the
 * Android app keep the full text; this file is loaded only when the app opens
 * the guide with `os=ios` (src/lib/academy.ts).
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
export const DROP_ITEMS = ['back-behaviour/1.5', 'device-differences/1.7', 'choose-a-plan/1.0'];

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
  'quote-drafts/0.0': {
    en: ['(**Close quote wizard**) or **Cancel**, or use the system back gesture.', '(**Close quote wizard**) or **Cancel**.'],
    it: ['o **Annulla**, oppure usa il gesto indietro di sistema.', 'o **Annulla**.'],
    es: ['o **Cancelar**, o usa el gesto de volver del sistema.', 'o **Cancelar**.'],
    fr: ['ou **Annuler**, ou utilise le geste retour du système.', 'ou **Annuler**.'],
    de: ['oder **Abbrechen** oder nutze die Zurück-Geste des Systems.', 'oder **Abbrechen**.'],
    pt: ['ou em **Cancelar**, ou use o gesto de voltar do sistema.', 'ou em **Cancelar**.'],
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
    en: ['A Pro you pay on the web or in Google Play is cancelled first', 'Any other Pro you pay for is cancelled first'],
    it: ['Un Pro pagato sul web o su Google Play va annullato prima', 'Ogni altro Pro che paghi va annullato prima'],
    es: ['Un Pro que pagas en la web o en Google Play se cancela primero', 'Cualquier otro Pro que pagas se cancela primero'],
    fr: ['Un Pro payé sur le web ou sur Google Play s’annule d’abord', 'Tout autre Pro que tu paies s’annule d’abord'],
    de: ['Ein Pro, das du im Web oder bei Google Play bezahlst, kündigst du zuerst', 'Jedes andere Pro, das du bezahlst, kündigst du zuerst'],
    pt: ['Um Pro pago na web ou no Google Play é cancelado antes', 'Qualquer outro Pro que você paga é cancelado antes'],
  },
  'stage-mode-on-devices/1': {
    en: ['Android Back and Escape leave Live first,', 'Escape leaves Live first,'],
    it: ['Il tasto Indietro di Android ed Esc chiudono prima Live,', 'Esc chiude prima Live,'],
    es: ['Atrás en Android y Escape salen primero del Live,', 'Escape sale primero del Live,'],
    fr: ['Le bouton Retour d’Android et Échap quittent d’abord le Live,', 'Échap quitte d’abord le Live,'],
    de: ['Zurück auf Android und Escape verlassen zuerst Live,', 'Escape verlässt zuerst Live,'],
    pt: ['O Voltar do Android e o Esc saem primeiro do Live,', 'O Esc sai primeiro do Live,'],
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
  'plans-overview/0': {
    en: ['The prices and the exact numbers are on bandwith.fun/pricing.', 'When a plan can be chosen, an admin sees the prices and the exact numbers in **Plan**.'],
    it: ['I prezzi e i numeri esatti sono su bandwith.fun/pricing.', 'Quando si può scegliere un piano, un admin vede i prezzi e i numeri esatti in **Piano**.'],
    es: ['Los precios y los números exactos están en bandwith.fun/pricing.', 'Cuando se puede elegir un plan, un admin ve los precios y los números exactos en **Plan**.'],
    fr: ['Les prix et les chiffres exacts sont sur bandwith.fun/pricing.', 'Quand une formule peut être choisie, un admin voit les prix et les chiffres exacts dans **Formule**.'],
    de: ['Die Preise und die genauen Zahlen stehen auf bandwith.fun/pricing.', 'Wenn ein Tarif gewählt werden kann, sieht ein Admin die Preise und die genauen Zahlen unter **Tarif**.'],
    pt: ['Os preços e os números exatos estão em bandwith.fun/pricing.', 'Quando um plano pode ser escolhido, um admin vê os preços e os números exatos em **Plano**.'],
  },
  'plan-screen/2.6': {
    en: ['For the admin who pays: **Manage billing** or **Manage subscription**.', 'For the admin who pays in the App Store: **Manage subscription**.'],
    it: ['Per l’admin che paga: **Gestisci pagamento** o **Gestisci abbonamento**.', 'Per l’admin che paga nell’App Store: **Gestisci abbonamento**.'],
    es: ['Para el admin que paga: **Gestionar el pago** o **Gestionar suscripción**.', 'Para el admin que paga en el App Store: **Gestionar suscripción**.'],
    fr: ['Pour l’admin qui paie : **Gérer le paiement** ou **Gérer l’abonnement**.', 'Pour l’admin qui paie sur l’App Store : **Gérer l’abonnement**.'],
    de: ['Für den Admin, der zahlt: **Zahlung verwalten** oder **Abo verwalten**.', 'Für den Admin, der im App Store zahlt: **Abo verwalten**.'],
    pt: ['Para o admin que paga: **Gerenciar pagamento** ou **Gerenciar assinatura**.', 'Para o admin que paga na App Store: **Gerenciar assinatura**.'],
  },
  'plan-screen/3.1': {
    en: ['A member who pays for the band reads', 'A member who pays for the band in the App Store reads'],
    it: ['Un membro che paga per la band legge', 'Un membro che paga per la band nell’App Store legge'],
    es: ['Un miembro que paga por la banda lee', 'Un miembro que paga por la banda en el App Store lee'],
    fr: ['Un membre qui paie pour le groupe lit', 'Un membre qui paie pour le groupe sur l’App Store lit'],
    de: ['Ein Mitglied, das für die Band zahlt, liest', 'Ein Mitglied, das für die Band im App Store zahlt, liest'],
    pt: ['Um membro que paga pela banda lê', 'Um membro que paga pela banda na App Store lê'],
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
    en: ['The admin who pays sees **Manage billing** (plans paid on the web) or **Manage subscription** (plans paid in a store). Change the card, switch', 'The admin who pays in the App Store sees **Manage subscription**. Switch'],
    it: ['L’admin che paga vede **Gestisci pagamento** (piani pagati sul web) o **Gestisci abbonamento** (piani pagati in uno store). Da lì cambi la carta, passi', 'L’admin che paga nell’App Store vede **Gestisci abbonamento**. Da lì passi'],
    es: ['El admin que paga ve **Gestionar el pago** (planes pagados en la web) o **Gestionar suscripción** (planes pagados en una tienda). Ahí puedes cambiar la tarjeta, pasar', 'El admin que paga en el App Store ve **Gestionar suscripción**. Ahí puedes pasar'],
    fr: ['L’admin qui paie voit **Gérer le paiement** (formules payées sur le web) ou **Gérer l’abonnement** (formules payées dans un store). C’est là que tu changes de carte, passes du mensuel à l’annuel ou l’inverse, ou résilies.', 'L’admin qui paie sur l’App Store voit **Gérer l’abonnement**. C’est là que tu passes du mensuel à l’annuel ou l’inverse, ou que tu résilies.'],
    de: ['Der Admin, der zahlt, sieht **Zahlung verwalten** (im Web bezahlte Tarife) oder **Abo verwalten** (in einem Store bezahlte Tarife). Dort änderst du die Karte, wechselst zwischen monatlich und jährlich oder kündigst.', 'Der Admin, der im App Store zahlt, sieht **Abo verwalten**. Dort wechselst du zwischen monatlich und jährlich oder kündigst.'],
    pt: ['O admin que paga vê **Gerenciar pagamento** (planos pagos na web) ou **Gerenciar assinatura** (planos pagos numa loja). Ali você troca o cartão, passa', 'O admin que paga na App Store vê **Gerenciar assinatura**. Ali você passa'],
  },
  'choose-a-plan/2.1': {
    en: ['In a store, a move down', 'In the App Store, a move down'],
    it: ['In uno store, un passaggio', 'Nell’App Store, un passaggio'],
    es: ['En una tienda, una bajada', 'En el App Store, una bajada'],
    fr: ['Dans un store, un passage', 'Sur l’App Store, un passage'],
    de: ['In einem Store gilt', 'Im App Store gilt'],
    pt: ['Numa loja, uma descida', 'Na App Store, uma descida'],
  },
};

const onlyAndroid = (devices: string[]) => devices.every((d) => d === 'android');

/** One area as the iOS app shows it. `lang`: the texts' language; what was left in English is edited as English. */
export function forIos(m: AreaModule, lang: Lang): AreaModule {
  const say = (at: string, text: string): string => {
    for (const e of [EDITS[at], PLAN_EDITS[at]]) {
      const edit = e && [e[lang], e.en].find(([find]) => text.includes(find));
      if (edit) text = text.replace(edit[0], () => edit[1]);
    }
    return text;
  };
  const keep = (at: string, i: number) => !DROP_ITEMS.includes(`${at}.${i}`);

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
          .map((r, i) => ({ devices: r.devices.filter((d) => d !== 'android'), text: say(`${at}.${i}`, r.text), only: onlyAndroid(r.devices) }))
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
    ...(a.keywords ? { keywords: a.keywords.filter((k) => !OTHER_PLATFORMS.test(k) && !WEB_BILLING.test(k)) } : {}),
    ...(a.related ? { related: a.related.filter((r) => !DROP_ARTICLES.includes(r)) } : {}),
  });

  return { ...m, articles: m.articles.filter((a) => !DROP_ARTICLES.includes(a.id)).map(article) };
}
