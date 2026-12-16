// The "quiet band" reminder (template "band-nudge", migration 230): a friendly
// email to a band's admins when nothing has happened in the band for more
// than 7 days, with buttons that open the app straight on the step.
//
// Kept free of imports so the app's tests load it as it is
// (src/lib/__tests__/bandNudge.test.ts). Values are plain text: renderEmail
// escapes them, and "\n" becomes <br>.

export type NudgeLang = "en" | "it" | "es";
export type NudgeStep = "invite" | "gig" | "setlist";

/** What the band has, read on the server at send time. */
export interface NudgeBand {
  id: string;
  name: string;
  /** Active members, the admin included. */
  members: number;
  /** Gigs dated today or later. */
  upcomingGigs: number;
  setlists: number;
}

interface StepWords {
  title: string;
  text: string;
  cta: string;
}

interface Strings {
  subject: string; // {band}
  subjectMany: string; // {count}
  preheader: string;
  kicker: string;
  headline: string;
  greet: string; // {name}
  greetNoName: string;
  intro: string; // {band}
  introMany: string; // {bands}
  and: string;
  open: string;
  stepsTitle: string;
  steps: Record<NudgeStep, StepWords>;
  helpTitle: string;
  helpText: string;
  footer: string; // {bands}
  unsubscribe: string;
}

export const BAND_NUDGE_STRINGS: Record<NudgeLang, Strings> = {
  en: {
    subject: "{band} is ready when you are",
    subjectMany: "Your {count} bands are ready when you are",
    preheader: "Two quick steps, about a minute each, to get the whole band on the same page.",
    kicker: "A friendly nudge",
    headline: "Ready when\nyou are.",
    greet: "Hi {name},",
    greetNoName: "Hi there,",
    intro: "{band} is all set up on BandWith. Whenever you have a minute, here are two easy ways to get the band going.",
    introMany: "{bands} are all set up on BandWith. Whenever you have a minute, here are two easy ways to get things going.",
    and: "and",
    open: "Open BandWith",
    stepsTitle: "Two easy first steps",
    steps: {
      invite: {
        title: "Invite a bandmate",
        text: "Send them a link. They see your gigs, setlists and band chat the moment they join.",
        cta: "Invite a bandmate",
      },
      gig: {
        title: "Add your next gig",
        text: "Date, venue and call time. Everyone in the band sees it as soon as you save.",
        cta: "Add a gig",
      },
      setlist: {
        title: "Build a setlist",
        text: "Pick your songs, drag them into order and share it with the band on any phone, tablet or computer.",
        cta: "Build a setlist",
      },
    },
    helpTitle: "Need a hand?",
    helpText: "Just reply to this email. A real person reads every message.",
    footer: "You’re getting this because you manage {bands} on BandWith. We only send it when a band has been quiet for a while. Don’t want these emails? Unsubscribe, or turn off Product news in Settings, under Notifications.",
    unsubscribe: "Unsubscribe",
  },
  it: {
    subject: "{band} è pronta quando vuoi tu",
    subjectMany: "Le tue {count} band sono pronte quando vuoi tu",
    preheader: "Due passi veloci, un minuto ciascuno, e tutta la band è allineata.",
    kicker: "Un piccolo promemoria",
    headline: "Pronti\nquando vuoi.",
    greet: "Ciao {name},",
    greetNoName: "Ciao,",
    intro: "{band} è pronta su BandWith. Quando hai un minuto, ecco due modi semplici per far partire la band.",
    introMany: "{bands} sono pronte su BandWith. Quando hai un minuto, ecco due modi semplici per partire.",
    and: "e",
    open: "Apri BandWith",
    stepsTitle: "Due primi passi facili",
    steps: {
      invite: {
        title: "Invita un compagno di band",
        text: "Mandagli un link. Appena entra vede concerti, scalette e la chat della band.",
        cta: "Invita un compagno",
      },
      gig: {
        title: "Aggiungi il prossimo concerto",
        text: "Data, locale e orario di arrivo. Tutta la band lo vede appena salvi.",
        cta: "Aggiungi un concerto",
      },
      setlist: {
        title: "Prepara una scaletta",
        text: "Scegli i brani, mettili in ordine e condividila con la band su telefono, tablet o computer.",
        cta: "Prepara una scaletta",
      },
    },
    helpTitle: "Serve una mano?",
    helpText: "Rispondi pure a questa email. Ogni messaggio lo legge una persona vera.",
    footer: "Ricevi questa email perché gestisci {bands} su BandWith. La mandiamo solo quando una band è ferma da un po’. Non vuoi più riceverla? Annulla l’iscrizione, oppure disattiva Novità del prodotto in Impostazioni, alla voce Notifiche.",
    unsubscribe: "Annulla iscrizione",
  },
  es: {
    subject: "{band} está lista cuando quieras",
    subjectMany: "Tus {count} bandas están listas cuando quieras",
    preheader: "Dos pasos rápidos, un minuto cada uno, y toda la banda va a la par.",
    kicker: "Un pequeño recordatorio",
    headline: "Listos cuando\nquieras.",
    greet: "Hola {name}:",
    greetNoName: "Hola:",
    intro: "{band} ya está lista en BandWith. Cuando tengas un minuto, aquí tienes dos formas fáciles de poner la banda en marcha.",
    introMany: "{bands} ya están listas en BandWith. Cuando tengas un minuto, aquí tienes dos formas fáciles de arrancar.",
    and: "y",
    open: "Abrir BandWith",
    stepsTitle: "Dos primeros pasos fáciles",
    steps: {
      invite: {
        title: "Invita a alguien de la banda",
        text: "Envíale un enlace. En cuanto entre verá los conciertos, los setlists y el chat de la banda.",
        cta: "Invitar a alguien",
      },
      gig: {
        title: "Añade tu próximo concierto",
        text: "Fecha, lugar y hora de llegada. Toda la banda lo ve en cuanto guardas.",
        cta: "Añadir un concierto",
      },
      setlist: {
        title: "Arma un setlist",
        text: "Elige las canciones, ordénalas y compártelo con la banda en el teléfono, la tableta o el ordenador.",
        cta: "Armar un setlist",
      },
    },
    helpTitle: "¿Necesitas ayuda?",
    helpText: "Responde a este correo. Cada mensaje lo lee una persona de verdad.",
    footer: "Recibes este correo porque gestionas {bands} en BandWith. Solo lo enviamos cuando una banda lleva un tiempo parada. ¿No quieres recibirlo? Date de baja, o desactiva Novedades del producto en Ajustes, en Notificaciones.",
    unsubscribe: "Darse de baja",
  },
};

/** The profile's language when we have its words, English otherwise. */
export function pickNudgeLang(lang: unknown): NudgeLang {
  const base = String(lang ?? "").trim().toLowerCase().split(/[-_]/)[0];
  return base === "it" || base === "es" ? base : "en";
}

/**
 * The two steps that help this band most, in order: a band of one needs a
 * bandmate first, then a gig on the calendar, then a setlist. A band that has
 * all three still gets two (the next gig and a setlist).
 */
export function pickNudgeSteps(band: Pick<NudgeBand, "members" | "upcomingGigs" | "setlists">): [NudgeStep, NudgeStep] {
  const missing: NudgeStep[] = [];
  if (band.members < 2) missing.push("invite");
  if (band.upcomingGigs < 1) missing.push("gig");
  if (band.setlists < 1) missing.push("setlist");
  for (const fill of ["gig", "setlist", "invite"] as const) {
    if (missing.length >= 2) break;
    if (!missing.includes(fill)) missing.push(fill);
  }
  return [missing[0], missing[1]];
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The app link that opens a step in a band (src/lib/emailAction.ts reads it). */
export function nudgeActionUrl(appUrl: string, step: NudgeStep, bandId: string): string {
  const base = appUrl.replace(/\/+$/, "");
  const band = UUID_RE.test(bandId) ? `&band=${bandId.toLowerCase()}` : "";
  return `${base}/?go=${step}${band}`;
}

/** "A", "A and B", "A, B and C". */
export function listNames(names: string[], lang: NudgeLang): string {
  const clean = names.map((n) => n.trim()).filter(Boolean);
  if (clean.length <= 1) return clean[0] ?? "";
  return `${clean.slice(0, -1).join(", ")} ${BAND_NUDGE_STRINGS[lang].and} ${clean[clean.length - 1]}`;
}

const fill = (s: string, values: Record<string, string>) =>
  s.replace(/\{(\w+)\}/g, (_m, k: string) => values[k] ?? "");

/**
 * Every value of the "band-nudge" template. The big button opens the app;
 * each step's own button opens that step in the first band (the one the sweep
 * lists first, the most recently active); the other bands are named in the intro.
 */
export function bandNudgeVars(input: {
  lang: unknown;
  firstName: string;
  bands: NudgeBand[];
  appUrl: string;
  unsubscribeUrl: string;
}): Record<string, string> {
  const lang = pickNudgeLang(input.lang);
  const s = BAND_NUDGE_STRINGS[lang];
  const bands = input.bands.filter((b) => b && b.name.trim());
  if (!bands.length) throw new Error("band-nudge needs at least one band");
  const lead = bands[0];
  const names = listNames(bands.map((b) => b.name), lang);
  const many = bands.length > 1;
  const [one, two] = pickNudgeSteps(lead);
  const name = input.firstName.trim();
  const url1 = nudgeActionUrl(input.appUrl, one, lead.id);
  const url2 = nudgeActionUrl(input.appUrl, two, lead.id);
  return {
    Lang: lang,
    Subject: many ? fill(s.subjectMany, { count: String(bands.length) }) : fill(s.subject, { band: lead.name.trim() }),
    Preheader: s.preheader,
    Kicker: s.kicker,
    BandName: names,
    Headline: s.headline,
    Greeting: name ? fill(s.greet, { name }) : s.greetNoName,
    Intro: many ? fill(s.introMany, { bands: names }) : fill(s.intro, { band: lead.name.trim() }),
    CtaLabel: s.open,
    CtaURL: `${input.appUrl.replace(/\/+$/, "")}/`,
    StepsTitle: s.stepsTitle,
    Step1Title: s.steps[one].title,
    Step1Text: s.steps[one].text,
    Step1Cta: s.steps[one].cta,
    Step1URL: url1,
    Step2Title: s.steps[two].title,
    Step2Text: s.steps[two].text,
    Step2Cta: s.steps[two].cta,
    Step2URL: url2,
    HelpTitle: s.helpTitle,
    HelpText: s.helpText,
    FooterReason: fill(s.footer, { bands: names }),
    UnsubscribeLabel: s.unsubscribe,
    UnsubscribeURL: input.unsubscribeUrl,
  };
}
