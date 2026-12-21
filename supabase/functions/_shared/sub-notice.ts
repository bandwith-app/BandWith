// A sub with no BandWith account is told by email (migration 292, cases 282
// and 193): a request of theirs was withdrawn. The row comes from
// sub_email_outbox (server only), claimed once by bw_sub_email_claim; the
// values here are raw (renderEmail escapes them). Kept apart from send-email
// so the app's tests can check it without Deno.

export interface SubEmailRow {
  id: string;
  kind: string;
  email: string;
  deputy_name: string | null;
  band_name: string | null;
  event_title: string | null;
  event_date: string | null;
  venue: string | null;
  /** The other gigs of the same withdrawal: one email names them all (review of #736, L6). */
  more_gigs?: { title?: string | null; date?: string | null; venue?: string | null }[] | null;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (value: unknown, fallback: string): string =>
  String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) || fallback;

/** "Sat, Jan 23, 2027" (US English: the sub has no account, so no language); null date: "Date to be confirmed". */
export function subNoticeDate(day: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(day ?? ""));
  if (!m) return "Date to be confirmed";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/** Recipient and template values for a withdrawn request; null when the row can't be sent. */
export function subNoticeEmail(row: SubEmailRow | null | undefined, appUrl: string): { to: string; vars: Record<string, string> } | null {
  if (!row || row.kind !== "withdrawn") return null;
  const to = String(row.email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return null;
  const more = (Array.isArray(row.more_gigs) ? row.more_gigs : []).slice(0, 20);
  const gigs = [{ title: row.event_title, date: row.event_date, venue: row.venue }, ...more];
  const lines = gigs.map((g) => [subNoticeDate(g.date), clean(g.title, "a gig"), clean(g.venue, "")].filter(Boolean).join(" · "));
  const several = gigs.length > 1;
  return {
    to,
    vars: {
      To: to,
      AppURL: appUrl,
      // Never free text: the band's words stay in the body, escaped (re-review of #736, N1).
      Subject: several ? "Gigs you were asked for are off" : "A gig you were asked for is off",
      DeputyName: clean(row.deputy_name, "there"),
      BandName: clean(row.band_name, "The band"),
      // Many gigs: "Club night and 3 other gigs"; each gig has its own row below.
      EventName: several ? `${clean(row.event_title, "a gig")} and ${gigs.length - 1} other ${gigs.length === 2 ? "gig" : "gigs"}` : clean(row.event_title, "the gig"),
      EventDate: subNoticeDate(row.event_date),
      Venue: clean(row.venue, "") || "To be confirmed",
      // One row per gig (several only): date, title and venue together.
      GigList: several ? lines.join("\n") : "",
    },
  };
}
