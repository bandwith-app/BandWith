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

/** The request now (deputy_requests), or null when it is gone with its gig. */
export type SubRequest = { status: string; token: string } | null;

// As the database's check: no <, >, comma, semicolon or double quote.
const EMAIL_RE = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isOutboxId = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

const line = (v: unknown, max: number) =>
  String(v ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/**
 * The template's values, or why nothing is sent. A change or a reminder goes
 * only while the sub is still asked or booked; a cancel goes whatever the
 * request says now (the gig is gone). The button is there only with a valid
 * link token (a deleted gig has none).
 */
export function subNoticeVars(
  row: SubNoticeRow,
  request: SubRequest,
  appUrl: string,
): { to: string; vars: Record<string, string> } | { skip: string } {
  const status = request?.status ?? null;
  const kind = row.kind as SubNoticeKind;
  if (!["changed", "cancelled", "reminder"].includes(kind)) return { skip: "unknown kind" };
  const to = line(row.email, 200).toLowerCase();
  if (!EMAIL_RE.test(to)) return { skip: "no address" };
  if (!row.stop_token) return { skip: "no stop link" };
  if (kind === "changed" && !["pending", "available", "maybe"].includes(status ?? "")) return { skip: "no longer asked" };
  if (kind === "reminder" && status !== "available") return { skip: "not playing" };

  const c = row.payload ?? {};
  const subject = line(c.subject, 160);
  const headline = line(c.headline, 80);
  if (!subject || !headline) return { skip: "no text" };
  const token = String(request?.token ?? "").toLowerCase();
  const link = TOKEN_RE.test(token) && kind !== "cancelled"
    ? `${appUrl.replace(/\/+$/, "")}/deputy.html?t=${token}`
    : "";

  return {
    to,
    vars: {
      Subject: subject,
      Kicker: line(c.kicker, 60),
      BandName: line(c.band, 60),
      Headline: headline,
      Intro: line(c.intro, 400),
      CtaLabel: line(c.button, 40),
      LinkURL: link,
      WhenLabel: line(c.when_label, 30),
      When: line(c.when, 120),
      WhereLabel: line(c.where_label, 30),
      Where: line(c.where, 160),
      FooterReason: line(c.why, 300),
      StopURL: subStopPageUrl(appUrl, row.stop_token),
      StopLabel: line(c.stop, 60) || "Stop these emails",
      AppURL: appUrl.replace(/\/+$/, ""),
    },
  };
}
