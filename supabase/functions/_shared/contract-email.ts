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
    preheader: "{band} enviou para você o contrato “{title}” para ler e assinar.",
    kicker: "Contrato",
    headline: "Seu contrato\nestá pronto.",
    intro: "{band} enviou para você o contrato “{title}”. Abra para ler e baixar o PDF. Não precisa de conta.",
    cta: "Abrir o contrato",
    event: "Evento",
    date: "Data",
    pdfTitle: "O PDF",
    pdfText: "Você pode baixar o PDF na página do contrato.",
    noteTitle: "A assinatura",
    noteText: "Leia, assine e devolva para {band}: responda a este e-mail com a cópia assinada.",
    fallbackTitle: "O botão não funciona?",
    fallbackText: "Cole este link no seu navegador:",
    footer: "Você está recebendo este e-mail porque {band} enviou um contrato para {to} pelo BandWith. As respostas a este e-mail chegam a {band}.",
  },
};

/** An own key (not "constructor", "toString"…): Object.hasOwn, spelled for the app's older TypeScript lib too. */
const hasOwn = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));

export const pickContractEmailLang = (lang: unknown): ContractEmailLang =>
  typeof lang === "string" && hasOwn(CONTRACT_EMAIL_STRINGS, lang) ? (lang as ContractEmailLang) : "en";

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

// ── The server's gate (migration 297: bw_contract_email_begin) ─────────────
// One email a minute per contract, 30 a band a day, a plan check on the first
// send, never a signed contract or a rider: all decided in the database in one
// transaction (review 2, H1). send-email only turns its answer into a response.

/** What bw_contract_email_begin answers when it refuses (the app turns each `code` into its own message). */
export const CONTRACT_EMAIL_REFUSALS: Record<string, { status: number; error: string }> = {
  rider: { status: 400, error: "A rider is shared with its own web link" },
  contract_signed: { status: 409, error: "A signed contract is not emailed again" },
  no_client_email: { status: 400, error: "The contract has no client email" },
  too_soon: { status: 429, error: "An email was just sent" },
  plan_limit: { status: 402, error: "The plan's client limit is reached" },
  daily_limit: { status: 429, error: "The band reached today's limit of contract emails" },
  user_daily_limit: { status: 429, error: "You reached today's limit of contract emails" },
};

export interface ContractGate {
  ok: boolean;
  code?: string;
  token?: string;
  to?: string;
  at?: string;
  retry_after?: number;
  prev_emailed_at?: string | null;
  prev_token?: string | null;
  prev_token_email?: string | null;
}

/** The refusal to send back for the gate's answer, or null when it let the send through (an unknown answer is a refusal too). */
export function contractGateRefusal(gate: unknown): { status: number; code: string; error: string; retry_after?: number } | null {
  const g = (gate ?? {}) as ContractGate;
  if (g.ok === true && typeof g.token === "string" && /^[0-9a-f]{64}$/.test(g.token) && typeof g.to === "string" && typeof g.at === "string") return null;
  const code = typeof g.code === "string" && hasOwn(CONTRACT_EMAIL_REFUSALS, g.code) ? g.code : "not_allowed";
  const r = hasOwn(CONTRACT_EMAIL_REFUSALS, code) ? CONTRACT_EMAIL_REFUSALS[code] : { status: 409, error: "The contract can't be emailed now" };
  const wait = Number(g.retry_after);
  return { ...r, code, ...(code === "too_soon" && Number.isFinite(wait) && wait > 0 ? { retry_after: Math.ceil(wait) } : {}) };
}

/**
 * What bw_contract_email_done answered (migration 297, jsonb): the Sent mark was made, or refused
 * for the plan (review 4, L1: `code: 'plan_limit'`, so the app can show the plan prompt).
 */
export function contractDoneResult(raw: unknown): { marked: boolean; code?: string } {
  const r = (raw ?? {}) as { ok?: unknown; code?: unknown };
  if (r.ok === true) return { marked: true };
  return { marked: false, ...(r.code === "plan_limit" ? { code: "plan_limit" } : {}) };
}

/** One key per slot the gate gave (its `at`), so a retry of the same send is one email. */
export const contractEmailIdempotencyKey = (contractId: string, slotAt: string): string => `contract-email/${contractId}/${slotAt}`;

export { MailServiceError };
