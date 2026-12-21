// The emails 291 (block 4-5 H1) sends a sub with no BandWith account: asked to
// a rehearsal for a gig they cover, one of its dates skipped (payload.what
// 'skipped'), or a poll for its date ('poll'). The row comes from 292's
// sub_email_outbox (kind 'rehearsal', server only), reserved by
// bw_sub_email_reserve; every typed text in its payload went through
// bw_sub_email_text and is escaped by renderEmail. The subjects are fixed.
//
// The reply link is not in the payload (GATE section 8): send-email reads the
// rehearsal request's token when it sends. Kept apart from send-email so the
// app's tests can check it without Deno. Values are plain text.
import { subStopPageUrl } from "./sub-email.ts";

export interface RehearsalEmailRow {
  id: string;
  kind: string;
  email: string | null;
  stop_token: string | null;
  payload: Record<string, unknown> | null;
}

export const REHEARSAL_SUBJECT = "A rehearsal for a gig you cover";
export const SKIPPED_SUBJECT = "A rehearsal date is off";
export const POLL_SUBJECT = "When can you rehearse?";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** "Tue, Jan 12" from yyyy-mm-dd (the calendar day, no time zone). */
export function shortDay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  if (!m) return "";
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

/** "7:00 PM" from "19:00" or "19:00:00". */
export function clock(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return "";
  const h = Number(m[1]);
  return `${h % 12 === 0 ? 12 : h % 12}:${m[2]} ${h < 12 ? "AM" : "PM"}`;
}

const clean = (value: unknown): string => String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120);

/**
 * Recipient and template values; null when the row can't be sent. pollDates:
 * the poll's dates (yyyy-mm-dd), read when the email is sent.
 */
export function subRehearsalEmail(
  row: RehearsalEmailRow | null | undefined,
  appUrl: string,
  replyToken: string | null | undefined,
  pollDates: string[] = [],
): { to: string; vars: Record<string, string> } | null {
  if (!row || row.kind !== "rehearsal" || !row.stop_token) return null;
  const to = String(row.email ?? "").trim().toLowerCase();
  const p = row.payload ?? {};
  const token = clean(replyToken);
  if (!EMAIL_RE.test(to) || !token) return null;
  const name = clean(p.name);
  const band = clean(p.band) || "The band";
  const forGig = clean(p.for_title);
  const when = [shortDay(clean(p.day)), [clock(clean(p.start)), clock(clean(p.end))].filter(Boolean).join("–")].filter(Boolean).join(" · ");
  const where = [clean(p.venue), clean(p.city)].filter(Boolean).join(", ");
  const hi = name ? `Hi ${name.split(/\s+/)[0]}, ` : "";
  const replyUrl = `${appUrl}/deputy.html?t=${encodeURIComponent(token)}`;
  // The same in the three emails.
  const common = {
    To: to,
    ReplyURL: replyUrl,
    WhenLabel: "When",
    WhereLabel: "Where",
    Where: where || "To be set",
    ForLabel: "For",
    ForGig: forGig || "—",
    NoteTitle: "No account needed",
    Reason: `You’re getting this because ${band} added you as a sub on BandWith.`,
    AppURL: appUrl,
    StopURL: subStopPageUrl(appUrl, row.stop_token),
  };
  if (p.what === "skipped") {
    const day = shortDay(clean(p.day));
    if (!day) return null;
    const intro = `${hi}${band} won’t rehearse on ${day}. The other dates stay as they are.`;
    return {
      to,
      vars: {
        ...common,
        Subject: SKIPPED_SUBJECT,
        Preheader: intro,
        Kicker: "Rehearsal off",
        Headline: `No rehearsal on ${day}`,
        Intro: intro,
        CtaLabel: "See the rehearsal",
        When: `Not on ${day}`,
        Note: "The link is yours: it shows the rehearsal, its other dates and its songs.",
      },
    };
  }
  if (p.what === "poll") {
    const days = [...new Set(pollDates.map((d) => shortDay(clean(d))).filter(Boolean))];
    if (days.length === 0) return null;
    const intro = `${hi}${band} is picking a rehearsal date${forGig ? ` for ${forGig}` : ""}. Tap every date you can make.`;
    return {
      to,
      vars: {
        ...common,
        Subject: POLL_SUBJECT,
        Preheader: intro,
        Kicker: "Rehearsal poll",
        Headline: POLL_SUBJECT,
        Intro: intro,
        CtaLabel: "Pick your dates",
        When: days.slice(0, 3).join(" · ") + (days.length > 3 ? ` and ${days.length - 3} more` : ""),
        Note: "The link is yours: the band sees the dates you pick. You can answer without signing up.",
      },
    };
  }
  const intro = `${hi}${band} asked you to rehearse${forGig ? ` for ${forGig}` : ""}. Say if you can make it: the band sees your answer.`;
  return {
    to,
    vars: {
      ...common,
      Subject: REHEARSAL_SUBJECT,
      Preheader: intro,
      Kicker: "New rehearsal",
      Headline: forGig ? `Rehearsal for ${forGig}` : "New rehearsal",
      Intro: intro,
      CtaLabel: "Answer the band",
      When: when || "To be set",
      Note: "The link is yours: it shows the rehearsal and its songs. You can answer without signing up.",
    },
  };
}
