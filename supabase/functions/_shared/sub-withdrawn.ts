// A sub with no BandWith account is told by email (migration 292, cases 282
// and 193): a request of theirs was withdrawn. The row comes from
// sub_email_outbox (server only), claimed by bw_sub_email_claim; its payload's
// texts went through bw_sub_email_text, and renderEmail escapes them. Kept
// apart from send-email so the app's tests can check it without Deno.
import { subStopPageUrl } from "./sub-email.ts";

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
    /** The gigs withdrawn together: one email names them all (review of #736, L6). */
    gigs?: SubWithdrawnGig[] | null;
  } | null;
}

// As the database's check: no <, >, comma, semicolon or double quote.
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const clean = (value: unknown, fallback: string): string =>
  String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) || fallback;

/** "Sat, Jan 23, 2027" (US English: the sub has no account, so no language); null date: "Date to be confirmed". */
export function subWithdrawnDate(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? ""));
  if (!m) return "Date to be confirmed";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Recipient and template values for a withdrawn request; null when the row can't be sent. */
export function subWithdrawnEmail(row: SubWithdrawnRow | null | undefined, appUrl: string): { to: string; vars: Record<string, string> } | null {
  if (!row || row.kind !== "withdrawn" || !row.stop_token) return null;
  const to = String(row.email ?? "").trim().toLowerCase();
  const gigs = Array.isArray(row.payload?.gigs) ? row.payload.gigs : [];
  if (!EMAIL_RE.test(to) || gigs.length === 0) return null;
  const several = gigs.length > 1;
  const first = gigs[0];
  const byDate = [...gigs].sort((a, b) => String(a.date ?? "9999").localeCompare(String(b.date ?? "9999")));
  // At most 5 listed (GATE section 9, M4), the earliest ones.
  const lines = byDate
    .slice(0, 5)
    .map((g) => [subWithdrawnDate(g.date), clean(g.title, "Gig"), clean(g.venue, ""), several && g.rehearsals ? "rehearsals off too" : ""].filter(Boolean).join(" · "));
  if (byDate.length > 5) lines.push(`and ${byDate.length - 5} more`);
  return {
    to,
    vars: {
      To: to,
      AppURL: appUrl,
      StopURL: subStopPageUrl(appUrl, row.stop_token),
      // Never free text: the band's words stay in the body, escaped (re-review of #736, N1).
      Subject: several ? "Gigs you were asked for are off" : "A gig you were asked for is off",
      DeputyName: clean(row.payload?.deputy_name, "there"),
      BandName: clean(row.payload?.band_name, "The band"),
      // Many gigs: "Club night and 3 other gigs"; each gig has its own row below.
      EventName: several ? `${clean(first.title, "a gig")} and ${gigs.length - 1} other ${gigs.length === 2 ? "gig" : "gigs"}` : clean(first.title, "the gig"),
      EventDate: subWithdrawnDate(first.date),
      Venue: clean(first.venue, "") || "To be confirmed",
      // One row per gig (several only): date, title and venue together.
      GigList: several ? lines.join("\n") : "",
      // Said once, only when there were some; several gigs say it per line.
      RehearsalsLine: !several && first.rehearsals ? " Its rehearsals are off for you too." : "",
    },
  };
}
