// The email to us about a report (migration 314, App Store guideline 1.2): what
// was reported, why, and by its ids where to find it. Plain text, to our own
// support inbox only. It says a report came in, never from whom: a forwarded
// or quoted email must not tell the band who reported.
//
// No Deno here, so the app's tests load it as it is
// (src/lib/__tests__/contentReport.test.ts).

/** A content_reports row, the columns send-email reads. */
export interface ContentReportRow {
  id: string;
  created_at: string;
  kind: string;
  reason: string;
  note: string | null;
  content: string | null;
  file_name: string | null;
  written_at: string | null;
  content_id: string;
  reported_id: string | null;
  reported_name: string | null;
  band_id: string | null;
  chat_id: string | null;
  also_blocked: boolean | null;
  /** A block on its own (reason 'block'): where it was made. */
  came_from: string | null;
  emailed_at: string | null;
  /** 2 or more: sent again with something changed. */
  revision: number;
}

export const CONTENT_REPORT_COLUMNS =
  "id, created_at, kind, reason, note, content, file_name, written_at, content_id, reported_id, reported_name, band_id, chat_id, also_blocked, came_from, emailed_at, revision";

const KINDS: Record<string, string> = {
  message: "chat message",
  band_file: "band file",
  rehearsal_note: "rehearsal note",
  song_suggestion: "song suggestion",
  person: "person",
};
const REASONS: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment or threats",
  sexual_violent: "Sexual or violent content",
  other: "Something else",
  block: "Blocked, without a report",
};
const FROM: Record<string, string> = { card: "their card in a band", chat: "their direct chat" };

/** "Dec 23, 2026, 3:05 PM ET" */
const when = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).replace(/\u202f/g, " ")} ET`;
};

export function contentReportEmail(row: ContentReportRow): { subject: string; text: string } {
  const reason = REASONS[row.reason] ?? row.reason;
  const kind = KINDS[row.kind] ?? row.kind;
  const block = row.reason === "block";
  const day = 24 * 60 * 60 * 1000;
  const due = new Date(new Date(row.created_at).getTime() + day);
  // One paragraph each; what isn't there leaves no empty line.
  const parts: Array<Array<string | null>> = [
    [block ? "Somebody blocked a person. They didn't report anything: no message comes with it." : `Somebody reported a ${kind}.`, row.revision > 1 ? "They changed the report after sending it: this is how it is now." : null],
    [
      block ? null : `Why: ${reason}`,
      row.note ? `Their note: ${row.note}` : null,
      `${block ? "Blocked" : "Reported"} person: ${row.reported_name ?? "(no name)"}`,
      block && row.came_from ? `From: ${FROM[row.came_from] ?? row.came_from}` : null,
      row.also_blocked && !block ? "They also blocked this person." : null,
    ],
    [
      row.content ? `What it says:\n${row.content}` : null,
      row.file_name ? `File: ${row.file_name}` : null,
      row.written_at ? `Written: ${when(row.written_at)}` : null,
    ],
    [
      `${block ? "Blocked" : "Reported"}: ${when(row.created_at)}. We promised to look at it by ${when(due.toISOString())}.`,
      `Don't tell the band, or the person, that somebody ${block ? "blocked them" : "reported it"}.`,
    ],
    [
      `Report ${row.id}`,
      `${row.kind} ${row.content_id}`,
      row.reported_id ? `person ${row.reported_id}` : null,
      row.band_id ? `band ${row.band_id}` : null,
      row.chat_id ? `chat ${row.chat_id}` : null,
      "Everything is in the table content_reports: write handled_at and outcome there when it is dealt with.",
    ],
  ];
  const text = parts.map((p) => p.filter((l) => l !== null).join("\n")).filter(Boolean).join("\n\n");
  return { subject: block ? "A person was blocked" : `Report: ${reason} (${kind})`, text };
}

const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

/** Our support inbox: the reply address, or the public one when it isn't set. */
export const reportInbox = (configured: string | null | undefined): string => {
  const plain = (configured ?? "").match(/<([^>]+)>/)?.[1] ?? (configured ?? "").trim();
  return EMAIL_RE.test(plain) ? plain : "ciao@bandwith.fun";
};
