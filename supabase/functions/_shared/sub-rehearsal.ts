// The email to a sub with no BandWith account about a rehearsal (template
// "sub-rehearsal", migration 291, block 4-5 H1): asked to a rehearsal for a
// gig they cover, and every change after (moved, place, a date skipped, new
// songs, cancelled), plus the rehearsal poll for the gig.
//
// Kept free of imports so the app's tests load it as it is
// (src/lib/__tests__/subRehearsalEmail.test.ts). Values are plain text:
// renderEmail escapes them, and "\n" becomes <br>.

export type SubRehearsalKind = "rehearsal" | "changed" | "cancelled" | "skipped" | "setlist" | "poll";

/** What the server read for the request (never the payload's own words). */
export interface SubRehearsalFacts {
  kind: SubRehearsalKind;
  name: string;
  band: string;
  title: string;
  forGig: string;
  /** yyyy-mm-dd */
  date: string;
  start: string;
  end: string;
  venue: string;
  city: string;
  changes: string[];
  /** yyyy-mm-dd, for "skipped". */
  skippedDate: string;
  replyUrl: string;
  appUrl: string;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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

export function subRehearsalVars(f: SubRehearsalFacts): Record<string, string> {
  const day = shortDay(f.date);
  const time = [clock(f.start), clock(f.end)].filter(Boolean).join("–");
  const when = [day, time].filter(Boolean).join(" · ");
  const where = [f.venue, f.city].filter(Boolean).join(", ");
  const band = f.band || "The band";
  const forGig = f.forGig ? ` for ${f.forGig}` : "";
  const hi = f.name ? `Hi ${f.name.split(/\s+/)[0]}, ` : "";
  const moved = f.changes.includes("date") || f.changes.includes("time");
  const place = f.changes.includes("venue") || f.changes.includes("address");

  let subject: string;
  let kicker: string;
  let headline: string;
  let intro: string;
  let cta = "Open the rehearsal";
  let noteTitle = "What changes for you?";
  let note = "Nothing to do unless you can’t make it: answer from the link and the band sees it.";
  switch (f.kind) {
    case "rehearsal":
      subject = `${band}: rehearsal${forGig}`;
      kicker = "New rehearsal";
      headline = f.forGig ? `Rehearsal for ${f.forGig}` : "New rehearsal";
      intro = `${hi}${band} asked you to rehearse${forGig}. Say if you can make it: the band sees your answer.`;
      cta = "Answer the band";
      noteTitle = "No account needed";
      note = "The link is yours: it shows the rehearsal, its songs and every change. You can answer without signing up.";
      break;
    case "cancelled":
      subject = `${band}: rehearsal cancelled`;
      kicker = "Rehearsal cancelled";
      headline = "This rehearsal won’t happen";
      intro = `${hi}${band} cancelled the rehearsal${forGig} on ${day || "its date"}. Nothing to do.`;
      cta = "See the details";
      noteTitle = "And the gig?";
      note = f.forGig ? `You still cover ${f.forGig}: that doesn’t change.` : "Any gig you cover doesn’t change.";
      break;
    case "skipped":
      subject = `${band}: no rehearsal on ${shortDay(f.skippedDate)}`;
      kicker = "Date skipped";
      headline = `No rehearsal on ${shortDay(f.skippedDate)}`;
      intro = `${hi}${band} took out one date of “${f.title || "the rehearsal"}”. The other dates stay.`;
      break;
    case "setlist":
      subject = `${band}: new songs for the rehearsal`;
      kicker = "New songs";
      headline = "Check the songs";
      intro = `${hi}the songs for the rehearsal${forGig} changed. Check keys and files before you go.`;
      cta = "See the songs";
      break;
    case "poll":
      subject = `${band}: when can you rehearse?`;
      kicker = "Pick the dates";
      headline = "When can you rehearse?";
      intro = `${hi}${band} is picking a date to rehearse${forGig}. Tick the dates that work for you.`;
      cta = "Pick the dates";
      noteTitle = "No account needed";
      note = "Answer from the link; the band sees your dates next to theirs.";
      break;
    default:
      subject = moved ? `${band}: rehearsal moved` : place ? `${band}: rehearsal place changed` : `${band}: rehearsal changed`;
      kicker = moved ? "Rehearsal moved" : place ? "New place" : "Rehearsal changed";
      headline = moved ? `Now ${when}` : place ? `Now at ${where || "a new place"}` : "Rehearsal changed";
      intro = `${hi}${band} changed the rehearsal${forGig}. Here is how it is now.`;
  }

  return {
    Subject: subject,
    Preheader: intro,
    Kicker: kicker,
    Headline: headline,
    Intro: intro,
    CtaLabel: cta,
    ReplyURL: f.replyUrl,
    WhenLabel: "When",
    When: when || "To be set",
    WhereLabel: "Where",
    Where: where || "To be set",
    ForLabel: "For",
    ForGig: f.forGig || "—",
    NoteTitle: noteTitle,
    Note: note,
    Reason: `You’re getting this because ${band} added you as a sub on BandWith.`,
    AppURL: f.appUrl,
  };
}
