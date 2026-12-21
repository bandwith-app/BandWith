// 12-20 review M1 (case #167): the client's contract email (send-email type
// `contract`, template "contract-link"). It carries a link to the contract's
// page (/contract.html, migration 297), never an attachment: the page makes
// the PDF from the contract's printable fields, so no private PDF is stored
// on the server. Replies reach the admin who sent it (the client sends the
// signed copy back that way).
//
// Words in the client's language, in the same tone as the quote emails
// (_shared/quote-email-strings.ts). Values are plain text: renderEmail
// escapes them, and "\n" becomes <br>.

import { brandTheme, textOn, withAlpha } from "./quote-brand.ts";
import { MailServiceError } from "./quote-email-claim.ts";

export type ContractEmailLang = "en" | "it" | "es" | "fr" | "de" | "pt";

interface Strings {
  locale: string;
  greet: string; // {name}
  greetNoName: string;
  subject: string; // {band} {title}
  preheader: string; // {band} {title}
  kicker: string;
  headline: string;
  intro: string; // {band} {title}
  cta: string;
  event: string;
  date: string;
  pdfTitle: string;
  pdfText: string;
  noteTitle: string;
  noteText: string; // {band}
  fallbackTitle: string;
  fallbackText: string;
  footer: string; // {band} {to}
}

export const CONTRACT_EMAIL_STRINGS: Record<ContractEmailLang, Strings> = {
  en: {
    locale: "en-US",
    greet: "Hi {name},",
    greetNoName: "Hello,",
    subject: "{band} — Contract: {title}",
    preheader: "{band} sent you the contract “{title}” to read and sign.",
    kicker: "Contract",
    headline: "Your contract\nis ready.",
    intro: "{band} sent you the contract “{title}”. Open it to read it and download the PDF. No account needed.",
    cta: "Open the contract",
    event: "Event",
    date: "Date",
    pdfTitle: "The PDF",
    pdfText: "You can download the PDF from the contract page.",
    noteTitle: "Signing",
    noteText: "Read it, sign it and send it back to {band}: reply to this email with the signed copy.",
    fallbackTitle: "Button not working?",
    fallbackText: "Paste this link into your browser:",
    footer: "You’re getting this because {band} sent a contract to {to} through BandWith. Replies to this email go to {band}.",
  },
  it: {
    locale: "it-IT",
    greet: "Gentile {name},",
    greetNoName: "Gentile cliente,",
    subject: "{band} — Contratto: {title}",
    preheader: "{band} vi ha inviato il contratto “{title}” da leggere e firmare.",
    kicker: "Contratto",
    headline: "Il vostro contratto\nè pronto.",
    intro: "{band} vi ha inviato il contratto “{title}”. Apritelo per leggerlo e scaricare il PDF. Non serve un account.",
    cta: "Apri il contratto",
    event: "Evento",
    date: "Data",
    pdfTitle: "Il PDF",
    pdfText: "Potete scaricare il PDF dalla pagina del contratto.",
    noteTitle: "La firma",
    noteText: "Leggetelo, firmatelo e rimandatelo a {band}: rispondete a questa email con la copia firmata.",
    fallbackTitle: "Il pulsante non funziona?",
    fallbackText: "Incollate questo link nel browser:",
    footer: "Ricevete questa email perché {band} ha inviato un contratto a {to} tramite BandWith. Le risposte a questa email arrivano a {band}.",
  },
  es: {
    locale: "es-ES",
    greet: "Hola, {name}:",
    greetNoName: "Hola:",
    subject: "{band} — Contrato: {title}",
    preheader: "{band} te envió el contrato «{title}» para leerlo y firmarlo.",
    kicker: "Contrato",
    headline: "Tu contrato\nestá listo.",
    intro: "{band} te envió el contrato «{title}». Ábrelo para leerlo y descargar el PDF. No necesitas una cuenta.",
    cta: "Abrir el contrato",
    event: "Evento",
    date: "Fecha",
    pdfTitle: "El PDF",
    pdfText: "Puedes descargar el PDF desde la página del contrato.",
    noteTitle: "La firma",
    noteText: "Léelo, fírmalo y envíaselo de vuelta a {band}: responde a este email con la copia firmada.",
    fallbackTitle: "¿El botón no funciona?",
    fallbackText: "Pega este enlace en tu navegador:",
    footer: "Recibes este email porque {band} envió un contrato a {to} a través de BandWith. Las respuestas a este email llegan a {band}.",
  },
  fr: {
    locale: "fr-FR",
    greet: "Bonjour {name},",
    greetNoName: "Bonjour,",
    subject: "{band} — Contrat : {title}",
    preheader: "{band} vous a envoyé le contrat « {title} » à lire et à signer.",
    kicker: "Contrat",
    headline: "Votre contrat\nest prêt.",
    intro: "{band} vous a envoyé le contrat « {title} ». Ouvrez-le pour le lire et télécharger le PDF. Aucun compte nécessaire.",
    cta: "Ouvrir le contrat",
    event: "Événement",
    date: "Date",
    pdfTitle: "Le PDF",
    pdfText: "Vous pouvez télécharger le PDF depuis la page du contrat.",
    noteTitle: "La signature",
    noteText: "Lisez-le, signez-le et renvoyez-le à {band} : répondez à cet e-mail avec la copie signée.",
    fallbackTitle: "Le bouton ne fonctionne pas ?",
    fallbackText: "Collez ce lien dans votre navigateur :",
    footer: "Vous recevez cet e-mail parce que {band} a envoyé un contrat à {to} via BandWith. Les réponses à cet e-mail arrivent à {band}.",
  },
  de: {
    locale: "de-DE",
    greet: "Guten Tag {name},",
    greetNoName: "Guten Tag,",
    subject: "{band} — Vertrag: {title}",
    preheader: "{band} hat Ihnen den Vertrag „{title}“ zum Lesen und Unterschreiben gesendet.",
    kicker: "Vertrag",
    headline: "Ihr Vertrag\nist da.",
    intro: "{band} hat Ihnen den Vertrag „{title}“ gesendet. Öffnen Sie ihn, um ihn zu lesen und das PDF herunterzuladen. Kein Konto nötig.",
    cta: "Vertrag öffnen",
    event: "Veranstaltung",
    date: "Datum",
    pdfTitle: "Das PDF",
    pdfText: "Das PDF können Sie auf der Vertragsseite herunterladen.",
    noteTitle: "Unterschrift",
    noteText: "Lesen Sie ihn, unterschreiben Sie ihn und senden Sie ihn an {band} zurück: Antworten Sie auf diese E-Mail mit der unterschriebenen Kopie.",
    fallbackTitle: "Funktioniert der Button nicht?",
    fallbackText: "Fügen Sie diesen Link in Ihren Browser ein:",
    footer: "Sie erhalten diese E-Mail, weil {band} über BandWith einen Vertrag an {to} gesendet hat. Antworten auf diese E-Mail gehen an {band}.",
  },
  pt: {
    locale: "pt-BR",
    greet: "Olá, {name},",
    greetNoName: "Olá,",
    subject: "{band} — Contrato: {title}",
    preheader: "{band} enviou-lhe o contrato “{title}” para ler e assinar.",
    kicker: "Contrato",
    headline: "O seu contrato\nestá pronto.",
    intro: "{band} enviou-lhe o contrato “{title}”. Abra-o para o ler e descarregar o PDF. Não precisa de conta.",
    cta: "Abrir o contrato",
    event: "Evento",
    date: "Data",
    pdfTitle: "O PDF",
    pdfText: "Pode descarregar o PDF na página do contrato.",
    noteTitle: "A assinatura",
    noteText: "Leia-o, assine-o e devolva-o a {band}: responda a este email com a cópia assinada.",
    fallbackTitle: "O botão não funciona?",
    fallbackText: "Cole este link no seu navegador:",
    footer: "Recebe este email porque {band} enviou um contrato para {to} através do BandWith. As respostas a este email chegam a {band}.",
  },
};

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

export const pickContractEmailLang = (lang: unknown): ContractEmailLang =>
  typeof lang === "string" && lang in CONTRACT_EMAIL_STRINGS ? (lang as ContractEmailLang) : "en";

/** "2026-12-12" in the client's language ("December 12, 2026"); "" when unknown. */
export function contractEmailDate(date: unknown, lang: ContractEmailLang): string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(date)) return "";
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleDateString(CONTRACT_EMAIL_STRINGS[lang].locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

/** The client's page of a contract (297): its token, and the language unless English. */
export const contractPageUrl = (appUrl: string, token: string, lang: ContractEmailLang): string =>
  `${appUrl}/contract.html?t=${encodeURIComponent(token)}${lang !== "en" ? `&l=${lang}` : ""}`;

export interface ContractEmailInput {
  lang: ContractEmailLang;
  band: string;
  title: string;
  event: string; // "" when none
  date: string; // already formatted, "" when none
  clientName: string; // "" when unknown
  to: string;
  url: string;
}

/** Template variables for "contract-link" (raw values). The page's address goes in QuoteURL (the ticket's button). */
export function contractEmailVars(i: ContractEmailInput): Record<string, string> {
  const s = CONTRACT_EMAIL_STRINGS[i.lang];
  const v = { band: i.band, title: i.title, to: i.to };
  const greet = i.clientName ? fill(s.greet, { name: i.clientName }) : s.greetNoName;
  // The BandWith ticket (ink, lime accent): contracts carry no brand snapshot.
  const t = brandTheme(null).quote;
  return {
    Subject: fill(s.subject, v),
    Preheader: fill(s.preheader, v),
    Kicker: s.kicker,
    Headline: s.headline,
    Intro: `${greet}\n${fill(s.intro, v)}`,
    CtaLabel: s.cta,
    QuoteURL: i.url,
    EventLabel: s.event,
    EventName: i.event || i.title,
    DateLabel: s.date,
    EventDate: i.date || "—",
    PdfTitle: s.pdfTitle,
    PdfText: s.pdfText,
    NoteTitle: s.noteTitle,
    NoteText: fill(s.noteText, v),
    FallbackTitle: s.fallbackTitle,
    FallbackText: s.fallbackText,
    FooterReason: fill(s.footer, v),
    BandName: i.band,
    BandLogoURL: "",
    TicketBg: t.bg,
    TicketFg: t.fg,
    TicketAccent: t.accent,
    TicketSoft: withAlpha(t.fg, 0.72),
    TicketLine: withAlpha(t.fg, 0.22),
    ActionBg: t.accent,
    ActionFg: textOn(t.accent),
  };
}

// ── One email a minute per contract (the quote emails' rule, round 4) ──────

/** The same interval as the quote emails (QUOTE_EMAIL_INTERVAL_MS). */
export const CONTRACT_EMAIL_INTERVAL_MS = 60 * 1000;

const ms = (iso: string | null | undefined) => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? t : null;
};

/** How long until the contract may get another email (0 = now). */
export function contractEmailWaitMs(emailedAt: string | null | undefined, now = Date.now(), intervalMs = CONTRACT_EMAIL_INTERVAL_MS): number {
  const last = ms(emailedAt);
  return last == null ? 0 : Math.max(0, last + intervalMs - now);
}

// The part of the Supabase client used here (keeps this module testable).
type Filter = {
  eq: (column: string, value: unknown) => Filter;
  or: (filters: string) => Filter;
  select: (columns: string) => PromiseLike<{ data: unknown[] | null; error: unknown }>;
} & PromiseLike<{ error: unknown }>;
export interface ContractClaimClient {
  from: (table: string) => { update: (values: Record<string, unknown>) => Filter };
}

/**
 * Takes the contract's email slot with one conditional update on
 * contracts.emailed_at (297): of two taps (or two admins) at the same
 * moment only one gets the row and sends. A refused send gives it back,
 * unless a later send took it meanwhile.
 */
export async function claimContractEmailSlot(
  admin: ContractClaimClient,
  contractId: string,
  previous: string | null,
  now = Date.now(),
  intervalMs = CONTRACT_EMAIL_INTERVAL_MS,
): Promise<{ at: string; release: () => PromiseLike<unknown> } | null> {
  const at = new Date(now).toISOString();
  const cutoff = new Date(now - intervalMs).toISOString();
  const { data, error } = await admin
    .from("contracts")
    .update({ emailed_at: at })
    .eq("id", contractId)
    .or(`emailed_at.is.null,emailed_at.lt.${cutoff}`)
    .select("id");
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return {
    at,
    release: () => admin.from("contracts").update({ emailed_at: previous }).eq("id", contractId).eq("emailed_at", at),
  };
}

/** One key per claimed slot, so a retry of the same send is one email. */
export const contractEmailIdempotencyKey = (contractId: string, slotAt: string): string => `contract-email/${contractId}/${slotAt}`;

export { MailServiceError };
