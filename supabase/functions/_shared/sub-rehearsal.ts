// The emails 291 (block 4-5 H1) sends a sub with no BandWith account: asked to
// a rehearsal for a gig they cover, or a poll for its date (payload.what
// 'poll'). The row comes from 292's
// sub_email_outbox (kind 'rehearsal', server only), reserved by
// bw_sub_email_reserve; every typed text in its payload went through
// bw_sub_email_text and is escaped by renderEmail. The subjects are fixed, one
// per language.
//
// The reply link is not in the payload (GATE section 8): send-email reads the
// rehearsal request's token when it sends. Kept apart from send-email so the
// app's tests can check it without Deno. Values are plain text.
import { subStopPageUrl } from "./sub-email.ts";
import { emailLang, type EmailLang } from "./band-email-words.ts";
import { clock, monthDay, shortDay } from "./sub-when.ts";

export { clock, shortDay };

export interface RehearsalEmailRow {
  id: string;
  kind: string;
  email: string | null;
  stop_token: string | null;
  payload: Record<string, unknown> | null;
}

const WORDS = {
  en: {
    rehearsalSubject: "A rehearsal for a gig you cover", pollSubject: "When can you rehearse?",
    backSubject: "Rehearsal back on", newDateSubject: "A new date for a rehearsal",
    theBand: "The band", when: "When", where: "Where", for: "For", toBeSet: "To be set", noAccount: "No account needed",
    reason: (band: string) => `You’re getting this because ${band} added you as a sub on BandWith.`,
    hi: (name: string) => `Hi ${name}, `,
    pollIntro: (band: string, gig: string) => `${band} is picking a rehearsal date${gig ? ` for ${gig}` : ""}. Tap every date you can make.`,
    pollKicker: "Rehearsal poll", pollCta: "Pick your dates", more: (n: number) => ` and ${n} more`,
    pollNote: "The link is yours: the band sees the dates you pick. You can answer without signing up.",
    backIntro: (band: string, gig: string) => `${band}’s rehearsal${gig ? ` for ${gig}` : ""} is on again. Say if you can make it: the band sees your answer.`,
    newDateIntro: (band: string, gig: string) => `${band} has a new date for the rehearsal${gig ? ` for ${gig}` : ""}. Say if you can make this one: the band sees your answer.`,
    askIntro: (band: string, gig: string) => `${band} asked you to rehearse${gig ? ` for ${gig}` : ""}. Say if you can make it: the band sees your answer.`,
    backKicker: "Back on", newDateKicker: "New date", newKicker: "New rehearsal", headlineFor: (gig: string) => `Rehearsal for ${gig}`,
    cta: "Answer the band", note: "The link is yours: it shows the rehearsal and its songs. You can answer without signing up.",
    weekly: "every week", weeks: (n: number) => `every ${n} weeks`, monthly: "every month", months: (n: number) => `every ${n} months`,
    until: (day: string) => ` until ${day}`,
  },
  it: {
    rehearsalSubject: "Una prova per un gig in cui fai il sostituto", pollSubject: "Quando puoi provare?",
    backSubject: "La prova si fa", newDateSubject: "Una nuova data per una prova",
    theBand: "La band", when: "Quando", where: "Dove", for: "Per", toBeSet: "Da definire", noAccount: "Non serve un account",
    reason: (band: string) => `Ricevi questa email perché ${band} ti ha aggiunto come sostituto su BandWith.`,
    hi: (name: string) => `Ciao ${name}, `,
    pollIntro: (band: string, gig: string) => `${band} sta scegliendo la data di una prova${gig ? ` per ${gig}` : ""}. Tocca tutte le date in cui puoi.`,
    pollKicker: "Sondaggio prove", pollCta: "Scegli le date", more: (n: number) => ` e altre ${n}`,
    pollNote: "Il link è tuo: la band vede le date che scegli. Puoi rispondere senza registrarti.",
    backIntro: (band: string, gig: string) => `La prova di ${band}${gig ? ` per ${gig}` : ""} si fa di nuovo. Di’ se ci sei: la band vede la tua risposta.`,
    newDateIntro: (band: string, gig: string) => `${band} ha una nuova data per la prova${gig ? ` di ${gig}` : ""}. Di’ se ci sei: la band vede la tua risposta.`,
    askIntro: (band: string, gig: string) => `${band} ti chiede di provare${gig ? ` per ${gig}` : ""}. Di’ se ci sei: la band vede la tua risposta.`,
    backKicker: "Si fa", newDateKicker: "Nuova data", newKicker: "Nuova prova", headlineFor: (gig: string) => `Prova per ${gig}`,
    cta: "Rispondi alla band", note: "Il link è tuo: mostra la prova e i suoi brani. Puoi rispondere senza registrarti.",
    weekly: "ogni settimana", weeks: (n: number) => `ogni ${n} settimane`, monthly: "ogni mese", months: (n: number) => `ogni ${n} mesi`,
    until: (day: string) => ` fino a ${day}`,
  },
  es: {
    rehearsalSubject: "Un ensayo para un concierto que cubres", pollSubject: "¿Cuándo puedes ensayar?",
    backSubject: "El ensayo sigue en pie", newDateSubject: "Una nueva fecha para un ensayo",
    theBand: "La banda", when: "Cuándo", where: "Dónde", for: "Para", toBeSet: "Por definir", noAccount: "Sin crear cuenta",
    reason: (band: string) => `Recibes este correo porque ${band} te añadió como sustituto en BandWith.`,
    hi: (name: string) => `Hola ${name}: `,
    pollIntro: (band: string, gig: string) => `${band} está eligiendo la fecha de un ensayo${gig ? ` para ${gig}` : ""}. Toca todas las fechas en las que puedas.`,
    pollKicker: "Encuesta de ensayo", pollCta: "Elige tus fechas", more: (n: number) => ` y ${n} más`,
    pollNote: "El enlace es tuyo: la banda ve las fechas que eliges. Puedes responder sin registrarte.",
    backIntro: (band: string, gig: string) => `El ensayo de ${band}${gig ? ` para ${gig}` : ""} vuelve a estar en pie. Di si puedes: la banda ve tu respuesta.`,
    newDateIntro: (band: string, gig: string) => `${band} tiene una nueva fecha para el ensayo${gig ? ` de ${gig}` : ""}. Di si puedes: la banda ve tu respuesta.`,
    askIntro: (band: string, gig: string) => `${band} te pide que ensayes${gig ? ` para ${gig}` : ""}. Di si puedes: la banda ve tu respuesta.`,
    backKicker: "Sigue en pie", newDateKicker: "Nueva fecha", newKicker: "Nuevo ensayo", headlineFor: (gig: string) => `Ensayo para ${gig}`,
    cta: "Responde a la banda", note: "El enlace es tuyo: muestra el ensayo y sus canciones. Puedes responder sin registrarte.",
    weekly: "cada semana", weeks: (n: number) => `cada ${n} semanas`, monthly: "cada mes", months: (n: number) => `cada ${n} meses`,
    until: (day: string) => ` hasta el ${day}`,
  },
  fr: {
    rehearsalSubject: "Une répétition pour un concert où tu remplaces", pollSubject: "Quand peux-tu répéter ?",
    backSubject: "La répétition est maintenue", newDateSubject: "Une nouvelle date pour une répétition",
    theBand: "Le groupe", when: "Quand", where: "Où", for: "Pour", toBeSet: "À définir", noAccount: "Pas besoin de compte",
    reason: (band: string) => `Tu reçois cet e-mail parce que ${band} t’a ajouté comme remplaçant sur BandWith.`,
    hi: (name: string) => `Salut ${name}, `,
    pollIntro: (band: string, gig: string) => `${band} choisit la date d’une répétition${gig ? ` pour ${gig}` : ""}. Touche toutes les dates qui te vont.`,
    pollKicker: "Sondage de répétition", pollCta: "Choisis tes dates", more: (n: number) => ` et ${n} autres`,
    pollNote: "Le lien est pour toi : le groupe voit les dates que tu choisis. Tu peux répondre sans t’inscrire.",
    backIntro: (band: string, gig: string) => `La répétition de ${band}${gig ? ` pour ${gig}` : ""} est de nouveau prévue. Dis si tu peux venir : le groupe voit ta réponse.`,
    newDateIntro: (band: string, gig: string) => `${band} a une nouvelle date pour la répétition${gig ? ` de ${gig}` : ""}. Dis si tu peux venir : le groupe voit ta réponse.`,
    askIntro: (band: string, gig: string) => `${band} te demande de répéter${gig ? ` pour ${gig}` : ""}. Dis si tu peux venir : le groupe voit ta réponse.`,
    backKicker: "Maintenue", newDateKicker: "Nouvelle date", newKicker: "Nouvelle répétition", headlineFor: (gig: string) => `Répétition pour ${gig}`,
    cta: "Réponds au groupe", note: "Le lien est pour toi : il montre la répétition et ses morceaux. Tu peux répondre sans t’inscrire.",
    weekly: "chaque semaine", weeks: (n: number) => `toutes les ${n} semaines`, monthly: "chaque mois", months: (n: number) => `tous les ${n} mois`,
    until: (day: string) => ` jusqu’au ${day}`,
  },
  de: {
    rehearsalSubject: "Eine Probe für einen Gig, bei dem du vertrittst", pollSubject: "Wann kannst du proben?",
    backSubject: "Die Probe findet doch statt", newDateSubject: "Ein neuer Termin für eine Probe",
    theBand: "Die Band", when: "Wann", where: "Wo", for: "Für", toBeSet: "Noch offen", noAccount: "Ohne Konto",
    reason: (band: string) => `Du bekommst diese E-Mail, weil ${band} dich auf BandWith als Vertretung eingetragen hat.`,
    hi: (name: string) => `Hallo ${name}, `,
    pollIntro: (band: string, gig: string) => `${band} sucht einen Probentermin${gig ? ` für ${gig}` : ""}. Tippe alle Termine an, die bei dir gehen.`,
    pollKicker: "Probenumfrage", pollCta: "Termine wählen", more: (n: number) => ` und ${n} weitere`,
    pollNote: "Der Link ist für dich: Die Band sieht die Termine, die du wählst. Du kannst ohne Anmeldung antworten.",
    backIntro: (band: string, gig: string) => `Die Probe von ${band}${gig ? ` für ${gig}` : ""} findet doch statt. Sag, ob du kannst: Die Band sieht deine Antwort.`,
    newDateIntro: (band: string, gig: string) => `${band} hat einen neuen Termin für die Probe${gig ? ` für ${gig}` : ""}. Sag, ob du dann kannst: Die Band sieht deine Antwort.`,
    askIntro: (band: string, gig: string) => `${band} bittet dich zur Probe${gig ? ` für ${gig}` : ""}. Sag, ob du kannst: Die Band sieht deine Antwort.`,
    backKicker: "Findet statt", newDateKicker: "Neuer Termin", newKicker: "Neue Probe", headlineFor: (gig: string) => `Probe für ${gig}`,
    cta: "Der Band antworten", note: "Der Link ist für dich: Er zeigt die Probe und ihre Songs. Du kannst ohne Anmeldung antworten.",
    weekly: "jede Woche", weeks: (n: number) => `alle ${n} Wochen`, monthly: "jeden Monat", months: (n: number) => `alle ${n} Monate`,
    until: (day: string) => ` bis ${day}`,
  },
  pt: {
    rehearsalSubject: "Um ensaio para um show em que você substitui", pollSubject: "Quando você pode ensaiar?",
    backSubject: "O ensaio está de pé", newDateSubject: "Uma nova data para um ensaio",
    theBand: "A banda", when: "Quando", where: "Onde", for: "Para", toBeSet: "A definir", noAccount: "Sem criar conta",
    reason: (band: string) => `Você está recebendo este e-mail porque ${band} adicionou você como substituto no BandWith.`,
    hi: (name: string) => `Oi ${name}, `,
    pollIntro: (band: string, gig: string) => `${band} está escolhendo a data de um ensaio${gig ? ` para ${gig}` : ""}. Toque em todas as datas em que você pode.`,
    pollKicker: "Enquete de ensaio", pollCta: "Escolha suas datas", more: (n: number) => ` e mais ${n}`,
    pollNote: "O link é seu: a banda vê as datas que você escolher. Você pode responder sem se cadastrar.",
    backIntro: (band: string, gig: string) => `O ensaio de ${band}${gig ? ` para ${gig}` : ""} está de pé de novo. Diga se você pode: a banda vê sua resposta.`,
    newDateIntro: (band: string, gig: string) => `${band} tem uma nova data para o ensaio${gig ? ` de ${gig}` : ""}. Diga se você pode: a banda vê sua resposta.`,
    askIntro: (band: string, gig: string) => `${band} chamou você para ensaiar${gig ? ` para ${gig}` : ""}. Diga se você pode: a banda vê sua resposta.`,
    backKicker: "De pé", newDateKicker: "Nova data", newKicker: "Novo ensaio", headlineFor: (gig: string) => `Ensaio para ${gig}`,
    cta: "Responda à banda", note: "O link é seu: mostra o ensaio e as músicas. Você pode responder sem se cadastrar.",
    weekly: "toda semana", weeks: (n: number) => `a cada ${n} semanas`, monthly: "todo mês", months: (n: number) => `a cada ${n} meses`,
    until: (day: string) => ` até ${day}`,
  },
};

export const REHEARSAL_SUBJECT = WORDS.en.rehearsalSubject;
export const POLL_SUBJECT = WORDS.en.pollSubject;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface RehearsalEventState {
  status?: string | null;
  event_date?: string | null;
  date?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: { until?: string | null } | null;
}

/** Cancelled, or over, while the email waited: nothing to send. A day of slack for time zones. */
export function rehearsalOff(event: RehearsalEventState | null | undefined, now: Date = new Date()): boolean {
  if (!event) return true;
  if (String(event.status ?? "").toLowerCase() === "cancelled") return true;
  const last = event.is_recurring ? event.recurrence_rule?.until : event.event_date ?? event.date;
  if (!last) return false;
  return String(last).slice(0, 10) < new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
}

const clean = (value: unknown): string => String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120);

/** "every 2 weeks until Mar 12" from payload.repeats ({freq, every, until}); '' for one date. */
function repeatsLine(value: unknown, lang: EmailLang): string {
  const w = WORDS[lang];
  const r = (value && typeof value === "object" ? value : {}) as { freq?: unknown; every?: unknown; until?: unknown };
  if (r.freq !== "weekly" && r.freq !== "monthly") return "";
  const n = Number(r.every) > 1 ? Number(r.every) : 1;
  const every = r.freq === "monthly" ? (n > 1 ? w.months(n) : w.monthly) : n > 1 ? w.weeks(n) : w.weekly;
  const until = typeof r.until === "string" ? monthDay(r.until, lang) : "";
  return `${every}${until ? w.until(until) : ""}`;
}

/**
 * Recipient, language and template values; null when the row can't be sent.
 * The language is the one of who asked them (payload.lang, 351), as the gig
 * emails; the template's own sentences are written in it by renderBandEmail.
 * pollDates: the poll's dates (yyyy-mm-dd), read when the email is sent.
 */
export function subRehearsalEmail(
  row: RehearsalEmailRow | null | undefined,
  appUrl: string,
  replyToken: string | null | undefined,
  pollDates: string[] = [],
): { to: string; lang: EmailLang; vars: Record<string, string> } | null {
  if (!row || row.kind !== "rehearsal" || !row.stop_token) return null;
  const to = String(row.email ?? "").trim().toLowerCase();
  const p = row.payload ?? {};
  const token = clean(replyToken);
  if (!EMAIL_RE.test(to) || !token) return null;
  const lang = emailLang(p.lang);
  const w = WORDS[lang];
  const name = clean(p.name);
  const band = clean(p.band) || w.theBand;
  const forGig = clean(p.for_title);
  const when = [shortDay(clean(p.day), lang), [clock(clean(p.start), lang), clock(clean(p.end), lang)].filter(Boolean).join("–"), repeatsLine(p.repeats, lang)]
    .filter(Boolean).join(" · ");
  const where = [clean(p.venue), clean(p.city)].filter(Boolean).join(", ");
  const hi = name ? w.hi(name.split(/\s+/)[0]) : "";
  const replyUrl = `${appUrl}/deputy.html?t=${encodeURIComponent(token)}`;
  // The same in both emails.
  const common = {
    To: to,
    ReplyURL: replyUrl,
    WhenLabel: w.when,
    WhereLabel: w.where,
    Where: where || w.toBeSet,
    ForLabel: w.for,
    ForGig: forGig || "—",
    NoteTitle: w.noAccount,
    Reason: w.reason(band),
    AppURL: appUrl,
    StopURL: subStopPageUrl(appUrl, row.stop_token),
  };
  if (p.what === "poll") {
    const days = [...new Set(pollDates.map((d) => shortDay(clean(d), lang)).filter(Boolean))];
    if (days.length === 0) return null;
    const intro = `${hi}${w.pollIntro(band, forGig)}`;
    return {
      to,
      lang,
      vars: {
        ...common,
        Subject: w.pollSubject,
        Preheader: intro,
        Kicker: w.pollKicker,
        Headline: w.pollSubject,
        Intro: intro,
        CtaLabel: w.pollCta,
        When: days.slice(0, 3).join(" · ") + (days.length > 3 ? w.more(days.length - 3) : ""),
        Note: w.pollNote,
      },
    };
  }
  // Asked again after a no: the date or start changed.
  const newDate = p.new_date === true;
  // Asked again because the gig was put back.
  const back = p.back === true;
  const intro = `${hi}${(back ? w.backIntro : newDate ? w.newDateIntro : w.askIntro)(band, forGig)}`;
  return {
    to,
    lang,
    vars: {
      ...common,
      Subject: back ? w.backSubject : newDate ? w.newDateSubject : w.rehearsalSubject,
      Preheader: intro,
      Kicker: back ? w.backKicker : newDate ? w.newDateKicker : w.newKicker,
      Headline: forGig ? w.headlineFor(forGig) : w.newKicker,
      Intro: intro,
      CtaLabel: w.cta,
      When: when || w.toBeSet,
      Note: w.note,
    },
  };
}
