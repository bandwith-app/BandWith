// A sub with no BandWith account is told by email (migration 292, cases 282
// and 193): a request of theirs was withdrawn. The row comes from
// sub_email_outbox (server only), claimed by bw_sub_email_claim; its payload's
// texts went through bw_sub_email_text, and renderEmail escapes them. Kept
// apart from send-email so the app's tests can check it without Deno.
import { subStopPageUrl } from "./sub-email.ts";
import { emailLang, type EmailLang } from "./band-email-words.ts";
import { shortDay } from "./sub-when.ts";

export interface SubWithdrawnGig {
  title?: string | null;
  date?: string | null;
  venue?: string | null;
  /** 291: the sub's rehearsals for this gig went with it. */
  rehearsals?: boolean;
}

export interface SubWithdrawnRow {
  id: string;
  kind: string;
  email: string | null;
  stop_token: string | null;
  payload: {
    deputy_name?: string | null;
    band_name?: string | null;
    /** The language of who asked them (351). */
    lang?: string | null;
    /** The gigs withdrawn together: one email names them all (review of #736, L6). */
    gigs?: SubWithdrawnGig[] | null;
  } | null;
}

// As the database's check: no <, >, comma, semicolon or double quote.
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const clean = (value: unknown, fallback: string): string =>
  String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) || fallback;

const WORDS = {
  en: {
    noDate: "Date to be confirmed", there: "there", theBand: "The band", gig: "Gig", aGig: "a gig", theGig: "the gig", noVenue: "To be confirmed",
    one: "A gig you were asked for is off", several: "Gigs you were asked for are off", rehearsalsOff: "rehearsals off too",
    andMore: (n: number) => `and ${n} more`,
    andOthers: (first: string, n: number) => `${first} and ${n} other ${n === 1 ? "gig" : "gigs"}`,
    rehearsalsLine: " Its rehearsals are off for you too.",
  },
  it: {
    noDate: "Data da confermare", there: "musicista", theBand: "La band", gig: "Gig", aGig: "un gig", theGig: "il gig", noVenue: "Da confermare",
    one: "Un gig per cui ti avevano chiesto è saltato", several: "I gig per cui ti avevano chiesto sono saltati", rehearsalsOff: "saltano anche le prove",
    andMore: (n: number) => `e altri ${n}`,
    andOthers: (first: string, n: number) => `${first} e ${n === 1 ? "un altro gig" : `altri ${n} gig`}`,
    rehearsalsLine: " Anche le sue prove sono annullate per te.",
  },
  es: {
    noDate: "Fecha por confirmar", there: "músico", theBand: "La banda", gig: "Concierto", aGig: "un concierto", theGig: "el concierto", noVenue: "Por confirmar",
    one: "Se ha caído un concierto para el que te pidieron", several: "Se han caído conciertos para los que te pidieron", rehearsalsOff: "también sin ensayos",
    andMore: (n: number) => `y ${n} más`,
    andOthers: (first: string, n: number) => `${first} y ${n === 1 ? "otro concierto" : `otros ${n} conciertos`}`,
    rehearsalsLine: " Sus ensayos también se cancelan para ti.",
  },
  fr: {
    noDate: "Date à confirmer", there: "musicien", theBand: "Le groupe", gig: "Concert", aGig: "un concert", theGig: "le concert", noVenue: "À confirmer",
    one: "Un concert pour lequel on t’a sollicité tombe à l’eau", several: "Des concerts pour lesquels on t’a sollicité tombent à l’eau", rehearsalsOff: "répétitions annulées aussi",
    andMore: (n: number) => `et ${n} autres`,
    andOthers: (first: string, n: number) => `${first} et ${n === 1 ? "un autre concert" : `${n} autres concerts`}`,
    rehearsalsLine: " Ses répétitions sont aussi annulées pour toi.",
  },
  de: {
    noDate: "Datum noch offen", there: "du", theBand: "Die Band", gig: "Gig", aGig: "ein Gig", theGig: "der Gig", noVenue: "Noch offen",
    one: "Ein Gig, für den du angefragt warst, fällt weg", several: "Gigs, für die du angefragt warst, fallen weg", rehearsalsOff: "Proben fallen auch weg",
    andMore: (n: number) => `und ${n} weitere`,
    andOthers: (first: string, n: number) => `${first} und ${n === 1 ? "ein weiterer Gig" : `${n} weitere Gigs`}`,
    rehearsalsLine: " Die Proben dafür fallen für dich auch weg.",
  },
  pt: {
    noDate: "Data a confirmar", there: "músico", theBand: "A banda", gig: "Show", aGig: "um show", theGig: "o show", noVenue: "A confirmar",
    one: "Caiu um show para o qual chamaram você", several: "Caíram shows para os quais chamaram você", rehearsalsOff: "ensaios cancelados também",
    andMore: (n: number) => `e mais ${n}`,
    andOthers: (first: string, n: number) => `${first} e ${n === 1 ? "outro show" : `outros ${n} shows`}`,
    rehearsalsLine: " Os ensaios dessa data também foram cancelados para você.",
  },
};

/** "Sat, Jan 23, 2027" in English, the gig emails' short day and the year elsewhere; no date: "Date to be confirmed". */
export function subWithdrawnDate(day: string | null | undefined, lang: EmailLang = "en"): string {
  const iso = String(day ?? "");
  const said = shortDay(iso, lang);
  if (!said) return WORDS[lang].noDate;
  return `${said}${lang === "en" ? "," : ""} ${iso.slice(0, 4)}`;
}

/** Recipient, language (who asked them, 351) and template values for a withdrawn request; null when the row can't be sent. */
export function subWithdrawnEmail(row: SubWithdrawnRow | null | undefined, appUrl: string): { to: string; lang: EmailLang; vars: Record<string, string> } | null {
  if (!row || row.kind !== "withdrawn" || !row.stop_token) return null;
  const to = String(row.email ?? "").trim().toLowerCase();
  const gigs = Array.isArray(row.payload?.gigs) ? row.payload.gigs : [];
  if (!EMAIL_RE.test(to) || gigs.length === 0) return null;
  const lang = emailLang(row.payload?.lang);
  const w = WORDS[lang];
  const several = gigs.length > 1;
  const first = gigs[0];
  const byDate = [...gigs].sort((a, b) => String(a.date ?? "9999").localeCompare(String(b.date ?? "9999")));
  // At most 5 listed (GATE section 9, M4), the earliest ones.
  const lines = byDate
    .slice(0, 5)
    .map((g) => [subWithdrawnDate(g.date, lang), clean(g.title, w.gig), clean(g.venue, ""), several && g.rehearsals ? w.rehearsalsOff : ""].filter(Boolean).join(" · "));
  if (byDate.length > 5) lines.push(w.andMore(byDate.length - 5));
  return {
    to,
    lang,
    vars: {
      To: to,
      AppURL: appUrl,
      StopURL: subStopPageUrl(appUrl, row.stop_token),
      // Never free text: the band's words stay in the body, escaped (re-review of #736, N1).
      Subject: several ? w.several : w.one,
      DeputyName: clean(row.payload?.deputy_name, w.there),
      BandName: clean(row.payload?.band_name, w.theBand),
      // Many gigs: "Club night and 3 other gigs"; each gig has its own row below.
      EventName: several ? w.andOthers(clean(first.title, w.aGig), gigs.length - 1) : clean(first.title, w.theGig),
      EventDate: subWithdrawnDate(first.date, lang),
      Venue: clean(first.venue, "") || w.noVenue,
      // One row per gig (several only): date, title and venue together.
      GigList: several ? lines.join("\n") : "",
      // Said once, only when there were some; several gigs say it per line.
      RehearsalsLine: !several && first.rehearsals ? w.rehearsalsLine : "",
    },
  };
}
