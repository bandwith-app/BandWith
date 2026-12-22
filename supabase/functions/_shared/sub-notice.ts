// The email to a sub without an account (template "sub-notice", migration 298,
// block 8 of the 12-20 plan): a gig they were asked to play changed, was
// cancelled, or is tomorrow. The words were written by the database, in the
// language of the admin who asked them (292's sub_email_outbox.payload); here
// they are only checked, trimmed and turned into the template's values.
//
// No Deno here, so the app's tests load it as it is
// (src/lib/__tests__/subNotice.test.ts). Values are plain text: renderEmail
// escapes them.
import { subStopPageUrl } from "./sub-email.ts";

export type SubNoticeKind = "changed" | "cancelled" | "reminder";

/** A sub_email_outbox row, as bw_sub_email_claim gives it to send-email. */
export interface SubNoticeRow {
  id: string;
  kind: string;
  email: string | null;
  request_id: string | null;
  stop_token: string | null;
  payload: Record<string, unknown> | null;
}

/** A request now (deputy_requests); missing when it is gone with its gig. */
export type SubRequest = { status: string; token: string };

/** One gig of the email (payload.gigs): the words for an email about it alone, and its line in a list. */
interface NoticeGig {
  request_id?: unknown;
  title?: unknown;
  date?: unknown;
  venue?: unknown;
  when?: unknown;
  headline?: unknown;
  intro?: unknown;
  why?: unknown;
  note?: unknown;
}

/** Gigs named in one email; the rest are counted. */
const LISTED = 5;

// As the database's check: no <, >, comma, semicolon or double quote.
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isOutboxId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

const line = (v: unknown, max: number) =>
  String(v ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

const gigsOf = (row: SubNoticeRow): NoticeGig[] =>
  Array.isArray(row.payload?.gigs) ? (row.payload.gigs as unknown[]).filter((g): g is NoticeGig => !!g && typeof g === "object") : [];

/** The requests send-email reads before it sends. */
export const subNoticeRequestIds = (row: SubNoticeRow): string[] =>
  gigsOf(row).map((g) => g.request_id).filter(isOutboxId);

/**
 * The template's values, or why nothing is sent. A change or a reminder names
 * only the gigs the sub is still asked or booked for; a cancel goes whatever
 * the request says now (the gig is gone). Gigs cancelled or changed together
 * (a residency) are one email with a list. The button is there only with a
 * valid link token (a deleted gig has none).
 */
export function subNoticeVars(
  row: SubNoticeRow,
  requests: Record<string, SubRequest>,
  appUrl: string,
): { to: string; vars: Record<string, string> } | { skip: string } {
  const kind = row.kind as SubNoticeKind;
  if (!["changed", "cancelled", "reminder"].includes(kind)) return { skip: "unknown kind" };
  const to = line(row.email, 200).toLowerCase();
  if (!EMAIL_RE.test(to)) return { skip: "no address" };
  if (!row.stop_token) return { skip: "no stop link" };
  const goes: Record<SubNoticeKind, string[] | null> = {
    changed: ["pending", "available", "maybe"],
    reminder: ["available"],
    cancelled: null,
  };
  const requestOf = (g: NoticeGig): SubRequest | undefined => requests[String(g.request_id ?? "")];
  const all = gigsOf(row);
  const gigs = all
    .filter((g) => !goes[kind] || goes[kind].includes(requestOf(g)?.status ?? ""))
    .sort((a, b) => String(a.date ?? "9999").localeCompare(String(b.date ?? "9999")));
  if (all.length > 0 && gigs.length === 0) return { skip: kind === "reminder" ? "not playing" : "no longer asked" };

  const c = row.payload ?? {};
  const first = gigs[0] ?? {};
  const several = gigs.length > 1;
  const subject = line(several ? c.many_subject : c.subject, 160);
  const headline = line(several ? c.many_headline : first.headline, 80);
  if (!subject || !headline) return { skip: "no text" };
  const token = String(requestOf(first)?.token ?? "").toLowerCase();
  const root = appUrl.replace(/\/+$/, "");
  const link = TOKEN_RE.test(token) && kind !== "cancelled" ? `${root}/deputy.html?t=${token}` : "";
  const list = gigs.slice(0, LISTED).map((g) =>
    [line(g.when, 500), line(g.title, 80), line(g.venue, 120), kind === "changed" ? line(g.note, 500) : ""].filter(Boolean).join(" · ")
  );
  if (gigs.length > LISTED) list.push(line(c.many_more, 40).replace("{n}", String(gigs.length - LISTED)));

  return {
    to,
    vars: {
      Subject: subject,
      Kicker: line(several ? c.many_label : c.kicker, 60),
      BandName: line(c.band, 60),
      Headline: headline,
      Intro: line(several ? c.many_intro : first.intro, 900),
      CtaLabel: line(c.button, 40),
      LinkURL: link,
      GigListLabel: line(c.many_label, 30),
      GigList: several ? list.join("\n") : "",
      WhenLabel: line(c.when_label, 30),
      When: several ? "" : line(first.when, 500),
      WhereLabel: line(c.where_label, 30),
      Where: several ? "" : line(first.venue, 160),
      FooterReason: line(several ? c.many_why : first.why, 300),
      StopURL: subStopPageUrl(appUrl, row.stop_token),
      StopLabel: line(c.stop, 60) || "Stop these emails",
      AppURL: root,
    },
  };
}
