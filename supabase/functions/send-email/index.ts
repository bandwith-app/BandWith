// Supabase Edge Function for sending app emails through Resend.
//
// The HTML comes from ../_shared/email-templates.ts, which is GENERATED from
// supabase/email-templates/_source/build.py (the approved designs). Edit the
// designs there, never the HTML here.

import { BILLING_ALERT_COLUMNS, billingAlertEmail, type BillingAlertRow } from "../_shared/billing-alert.ts";
import { CONTENT_REPORT_COLUMNS, contentReportEmail, reportInbox, type ContentReportRow } from "../_shared/content-report.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import {
  activeBandIds,
  adminClient,
  Caller,
  corsHeaders,
  HttpError,
  requireBandAdmin,
  requireCaller,
} from "../_shared/auth.ts";
import { callerDeletionRefusal } from "../_shared/deletion-gate.ts";
import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";
import { EmailTemplateName, renderEmail } from "../_shared/email-templates.ts";
import { BAND_EMAIL_VALUES, readerLang, renderBandEmail, roleInLang } from "../_shared/band-email-words.ts";
import { inviteLink } from "../_shared/invite-email.ts";
import { signQuotePdf } from "../_shared/quote-pdf-path.ts";
import {
  pickQuoteEmailLang,
  quoteEmailDate,
  quoteEmailAbout,
  quoteEmailUnread,
  quoteEmailVars,
  type QuoteEmailKind,
  quoteBalanceEmailVars,
  type QuoteEmailBrand,
  quoteEmailMoney,
  QUOTE_EMAIL_STRINGS,
  type QuoteBalanceKind,
} from "../_shared/quote-email-strings.ts";
import { replyTo } from "../_shared/email-reply-to.ts";
import { shownEmail } from "../_shared/chat-push.ts";
import { bandNudgeVars, type NudgeBand } from "../_shared/band-nudge.ts";
import { countToCome, NIGHT_COLUMNS, type NightRow, toCome, wallClock } from "../_shared/next-night.ts";
import { subWithdrawnEmail, type SubWithdrawnRow } from "../_shared/sub-withdrawn.ts";
import { rehearsalOff, subRehearsalEmail, type RehearsalEmailRow } from "../_shared/sub-rehearsal.ts";
import { answerSubStop, subEmailIdempotencyKey, subUnsubscribeHeaders } from "../_shared/sub-email.ts";
import { isOutboxId, subNoticeRequestIds, subNoticeVars, type SubNoticeRow, type SubRequest } from "../_shared/sub-notice.ts";
import {
  type ClaimClient,
  claimQuoteEmailSlot,
  MailServiceError,
  QUOTE_EMAIL_INTERVAL_MS,
  quoteEmailIdempotencyKey,
  quoteEmailRetryAfter,
  quoteEmailWaitMs,
  sentNothing,
  staleBalanceVersion,
} from "../_shared/quote-email-claim.ts";
import {
  contractEmailDate,
  contractEmailIdempotencyKey,
  contractEmailVars,
  contractDoneResult,
  contractGateRefusal,
  contractPageUrl,
  type ContractGate,
  pickContractEmailLang,
} from "../_shared/contract-email.ts";

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
// Set EMAIL_FROM (e.g. "BandWith <noreply@your-domain>") once a sender domain
// is verified in Resend; the resend.dev test sender only delivers to the Resend
// account owner.
const FROM_EMAIL = Deno.env.get("EMAIL_FROM") || "BandWith <onboarding@resend.dev>";
// Replies reach a person, not noreply@: the EMAIL_REPLY_TO inbox (ciao@bandwith.fun).
const REPLY_TO = Deno.env.get("EMAIL_REPLY_TO");
const REPLY = replyTo({ configured: REPLY_TO });
// The deployed web app (= Supabase Auth site_url, the APP_URL secret). Note: bandwith.app belongs
// to an unrelated product; never link to it.
const DEFAULT_APP_URL = "https://app.bandwith.fun"; // = src/lib/appUrl.ts
// Previous addresses: they still serve the app and installed apps (up to
// 1.0.7) still send links on bandwith-beryl.vercel.app, so they stay allowed.
const LEGACY_APP_HOSTS = ["bandwith-beryl.vercel.app", "bandwith.pages.dev", "band-with.vercel.app"];

type EmailType =
  | "onboarding_invite"
  | "onboarding_reminder"
  | "member_joined"
  | "invite_expired"
  | "welcome"
  | "product_update"
  | "band_nudge"
  | "sub_notice";

const TEMPLATE_FOR: Record<EmailType, EmailTemplateName> = {
  onboarding_invite: "band-invite",
  onboarding_reminder: "invite-reminder",
  member_joined: "member-joined",
  invite_expired: "invite-expired",
  welcome: "welcome",
  product_update: "product-update",
  band_nudge: "band-nudge",
  sub_notice: "sub-notice",
};

interface EmailRequest {
  type: EmailType;
  data: {
    to: string;
    bandId?: string;
    inviterName?: string;
    inviteUrl?: string;
    role?: string;
    newMemberName?: string;
    newMemberEmail?: string;
    inviteeName?: string;
    firstName?: string;
    daysRemaining?: number;
    /** Who sent the invitation (server only): their language when the invitee has none. */
    inviterId?: string;
    /** Invitation token: app callers name the invitation, the server reads the rest. */
    token?: string;
  };
}

// ── Security helpers ────────────────────────────────────────────────────────
// Values are HTML-escaped by renderEmail; here they are only trimmed and
// length-capped. Links may only point at the app's own host, otherwise this
// function is a free phishing relay sending from the BandWith address.
const clean = (value: unknown, fallback = ""): string =>
  String(value ?? "").replace(/[\r\n\t]+/g, " ").trim().slice(0, 120) || fallback;

const appUrl = (): string =>
  (Deno.env.get("APP_URL") || Deno.env.get("SITE_URL") || DEFAULT_APP_URL).replace(/\/+$/, "");

const allowedLinkHosts = (): string[] => {
  const hosts = new Set<string>([new URL(DEFAULT_APP_URL).host, ...LEGACY_APP_HOSTS]);
  for (const raw of [Deno.env.get("APP_URL"), Deno.env.get("SITE_URL")]) {
    try {
      if (raw) hosts.add(new URL(raw).host);
    } catch { /* ignore malformed env */ }
  }
  (Deno.env.get("EMAIL_ALLOWED_LINK_HOSTS") ?? "")
    .split(",").map((h) => h.trim()).filter(Boolean).forEach((h) => hosts.add(h));
  return [...hosts];
};

const safeLink = (value: unknown): string => {
  try {
    const url = new URL(String(value));
    if (url.protocol !== "https:" || !allowedLinkHosts().includes(url.host)) {
      throw new HttpError(400, "Link not allowed");
    }
    return url.toString();
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, "Invalid link");
  }
};

/** "today" / "tomorrow" / "in N days" for the reminder copy. */
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ── Database-triggered emails ───────────────────────────────────────────────
// Triggers only send ids; everything shown in the email is looked up here.
interface DispatchData {
  userId?: string;
  bandId?: string;
  recipientId?: string;
  memberUserId?: string;
  invitationId?: string;
  issueId?: string;
  userIds?: string[];
  /** band_nudge (230): one email per admin, naming their quiet bands. */
  nudges?: { userId?: string; bandIds?: string[] }[];
}

/**
 * POST to Resend, waiting and retrying when rate limited (429). Round 5:
 * `idempotencyKey` makes a retry of the same send one email; a refusal
 * carries its HTTP status (MailServiceError).
 */
async function resend(path: string, body: unknown, idempotencyKey?: string) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://api.resend.com${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${RESEND_API_KEY}`,
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(body),
    });
    if (res.status === 429 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) {
      console.error("Resend error:", await res.text());
      throw new MailServiceError("Failed to send email", res.status);
    }
    return await res.json();
  }
}

// ── Product updates (065) ──────────────────────────────────────────────────
// Server only: bw_send_product_update() sends {issueId, userIds} in batches.
const text = (value: unknown, max: number): string =>
  String(value ?? "").replace(/\r\n?/g, "\n").replace(/[\t ]+/g, " ").trim().slice(0, max);
const oneLine = (value: unknown, max: number): string => text(value, max).replace(/\s*\n\s*/g, " ");

interface ProductUpdateRow {
  issue_label: string;
  preheader: string;
  headline: string;
  intro: string;
  cta_label: string | null;
  cta_url: string | null;
  items: { title?: string; text?: string; url?: string }[] | null;
}

async function sendProductUpdate(admin: SupabaseClient, data: DispatchData) {
  const { data: row } = await admin
    .from("bw_product_updates")
    .select("issue_label, preheader, headline, intro, cta_label, cta_url, items")
    .eq("id", data?.issueId ?? "")
    .maybeSingle();
  const issue = row as ProductUpdateRow | null;
  if (!issue) throw new HttpError(404, "Product update not found");

  const linkOr = (url: unknown) => (url ? safeLink(url) : appUrl());
  const items = Array.isArray(issue.items) ? issue.items : [];
  const base: Record<string, string> = {
    AppURL: appUrl(),
    IssueLabel: oneLine(issue.issue_label, 40),
    Preheader: oneLine(issue.preheader, 160),
    Headline: text(issue.headline, 90), // line breaks become <br>
    Intro: oneLine(issue.intro, 500),
    CtaLabel: oneLine(issue.cta_label, 40) || "See what’s new",
    CtaURL: linkOr(issue.cta_url),
  };
  [0, 1, 2].forEach((i) => {
    const item = items[i] ?? {};
    base[`Item${i + 1}Title`] = oneLine(item.title, 60);
    base[`Item${i + 1}Text`] = oneLine(item.text, 300);
    if (i < 2) base[`Item${i + 1}URL`] = linkOr(item.url);
  });

  const emails: unknown[] = [];
  let skipped = 0;
  for (const id of (Array.isArray(data.userIds) ? data.userIds : []).slice(0, 50)) {
    const user = await authUser(admin, id);
    const to = (user?.email ?? "").trim().toLowerCase();
    const prefs = (await profileOf(admin, id))?.notification_preferences;
    // Opt-out: the email switch or the product updates switch turned off.
    if (!EMAIL_RE.test(to) || emailOff(prefs) || String(prefs?.product_updates) === "false") {
      skipped++;
      continue;
    }
    const { data: sig } = await admin.rpc("bw_unsubscribe_sig", { p_user: id });
    if (typeof sig !== "string" || sig.length !== 64) {
      skipped++;
      continue;
    }
    const unsubscribeUrl = `${appUrl()}/unsubscribe.html?u=${encodeURIComponent(id)}&s=${sig}`;
    const { subject, html } = renderEmail("product-update", { ...base, To: to, UnsubscribeURL: unsubscribeUrl });
    emails.push({ from: FROM_EMAIL, ...REPLY, to: [to], subject, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` } });
  }

  if (emails.length) await resend("/emails/batch", emails);
  console.log(`Product update: sent ${emails.length}, skipped ${skipped}`);
  return { sent: emails.length, skipped };
}

// ── Quiet band reminder (230) ───────────────────────────────────────────────
// Server only: bw_band_nudge_sweep() sends {nudges: [{userId, bandIds}]}.
// Everything is read again here: the person must still be an active admin of
// each band, with email and product news on (the same opt-out and unsubscribe
// link as product news).
const NUDGE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function nudgeBand(admin: SupabaseClient, userId: string, bandId: string): Promise<NudgeBand | null> {
  const { data: membership } = await admin
    .from("band_members")
    .select("role, is_active, left_at, bands(id, name, time_zone)")
    .eq("band_id", bandId)
    .eq("user_id", userId)
    .maybeSingle();
  const m = membership as { role: string; is_active: boolean; left_at: string | null; bands: { id: string; name: string; time_zone: string | null } | null } | null;
  if (!m || m.role !== "admin" || !m.is_active || m.left_at || !m.bands?.name) return null;
  const now = wallClock(new Date(), m.bands.time_zone);
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [members, upcomingGigs, setlists] = await Promise.all([
    count(admin.from("band_members").select("user_id", { count: "exact", head: true })
      .eq("band_id", bandId).eq("is_active", true).is("left_at", null)),
    // Read, not counted there: what repeats is dated on its first night, one called off is not to come.
    admin.from("events").select(NIGHT_COLUMNS)
      .eq("band_id", bandId).neq("event_type", "rehearsal").neq("event_type", "quote").or(toCome(now))
      .then(({ data }) => (data ? countToCome(data as NightRow[], now) : null)),
    count(admin.from("setlists").select("id", { count: "exact", head: true }).eq("band_id", bandId)),
  ]);
  // Not known: nobody is told to add a gig they may have.
  if (upcomingGigs === null) return null;
  return { id: m.bands.id, name: oneLine(m.bands.name, 60), members, upcomingGigs, setlists };
}

async function sendBandNudges(admin: SupabaseClient, data: DispatchData) {
  const emails: unknown[] = [];
  let skipped = 0;
  for (const nudge of (Array.isArray(data?.nudges) ? data.nudges : []).slice(0, 20)) {
    const id = String(nudge?.userId ?? "");
    const bandIds = (Array.isArray(nudge?.bandIds) ? nudge.bandIds : []).map(String).filter((b) => NUDGE_UUID_RE.test(b)).slice(0, 5);
    if (!NUDGE_UUID_RE.test(id) || !bandIds.length) {
      skipped++;
      continue;
    }
    const user = await authUser(admin, id);
    const to = (user?.email ?? "").trim().toLowerCase();
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, notification_preferences, preferred_language")
      .eq("id", id)
      .maybeSingle();
    const p = profile as { full_name: string | null; notification_preferences: Record<string, unknown> | null; preferred_language: string | null } | null;
    const prefs = p?.notification_preferences;
    if (!EMAIL_RE.test(to) || emailOff(prefs) || String(prefs?.product_updates) === "false") {
      skipped++;
      continue;
    }
    const bands = (await Promise.all(bandIds.map((b) => nudgeBand(admin, id, b)))).filter((b): b is NudgeBand => !!b);
    const { data: sig } = await admin.rpc("bw_unsubscribe_sig", { p_user: id });
    if (!bands.length || typeof sig !== "string" || sig.length !== 64) {
      skipped++;
      continue;
    }
    const unsubscribeUrl = `${appUrl()}/unsubscribe.html?u=${encodeURIComponent(id)}&s=${sig}`;
    const firstName = realName([p?.full_name, metaName(user?.user_metadata)], to).split(/\s+/)[0] ?? "";
    const vars = bandNudgeVars({ lang: p?.preferred_language, firstName, bands, appUrl: appUrl(), unsubscribeUrl });
    const { subject, html } = renderBandEmail("band-nudge", { ...vars, AppURL: appUrl() }, vars.Lang);
    emails.push({ from: FROM_EMAIL, ...REPLY, to: [to], subject, html, headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` } });
  }
  if (emails.length) await resend("/emails/batch", emails);
  console.log(`Band nudge: sent ${emails.length}, skipped ${skipped}`);
  return { sent: emails.length, skipped };
}

// ── A sub without an account (298, block 8 of the 12-20 plan) ────────────────
// Server only: 292's outbox sends {outboxId} once the row is due; it is claimed
// here, then marked sent or given back for another try. The words were written by the database in the language of the
// admin who asked the sub; the request is read again here, so a change goes
// only while they are still asked and a reminder only while they are booked.
async function sendSubNotice(admin: SupabaseClient, data: { outboxId?: unknown }) {
  if (!isOutboxId(data?.outboxId)) return { sent: 0, skipped: "bad id" };
  const id = data.outboxId;
  // One sender takes the row (292): no row = sent, stopped, or not to be sent.
  const { data: rows, error } = await admin.rpc("bw_sub_email_claim", { p_id: id });
  if (error) throw new HttpError(500, "Could not read the email to send");
  const row = ((Array.isArray(rows) ? rows[0] : rows) ?? null) as SubNoticeRow | null;
  if (!row) return { sent: 0, skipped: "already sent or not found" };
  try {
    const ids = subNoticeRequestIds(row);
    const requests: Record<string, SubRequest> = {};
    if (ids.length > 0) {
      const { data: found, error: reqError } = await admin.from("deputy_requests").select("id, status, token").in("id", ids);
      if (reqError) throw new HttpError(500, "Could not read the requests");
      for (const r of (found ?? []) as (SubRequest & { id: string })[]) requests[r.id] = r;
    }
    const built = subNoticeVars(row, requests, appUrl());
    if ("skip" in built) {
      console.log(`Skipped sub_notice email: ${built.skip}`);
      await admin.rpc("bw_sub_email_release", { p_id: id });
      return { sent: 0, skipped: built.skip };
    }
    const { subject, html } = renderEmail("sub-notice", built.vars);
    // One email per outbox row, a retry included.
    const result = await resend("/emails", {
      from: FROM_EMAIL, ...REPLY,
      to: [built.to],
      subject,
      html,
      headers: subUnsubscribeHeaders(Deno.env.get("SUPABASE_URL") ?? "", row.stop_token as string),
    }, subEmailIdempotencyKey(id));
    await admin.rpc("bw_sub_email_sent", { p_id: id });
    console.log("Sub notice sent:", result.id);
    return { sent: 1, id: result.id };
  } catch (e) {
    // Not sent: the outbox tries again later.
    await admin.rpc("bw_sub_email_release", { p_id: id });
    throw e;
  }
}

interface InvitationRow {
  id: string;
  band_id: string;
  email: string;
  role: string | null;
  status: string;
  invited_by: string | null;
  expires_at: string | null;
  token: string;
  email_sent_at?: string | null;
}

/** One invite email per invitation every 10 minutes (PR-11). */
const INVITE_EMAIL_INTERVAL_MS = 10 * 60 * 1000;

async function invitationByToken(admin: SupabaseClient, token: unknown) {
  if (typeof token !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) return null;
  const { data } = await admin
    .from("band_invitations")
    .select("id, band_id, email, role, status, invited_by, expires_at, token, email_sent_at")
    .eq("token", token)
    .maybeSingle();
  return data as InvitationRow | null;
}

async function invitationOf(admin: SupabaseClient, id: string | undefined) {
  if (!id) return null;
  const { data } = await admin
    .from("band_invitations")
    .select("id, band_id, email, role, status, invited_by, expires_at, token")
    .eq("id", id)
    .maybeSingle();
  return data as InvitationRow | null;
}

/** The profile behind an address, if that person already has an account. */
async function profileByEmail(admin: SupabaseClient, email: string) {
  const { data } = await admin
    .from("profiles")
    .select("id, full_name, notification_preferences, preferred_language")
    .ilike("email", email.replace(/[\\%_]/g, (c) => `\\${c}`))
    .limit(1);
  return (data?.[0] ?? null) as
    | { id: string; full_name: string | null; notification_preferences: Record<string, unknown> | null; preferred_language?: string | null }
    | null;
}

const emailOff = (prefs: Record<string, unknown> | null | undefined) => String(prefs?.email) === "false";
const roleLabel = (role: string | null) => (role === "admin" ? "Admin" : "Musician");

async function authUser(admin: SupabaseClient, id: string | undefined) {
  if (!id) return null;
  const { data, error } = await admin.auth.admin.getUserById(id);
  return error ? null : data.user;
}

async function profileOf(admin: SupabaseClient, id: string) {
  const { data } = await admin
    .from("profiles")
    .select("full_name, notification_preferences, preferred_language")
    .eq("id", id)
    .maybeSingle();
  return data as { full_name: string | null; notification_preferences: Record<string, unknown> | null; preferred_language?: string | null } | null;
}

const metaName = (meta: Record<string, unknown> | undefined) =>
  String(meta?.full_name ?? meta?.name ?? "").trim();

/**
 * The person's real name, or "" when there is none. Sign-up stores the part of
 * the address before the @ as full_name when no name was given (002
 * handle_new_user), so a "name" equal to that is not a name.
 * Rule for every email: show the name; only without one, show the address.
 */
const realName = (candidates: (string | null | undefined)[], email: string | null | undefined): string => {
  const local = (email ?? "").split("@")[0].trim().toLowerCase();
  for (const c of candidates) {
    const n = (c ?? "").trim();
    if (n && n.toLowerCase() !== local && n.toLowerCase() !== (email ?? "").toLowerCase()) return n;
  }
  return "";
};

async function nameOf(admin: SupabaseClient, id: string, email: string | null | undefined, meta?: Record<string, unknown>) {
  const profile = await profileOf(admin, id);
  return { name: realName([profile?.full_name, metaName(meta)], email), profile };
}

async function resolveDispatch(
  admin: SupabaseClient,
  type: EmailType,
  data: DispatchData,
): Promise<EmailRequest["data"] | { skip: string }> {
  if (type === "welcome") {
    const user = await authUser(admin, data?.userId);
    if (!user?.email) return { skip: "user has no email" };
    const { name } = await nameOf(admin, user.id, user.email, user.user_metadata);
    return { to: user.email, firstName: name.split(/\s+/)[0] };
  }

  if (type === "member_joined") {
    const { bandId, recipientId, memberUserId } = data ?? {};
    if (!bandId || !recipientId || !memberUserId) return { skip: "missing ids" };
    try {
      await requireBandAdmin(admin, recipientId, bandId); // admins only
    } catch {
      return { skip: "recipient is not an admin" };
    }
    const recipient = await authUser(admin, recipientId);
    if (!recipient?.email) return { skip: "recipient has no email" };
    const recipientProfile = await profileOf(admin, recipientId);
    if (String(recipientProfile?.notification_preferences?.email) === "false") {
      return { skip: "recipient turned email off" };
    }
    const member = await authUser(admin, memberUserId);
    const { name: memberName } = await nameOf(admin, memberUserId, member?.email, member?.user_metadata);
    return { to: recipient.email, bandId, newMemberName: memberName, newMemberEmail: member?.email ?? "" };
  }

  if (type === "onboarding_reminder") {
    const inv = await invitationOf(admin, data?.invitationId);
    if (!inv) return { skip: "invitation not found" };
    if (inv.status !== "pending") return { skip: `invitation is ${inv.status}` };
    const msLeft = inv.expires_at ? new Date(inv.expires_at).getTime() - Date.now() : 0;
    if (msLeft <= 0) return { skip: "invitation expired" };
    const invitee = await profileByEmail(admin, inv.email);
    if (emailOff(invitee?.notification_preferences)) return { skip: "invitee turned email off" };
    let inviterName = "";
    if (inv.invited_by) {
      const inviter = await authUser(admin, inv.invited_by);
      inviterName = (await nameOf(admin, inv.invited_by, inviter?.email, inviter?.user_metadata)).name ||
        shownEmail(inviter?.email);
    }
    return {
      to: inv.email,
      bandId: inv.band_id,
      inviterName,
      inviterId: inv.invited_by ?? undefined,
      inviteUrl: inviteLink(appUrl(), inv.token, Deno.env.get("INVITE_PATH")),
      role: roleLabel(inv.role),
      // Round (230): right after the day-7 renewal 6.99 days are left, "in 7 days".
      daysRemaining: Math.round(msLeft / 86_400_000),
    };
  }

  if (type === "invite_expired") {
    const inv = await invitationOf(admin, data?.invitationId);
    if (!inv) return { skip: "invitation not found" };
    if (inv.status !== "pending") return { skip: `invitation is ${inv.status}` };
    if (!inv.expires_at || new Date(inv.expires_at).getTime() > Date.now()) return { skip: "not expired" };
    if (!inv.invited_by) return { skip: "no inviter" };
    try {
      await requireBandAdmin(admin, inv.invited_by, inv.band_id); // still an admin
    } catch {
      return { skip: "inviter is no longer an admin" };
    }
    const inviter = await authUser(admin, inv.invited_by);
    if (!inviter?.email) return { skip: "inviter has no email" };
    if (emailOff((await profileOf(admin, inv.invited_by))?.notification_preferences)) {
      return { skip: "inviter turned email off" };
    }
    const invitee = await profileByEmail(admin, inv.email);
    const inviteeName = realName([invitee?.full_name], inv.email) || inv.email;
    return { to: inviter.email, bandId: inv.band_id, inviteeName, role: roleLabel(inv.role) };
  }

  return { skip: "type cannot be sent by the database" };
}

// ── Client quote emails (migration 099) ────────────────────────────────────
// The app names the quote; recipient, language, link and PDF come from the
// database. Only an admin of the quote's band may send, at most once a minute
// for the same version (point 10: an edit's update after a 10 s floor).
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface QuoteLinkRow {
  id: string;
  band_id: string;
  token: string;
  lang: string;
  status: string;
  version: number;
  /** Point 10: when the version on the page was published (an edit after the last email may go sooner). */
  version_at: string | null;
  pdf_url: string | null;
  pdf_version: number | null;
  snapshot: Record<string, unknown> | null;
  revoked_at: string | null;
  last_emailed_at: string | null;
  /** Round 4 (183): who this link was published for: the email goes here. */
  recipient_email: string | null;
  recipient_name: string | null;
  quote: { quote_number: string | null; event_name: string | null } | null;
}

const QUOTE_LINK_COLUMNS =
  "id, band_id, token, lang, status, version, version_at, pdf_url, pdf_version, snapshot, revoked_at, last_emailed_at, recipient_email, recipient_name, " +
  "quote:quotes(quote_number, event_name)";

/**
 * The link and its recipient in one read (round 4): by the link the app
 * holds when it sends one (`linkId`), else the quote's link. A link replaced
 * since (the quote went to another client) is not found: nothing is sent.
 */
/** Round 5: the caller is an admin of the quote's band (before anything about its link is said). */
async function requireQuoteBandAdmin(admin: SupabaseClient, userId: string, quoteId: string) {
  const { data } = await admin.from("quotes").select("band_id").eq("id", quoteId).maybeSingle();
  const bandId = (data as { band_id?: string } | null)?.band_id;
  if (!bandId) throw new HttpError(404, "Quote not found");
  await requireBandAdmin(admin, userId, bandId);
}

async function readQuoteLink<T>(admin: SupabaseClient, quoteId: string, linkId: string | null, extra = "") {
  const q = admin.from("quote_links").select(QUOTE_LINK_COLUMNS + extra).eq("quote_id", quoteId);
  const { data } = await (linkId ? q.eq("id", linkId) : q).maybeSingle();
  return data as T | null;
}

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

/** The PDF must be this band's file in the public quotes bucket of this project. */
function quotePdfUrl(raw: string | null, bandId: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const project = new URL(Deno.env.get("SUPABASE_URL") ?? "").host;
    const prefix = `/storage/v1/object/public/quotes/quotes/${bandId}/`;
    if (url.protocol !== "https:" || url.host !== project || !url.pathname.startsWith(prefix)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/**
 * 176: Resend fetches the attachment from a URL signed for a few minutes,
 * never from the public storage URL (which stops working once 177 makes the
 * bucket private, in a later release; a signed URL works either way).
 * `failed`: there is a PDF but it could not be signed (round 2: the email
 * must not go out without it while the app is told it was sent).
 */
async function signedQuotePdf(admin: SupabaseClient, raw: string | null, bandId: string): Promise<{ url: string | null; failed: boolean }> {
  const checked = quotePdfUrl(raw, bandId);
  // Decoded first, then checked (an encoded "/" or ".." can't leave the band's folder).
  const out = await signQuotePdf(async (path) => {
    const { data, error } = await admin.storage.from("quotes").createSignedUrl(path, 600);
    return { url: data?.signedUrl ?? null, error: error?.message ?? null };
  }, checked, bandId);
  if (out.failed) console.warn("Quote PDF: could not sign the attachment URL");
  return out;
}

/** The snapshot's deposit in the client's language ("" when the quote asks none). */
function quoteDepositLabel(snap: Record<string, unknown>, lang: ReturnType<typeof pickQuoteEmailLang>): string {
  const dep = snap.deposit as { amount?: unknown } | null | undefined;
  const amount = Number(dep?.amount);
  if (!(amount > 0)) return "";
  const currency = /^[A-Z]{3}$/.test(String(snap.currency ?? "")) ? String(snap.currency) : "EUR";
  return quoteEmailMoney(amount, currency, QUOTE_EMAIL_STRINGS[lang].locale);
}

/**
 * Review 2, L-c: every failure before the email slot is taken sent nothing,
 * and says so with a code the app reads (QUOTE_EMAIL_NOT_SENT), so the send
 * it recorded first is taken back: 403 not_admin, 404 no_link, 410 link_off,
 * anything else (a 400, an unexpected error: 500) not_sent. After the slot
 * is taken, an error may have gone out: it is thrown as before (no code).
 */
async function sendQuoteClientEmail(
  admin: SupabaseClient,
  caller: Caller,
  type: "quote_link" | "quote_reply",
  data: { quoteId?: unknown; kind?: unknown; linkId?: unknown },
) {
  const progress = { claimed: false };
  try {
    return await sendQuoteClientEmailInner(admin, caller, type, data, progress);
  } catch (e) {
    if (progress.claimed) throw e;
    const status = e instanceof HttpError ? e.status : 500;
    const code = status === 403 ? "not_admin" : status === 404 ? "no_link" : status === 410 ? "link_off" : "not_sent";
    if (!(e instanceof HttpError)) console.error("Quote email, before sending:", e);
    return jsonResponse({ success: false, code, error: e instanceof HttpError ? e.message : "Could not send email" }, status);
  }
}

async function sendQuoteClientEmailInner(
  admin: SupabaseClient,
  caller: Caller,
  type: "quote_link" | "quote_reply",
  data: { quoteId?: unknown; kind?: unknown; linkId?: unknown },
  progress: { claimed: boolean },
) {
  if (caller.kind !== "user") throw new HttpError(403, "Quote emails are sent from the app");
  const quoteId = typeof data?.quoteId === "string" && UUID_RE.test(data.quoteId) ? data.quoteId : null;
  if (!quoteId) throw new HttpError(400, "Missing quote");
  const linkId = typeof data?.linkId === "string" && UUID_RE.test(data.linkId) ? data.linkId : null;
  const kind: QuoteEmailKind =
    type === "quote_reply" ? "reply" : data?.kind === "reminder" ? "reminder" : data?.kind === "updated" ? "updated" : "sent";

  // Round 5: an admin of the quote's band first, then anything about its link.
  await requireQuoteBandAdmin(admin, caller.id, quoteId);
  const link = await readQuoteLink<QuoteLinkRow>(admin, quoteId, linkId);
  if (!link && linkId) return jsonResponse({ success: false, code: "link_changed", error: "The quote went to another client" }, 410);
  if (!link) throw new HttpError(404, "This quote has no client link");
  await requireBandAdmin(admin, caller.id, link.band_id);
  if (link.revoked_at) throw new HttpError(410, "The client link is turned off");
  // 183: a link made for a new client shows nothing until their version is
  // published on it: no email with a link that opens nothing.
  if (!link.snapshot) return jsonResponse({ success: false, code: "not_published", error: "Publish the quote first" }, 409);
  // Point 10: an edit published after the last email waits the short floor, not the minute.
  const wait = quoteEmailWaitMs({ lastEmailedAt: link.last_emailed_at, versionAt: kind === "reply" ? null : link.version_at });
  if (wait > 0) return jsonResponse({ success: false, code: "too_soon", retry_after: quoteEmailRetryAfter(wait), error: "An email was just sent" }, 429);

  const quote = link.quote;
  if (!quote) throw new HttpError(404, "Quote not found");
  // Round 4: the client this link was published for, never the quote's
  // contact now (it may already be the next client's).
  const to = String(link.recipient_email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return jsonResponse({ success: false, code: "no_client_email", error: "The quote has no client email" }, 400);

  let reply = "";
  if (kind === "reply") {
    // 183: the last reply on this link: one written in the previous
    // client's conversation never goes to the current client.
    const { data: last } = await admin
      .from("quote_activity")
      .select("body")
      .eq("quote_id", quoteId)
      .eq("link_id", link.id)
      .eq("kind", "band_reply")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    reply = text(last?.body, 2000);
    if (!reply) throw new HttpError(404, "No reply to send");
  }

  if (!RESEND_API_KEY) {
    return jsonResponse({ success: false, code: "email_not_configured", error: "Email sending is not configured" }, 503);
  }

  const { data: band } = await admin.from("bands").select("name").eq("id", link.band_id).maybeSingle();
  const lang = pickQuoteEmailLang(link.lang);
  // F1: accepted, and something came in: no deposit asked again, and not the PDF drawn before it (the page has the right
  // one). While a change waits for the client, the PDF is that change's own, made knowing it.
  const { data: view } = link.status === "accepted" && kind !== "reply"
    ? await admin.rpc("bw_quote_link_view", { p_token: link.token })
    : { data: null };
  if (quoteEmailUnread(kind, link.status === "accepted", view)) {
    return jsonResponse({ success: false, code: "not_sent", error: "The client's page could not be read, so the email was not sent. Try again." }, 503);
  }
  // 352: one set of numbers: of the change they are asked about, or of what they accepted.
  const about = quoteEmailAbout(kind, link.status === "accepted", link.snapshot ?? {}, view);
  const snap = about.snapshot;
  const ref = clean(snap.ref ?? quote.quote_number, "");
  const came = about.moneyIn;
  const changing = about.kind === "change";
  const signed = kind === "reply" || link.pdf_version !== link.version || (came && !changing)
    ? { url: null, failed: false }
    : await signedQuotePdf(admin, link.pdf_url, link.band_id);
  if (signed.failed) {
    return jsonResponse({ success: false, code: "pdf_unavailable", error: "The quote PDF could not be attached. Try again." }, 503);
  }
  const pdf = signed.url;
  const vars = {
    ...quoteEmailVars({
      kind: about.kind,
      agreed: about.agreed,
      lang,
      band: clean(band?.name, "BandWith"),
      ref,
      event: clean(snap.title ?? quote.event_name, ref),
      date: quoteEmailDate(snap.date, lang),
      total: clean(snap.totalLabel, ""),
      clientName: clean(link.recipient_name, ""),
      to,
      url: `${appUrl()}/quote.html?t=${encodeURIComponent(link.token)}`,
      pdfAttached: !!pdf,
      reply,
      deposit: came ? "" : quoteDepositLabel(snap, lang),
      moneyIn: came === "unsaid" ? null : came,
      // The band's colour and logo, as on the client's page (checked again there).
      brand: snap.brand as QuoteEmailBrand | null | undefined,
    }),
    // The footer's Privacy and Terms links are absolute: relative ones break in mail clients.
    AppURL: appUrl(),
  };
  const { subject, html } = renderEmail(type === "quote_reply" ? "quote-reply" : "quote-link", vars);
  const filename = `${(ref || "quote").replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`;

  // Round 4: the slot is taken before sending, by one conditional update:
  // of two taps at the same moment only one gets the row and sends.
  const slot = await claimQuoteEmailSlot(
    admin as unknown as ClaimClient, link.id, link.last_emailed_at, QUOTE_EMAIL_INTERVAL_MS, Date.now(),
    kind === "reply" ? null : link.version_at,
  );
  // Another tap took it a moment ago: its email is going; this one may follow after the minute.
  if (!slot) return jsonResponse({ success: false, code: "too_soon", retry_after: quoteEmailRetryAfter(QUOTE_EMAIL_INTERVAL_MS), error: "An email was just sent" }, 429);
  progress.claimed = true;
  console.log(`Sending ${type} (${kind}) email`);
  try {
    const result = await resend("/emails", {
      // The client's reply reaches the admin who sent the quote.
      from: FROM_EMAIL, ...replyTo({ configured: REPLY_TO, person: caller.email }),
      to: [to],
      subject,
      html,
      ...(pdf ? { attachments: [{ path: pdf, filename }] } : {}),
    }, quoteEmailIdempotencyKey(link.id, slot.at));
    return jsonResponse({ success: true, id: result.id });
  } catch (e) {
    // Round 5: given back only when Resend refused it (nothing went out).
    // Round 6 (Claude r9): and said with a code, so the app can take back
    // a send it recorded before the email (the balance page).
    if (sentNothing(e)) {
      // Review 3, L2: the slot not given back (the database refused): the
      // answer carries no code, so the app says "could not confirm" and keeps
      // the send recorded (the stamp would read as a delivered email anyway).
      const released = await slot.release();
      console.warn("Resend refused the email:", e instanceof Error ? e.message : String(e), released ? "" : "(slot not released)");
      if (!released) return jsonResponse({ success: false, error: "The email service refused the email" }, 502);
      return jsonResponse({ success: false, code: "email_refused", error: "The email service refused the email" }, 502);
    }
    throw e;
  }
}

/**
 * 12-20 review M1 (case #167): the band emails the client its contract. A
 * link to the contract's page (/contract.html, migration 297), never an
 * attachment: the page makes the PDF, so no private PDF sits on the server.
 * From the app only, by an admin of the contract's band; the recipient is
 * the contract's client email (the app saves the address first).
 *
 * Review 2, H1: everything that limits it is decided in the database, in one
 * transaction, by bw_contract_email_begin (migration 297): admin of the
 * band, not a rider, not a signed contract, the plan's client allowance on a
 * first send, one a minute per contract, 30 a band a day and 60 a person a day. It also gives
 * the link: a new token when the address changed (the first address's link
 * stops working). A refused send gives all of it back; an accepted one marks
 * a Draft contract Sent (bw_contract_email_done), so the app only reloads.
 */
async function sendContractEmail(admin: SupabaseClient, caller: Caller, data: { contractId?: unknown; lang?: unknown }) {
  if (caller.kind !== "user") throw new HttpError(403, "Contract emails are sent from the app");
  const contractId = typeof data?.contractId === "string" && UUID_RE.test(data.contractId) ? data.contractId : null;
  if (!contractId) throw new HttpError(400, "Missing contract");
  const { data: c, error } = await admin
    .from("contracts")
    .select("id, band_id, type, title, client_name, event_name, event_date")
    .eq("id", contractId)
    .maybeSingle();
  if (error) throw error;
  // The same answer for a contract that doesn't exist as for one of another band: no oracle.
  if (!c) throw new HttpError(403, "Only band admins can do this");
  await requireBandAdmin(admin, caller.id, c.band_id);
  // Before the gate counts anything: no email service, no send.
  if (!RESEND_API_KEY) {
    return jsonResponse({ success: false, code: "email_not_configured", error: "Email sending is not configured" }, 503);
  }
  const { data: gateRaw, error: gateError } = await admin.rpc("bw_contract_email_begin", { p_contract_id: c.id, p_user_id: caller.id });
  if (gateError) {
    if ((gateError as { code?: string }).code === "42501") throw new HttpError(403, "Only band admins can do this");
    throw gateError;
  }
  const refusal = contractGateRefusal(gateRaw);
  if (refusal) {
    const { status, ...body } = refusal;
    return jsonResponse({ success: false, ...body }, status);
  }
  const gate = gateRaw as Required<Pick<ContractGate, "token" | "to" | "at">> & ContractGate;
  const give = () =>
    admin.rpc("bw_contract_email_release", {
      p_contract_id: c.id,
      p_at: gate.at,
      p_prev_at: gate.prev_emailed_at ?? null,
      p_prev_token: gate.prev_token ?? null,
      p_prev_token_email: gate.prev_token_email ?? null,
      p_token: gate.token,
      p_user_id: caller.id,
    });

  // Anything that fails before Resend is asked gives the slot back too (nothing went out).
  let subject: string;
  let html: string;
  try {
    const { data: band } = await admin.from("bands").select("name").eq("id", c.band_id).maybeSingle();
    const lang = pickContractEmailLang(data?.lang);
    const vars = {
      ...contractEmailVars({
        lang,
        band: clean(band?.name, "BandWith"),
        title: clean(c.title, ""),
        event: clean(c.event_name, ""),
        date: contractEmailDate(c.event_date, lang),
        clientName: clean(c.client_name, ""),
        to: gate.to,
        url: contractPageUrl(appUrl(), gate.token, lang),
      }),
      // The footer's Privacy and Terms links are absolute: relative ones break in mail clients.
      AppURL: appUrl(),
    };
    ({ subject, html } = renderEmail("contract-link", vars));
  } catch (e) {
    await give();
    throw e;
  }
  try {
    console.log("Sending contract email");
    const result = await resend("/emails", {
      // The client's reply (the signed copy) reaches the admin who sent it.
      from: FROM_EMAIL, ...replyTo({ configured: REPLY_TO, person: caller.email }),
      to: [gate.to],
      subject,
      html,
    }, contractEmailIdempotencyKey(c.id, gate.at));
    // Accepted: a Draft contract is Sent now. If this fails the email has gone out; the app offers "Mark as sent".
    let marked = true;
    let doneCode: string | undefined;
    try {
      const { data: doneRaw, error: doneError } = await admin.rpc("bw_contract_email_done", { p_contract_id: c.id });
      if (doneError) throw doneError;
      // Review 3, H1: the plan is checked again before the mark (parallel first sends); a refusal marks nothing.
      // Review 4, L1: its reason goes to the app (code plan_limit), which shows the plan prompt.
      const done = contractDoneResult(doneRaw);
      marked = done.marked;
      doneCode = done.code;
    } catch (e) {
      marked = false;
      console.warn("Contract email sent, not marked as sent:", e instanceof Error ? e.message : String(e));
    }
    return jsonResponse({ success: true, id: result.id, marked, ...(doneCode ? { code: doneCode } : {}) });
  } catch (e) {
    if (sentNothing(e)) {
      await give();
      console.warn("Resend refused the email:", e instanceof Error ? e.message : String(e));
      return jsonResponse({ success: false, code: "email_refused", error: "The email service refused the email" }, 502);
    }
    throw e;
  }
}

/**
 * 245 (point 8, "choice = acceptance"): the client chose an option on the
 * page and accepted it; bw_quote_link_respond dispatches this once, after its
 * commit (server only). The final quote goes to the client the link was
 * published for, in its language, with the link to the page (which keeps
 * the final version). No PDF: the multi-option PDF is not the final one.
 * Everything is read again here: the link must still be accepted, on the
 * version dispatched, with the chosen option on it. The send is keyed on the
 * link and that version, so a repeated dispatch sends nothing new.
 */
async function sendQuoteFinalEmail(admin: SupabaseClient, caller: Caller, data: { linkId?: unknown; version?: unknown }) {
  if (caller.kind !== "service") throw new HttpError(403, "The final quote is sent by the server only");
  const linkId = typeof data?.linkId === "string" && UUID_RE.test(data.linkId) ? data.linkId : null;
  const version = typeof data?.version === "number" && Number.isInteger(data.version) ? data.version : null;
  if (!linkId || version === null) throw new HttpError(400, "Missing link");
  const { data: row } = await admin
    .from("quote_links")
    .select(QUOTE_LINK_COLUMNS + ", accepted_version, accepted_snapshot")
    .eq("id", linkId)
    .maybeSingle();
  const link = row as (QuoteLinkRow & { accepted_version: number | null; accepted_snapshot: Record<string, unknown> | null }) | null;
  const skip = (why: string) => jsonResponse({ success: true, skipped: why });
  if (!link) return skip("no_link");
  if (link.revoked_at) return skip("revoked");
  const snap = link.accepted_snapshot ?? {};
  const chosen = snap.chosenOption as { label?: unknown } | null | undefined;
  if (link.status !== "accepted" || link.accepted_version !== version || !chosen) return skip("not_final");
  const to = String(link.recipient_email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return skip("no_client_email");
  if (!RESEND_API_KEY) return jsonResponse({ success: false, code: "email_not_configured", error: "Email sending is not configured" }, 503);

  const { data: band } = await admin.from("bands").select("name").eq("id", link.band_id).maybeSingle();
  const lang = pickQuoteEmailLang(link.lang);
  const ref = clean(snap.ref ?? link.quote?.quote_number, "");
  const vars = {
    ...quoteEmailVars({
      kind: "final",
      lang,
      band: clean(band?.name, "BandWith"),
      ref,
      event: clean(snap.title ?? link.quote?.event_name, ref),
      date: quoteEmailDate(snap.date, lang),
      total: clean(snap.totalLabel, ""),
      clientName: clean(link.recipient_name, ""),
      to,
      url: `${appUrl()}/quote.html?t=${encodeURIComponent(link.token)}`,
      pdfAttached: false,
      deposit: quoteDepositLabel(snap, lang),
      option: clean(chosen.label, ""),
      brand: snap.brand as QuoteEmailBrand | null | undefined,
    }),
    AppURL: appUrl(),
  };
  const { subject, html } = renderEmail("quote-link", vars);
  console.log("Sending quote_final email");
  // Not a one-email-a-minute slot: the client just acted, and the key (one
  // per final version) keeps a repeated dispatch from sending twice. After
  // it, the admin's next email waits its own minute from this one.
  const result = await resend("/emails", { from: FROM_EMAIL, ...replyTo({ configured: REPLY_TO, person: null }), to: [to], subject, html },
    quoteEmailIdempotencyKey(link.id, `final-v${version}`));
  const sentAt = new Date().toISOString();
  await admin.from("quote_links").update({ last_emailed_at: sentAt }).eq("id", link.id).eq("accepted_version", version);
  return jsonResponse({ success: true, id: result.id });
}

/**
 * The final balance of an accepted quote (168), emailed to the client in the
 * quote's language. Everything comes from the database: the recipient, the
 * link and the balance the admin published on the client's page. Same
 * one-minute limit and codes as the quote emails, plus "no_balance".
 */
async function sendQuoteBalanceEmail(
  admin: SupabaseClient,
  caller: Caller,
  data: { quoteId?: unknown; kind?: unknown; linkId?: unknown; balanceVersion?: unknown },
) {
  if (caller.kind !== "user") throw new HttpError(403, "Quote emails are sent from the app");
  const quoteId = typeof data?.quoteId === "string" && UUID_RE.test(data.quoteId) ? data.quoteId : null;
  if (!quoteId) throw new HttpError(400, "Missing quote");
  const linkId = typeof data?.linkId === "string" && UUID_RE.test(data.linkId) ? data.linkId : null;
  const kind: QuoteBalanceKind = data?.kind === "reminder" ? "reminder" : data?.kind === "updated" ? "updated" : "sent";

  // Round 5: an admin of the quote's band first, then anything about its link.
  await requireQuoteBandAdmin(admin, caller.id, quoteId);
  const link = await readQuoteLink<
    QuoteLinkRow & {
      status: string; accepted_snapshot: Record<string, unknown> | null; balance: Record<string, unknown> | null;
      balance_paid_at: string | null; balance_version: number | null;
    }
  >(admin, quoteId, linkId, ", status, accepted_snapshot, balance, balance_paid_at, balance_version");
  if (!link && linkId) return jsonResponse({ success: false, code: "link_changed", error: "The quote went to another client" }, 410);
  if (!link) throw new HttpError(404, "This quote has no client link");
  await requireBandAdmin(admin, caller.id, link.band_id);
  if (link.revoked_at) throw new HttpError(410, "The client link is turned off");
  if (link.status !== "accepted" || !link.balance || link.balance_paid_at || !(Number(link.balance.amount) > 0)) {
    return jsonResponse({ success: false, code: "no_balance", error: "There is no open balance to send" }, 409);
  }
  // Round 4: the balance the admin's screen showed, not another admin's newer one.
  if (staleBalanceVersion(data?.balanceVersion, link.balance_version)) {
    return jsonResponse({ success: false, code: "balance_changed", error: "The balance was updated meanwhile" }, 409);
  }
  const wait = quoteEmailWaitMs({ lastEmailedAt: link.last_emailed_at, versionAt: null });
  if (wait > 0) return jsonResponse({ success: false, code: "too_soon", retry_after: quoteEmailRetryAfter(wait), error: "An email was just sent" }, 429);

  const quote = link.quote;
  if (!quote) throw new HttpError(404, "Quote not found");
  // Round 4: the client the link was published for (an accepted quote keeps
  // its client: 183 refuses a new one, and a correction of the same client's
  // contact is copied onto the link).
  const to = String(link.recipient_email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(to)) return jsonResponse({ success: false, code: "no_client_email", error: "The quote has no client email" }, 400);

  if (!RESEND_API_KEY) {
    return jsonResponse({ success: false, code: "email_not_configured", error: "Email sending is not configured" }, 503);
  }

  const { data: band } = await admin.from("bands").select("name").eq("id", link.band_id).maybeSingle();
  const lang = pickQuoteEmailLang(link.lang);
  const snap = link.accepted_snapshot ?? link.snapshot ?? {};
  const ref = clean(snap.ref ?? quote.quote_number, "");
  const vars = {
    ...quoteBalanceEmailVars({
      kind,
      lang,
      band: clean(band?.name, "BandWith"),
      ref,
      event: clean(snap.title ?? quote.event_name, ref),
      date: quoteEmailDate(snap.date, lang),
      clientName: clean(link.recipient_name, ""),
      to,
      url: `${appUrl()}/quote.html?t=${encodeURIComponent(link.token)}`,
      balance: link.balance,
      brand: snap.brand as QuoteEmailBrand | null | undefined,
    }),
    AppURL: appUrl(),
  };
  const { subject, html } = renderEmail("quote-balance", vars);

  const slot = await claimQuoteEmailSlot(admin as unknown as ClaimClient, link.id, link.last_emailed_at, QUOTE_EMAIL_INTERVAL_MS);
  if (!slot) return jsonResponse({ success: false, code: "too_soon", retry_after: quoteEmailRetryAfter(QUOTE_EMAIL_INTERVAL_MS), error: "An email was just sent" }, 429);
  console.log(`Sending quote_balance (${kind}) email`);
  try {
    const result = await resend("/emails", {
      from: FROM_EMAIL, ...replyTo({ configured: REPLY_TO, person: caller.email }),
      to: [to],
      subject,
      html,
    }, quoteEmailIdempotencyKey(link.id, slot.at));
    return jsonResponse({ success: true, id: result.id });
  } catch (e) {
    // Round 5: given back only when Resend refused it (nothing went out).
    // Round 6 (Claude r9): and said with a code, so the app can take back
    // a send it recorded before the email (the balance page).
    if (sentNothing(e)) {
      // Review 3, L2: the slot not given back (the database refused): the
      // answer carries no code, so the app says "could not confirm" and keeps
      // the send recorded (the stamp would read as a delivered email anyway).
      const released = await slot.release();
      console.warn("Resend refused the email:", e instanceof Error ? e.message : String(e), released ? "" : "(slot not released)");
      if (!released) return jsonResponse({ success: false, error: "The email service refused the email" }, 502);
      return jsonResponse({ success: false, code: "email_refused", error: "The email service refused the email" }, 502);
    }
    throw e;
  }
}

/**
 * 292 (cases 282, 193): a sub with no account, told by email that a request
 * of theirs was withdrawn. The database queued the row (sub_email_outbox);
 * it is claimed here (one claimer), marked sent once Resend accepts it and
 * released when it fails, so the flush tries again. The idempotency key is the
 * row's: a retry never makes two emails.
 */
async function sendSubWithdrawn(admin: SupabaseClient, data: { outboxId?: string } | null): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const id = typeof data?.outboxId === "string" ? data.outboxId : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Missing outboxId");
  if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
  const { data: rows, error } = await admin.rpc("bw_sub_email_claim", { p_id: id });
  if (error) throw new HttpError(500, "Could not read the email to send");
  const row = (Array.isArray(rows) ? rows[0] : rows) as SubWithdrawnRow | null;
  if (!row?.id) return json({ success: true, skipped: "not to be sent" });
  try {
    const email = subWithdrawnEmail(row, appUrl());
    if (!email) throw new HttpError(422, "The queued email can't be written");
    const { subject, html } = renderBandEmail("sub-withdrawn", email.vars, email.lang);
    const result = await resend("/emails", {
      from: FROM_EMAIL, ...REPLY,
      to: [email.to],
      subject,
      html,
      headers: subUnsubscribeHeaders(Deno.env.get("SUPABASE_URL") ?? "", row.stop_token as string),
    }, subEmailIdempotencyKey(id));
    await admin.rpc("bw_sub_email_sent", { p_id: id });
    console.log("Sub withdrawn email sent:", result.id);
    return json({ success: true, id: result.id });
  } catch (e) {
    await admin.rpc("bw_sub_email_release", { p_id: id });
    throw e;
  }
}

// A sub with no BandWith account, asked to a rehearsal (migration 291 reserves
// it in 292's outbox): as sub_withdrawn, claim, send, then sent or released.
// The reply link is the rehearsal request's, read now.
async function sendSubRehearsal(admin: SupabaseClient, data: { outboxId?: string } | null): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  const id = typeof data?.outboxId === "string" ? data.outboxId : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, "Missing outboxId");
  if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
  const { data: rows, error } = await admin.rpc("bw_sub_email_claim", { p_id: id });
  if (error) throw new HttpError(500, "Could not read the email to send");
  const row = (Array.isArray(rows) ? rows[0] : rows) as RehearsalEmailRow | null;
  if (!row?.id) return json({ success: true, skipped: "not to be sent" });
  try {
    const requestId = String(row.payload?.rehearsal_request_id ?? "");
    const { data: req, error: reqError } = await admin.from("deputy_requests").select("token, status, event_id").eq("id", requestId).maybeSingle();
    if (reqError) throw new HttpError(500, "Could not read the rehearsal");
    // The rehearsal was removed meanwhile: nothing to ask; settle the row.
    if (!req || req.status === "cancelled") {
      await admin.rpc("bw_sub_email_sent", { p_id: id });
      return json({ success: true, skipped: "rehearsal gone" });
    }
    // Cancelled or past while it waited for a retry.
    const { data: ev, error: evError } = await admin.from("events")
      .select("status, event_date, date, is_recurring, recurrence_rule").eq("id", req.event_id).maybeSingle();
    if (evError) throw new HttpError(500, "Could not read the rehearsal");
    if (rehearsalOff(ev)) {
      await admin.rpc("bw_sub_email_sent", { p_id: id });
      return json({ success: true, skipped: "rehearsal off" });
    }
    // The poll closed in the two minutes it waited: nothing to say.
    let pollDates: string[] = [];
    let undone = false;
    if (row.payload?.what === "poll") {
      const { data: poll, error: pollError } = await admin.from("rehearsal_polls").select("status, rehearsal_poll_options(proposed_date)")
        .eq("id", String(row.payload.poll_id ?? "")).maybeSingle();
      if (pollError) throw new HttpError(500, "Could not read the poll");
      pollDates = ((poll?.rehearsal_poll_options ?? []) as { proposed_date: string }[]).map((o) => o.proposed_date).sort();
      undone = poll?.status !== "polling" || pollDates.length === 0;
    }
    if (undone) {
      await admin.rpc("bw_sub_email_sent", { p_id: id });
      return json({ success: true, skipped: "undone meanwhile" });
    }
    const email = subRehearsalEmail(row, appUrl(), req.token, pollDates);
    if (!email) throw new HttpError(422, "The queued email can't be written");
    const { subject, html } = renderBandEmail("sub-rehearsal", email.vars, email.lang);
    const result = await resend("/emails", {
      from: FROM_EMAIL, ...REPLY,
      to: [email.to],
      subject,
      html,
      headers: subUnsubscribeHeaders(Deno.env.get("SUPABASE_URL") ?? "", row.stop_token as string),
    }, subEmailIdempotencyKey(id));
    await admin.rpc("bw_sub_email_sent", { p_id: id });
    console.log("Sub rehearsal email sent:", result.id);
    return json({ success: true, id: result.id });
  } catch (e) {
    await admin.rpc("bw_sub_email_release", { p_id: id });
    throw e;
  }
}

/**
 * A report to look at (314's bw_report_dispatch, again until emailed_at is
 * set): to our support inbox, without who reported it.
 */
async function sendContentReport(admin: ReturnType<typeof adminClient>, data: { reportId?: unknown }): Promise<Response> {
  const id = data?.reportId;
  if (!isOutboxId(id)) throw new HttpError(400, "Missing report");
  if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
  const { data: row, error } = await admin.from("content_reports").select(CONTENT_REPORT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) throw new HttpError(404, "Report not found");
  const report = row as unknown as ContentReportRow;
  if (report.emailed_at) {
    return new Response(JSON.stringify({ success: true, skipped: "already sent" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const { subject, text } = contentReportEmail(report);
  const result = await resend("/emails", { from: FROM_EMAIL, to: [reportInbox(REPLY_TO)], ...REPLY, subject, text }, `content-report-${id}-${report.revision}`);
  // Changed meanwhile: that one goes too.
  const { error: stampError } = await admin.from("content_reports").update({ emailed_at: new Date().toISOString() }).eq("id", id).eq("revision", report.revision);
  // Sent: the next try meets the same key and stamps it.
  if (stampError) console.error("content_reports.emailed_at not saved:", stampError.message);
  console.log("Content report email sent:", result.id);
  return new Response(JSON.stringify({ success: true, id: result.id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

/** 347: a payment that went wrong, to the owner: the address is the secret OWNER_ALERT_EMAIL, else the reply inbox. One email per alert. */
async function sendBillingAlert(admin: ReturnType<typeof adminClient>, data: { alertId?: unknown }): Promise<Response> {
  const id = data?.alertId;
  if (!isOutboxId(id)) throw new HttpError(400, "Missing alert");
  if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
  const { data: row, error } = await admin.from("billing_alerts").select(BILLING_ALERT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  if (!row) throw new HttpError(404, "Alert not found");
  const alert = row as unknown as BillingAlertRow;
  if (alert.emailed_at) {
    return new Response(JSON.stringify({ success: true, skipped: "already sent" }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  const { subject, text } = billingAlertEmail(alert);
  const to = reportInbox(Deno.env.get("OWNER_ALERT_EMAIL") || REPLY_TO);
  const result = await resend("/emails", { from: FROM_EMAIL, to: [to], ...REPLY, subject, text }, `billing-alert-${id}`);
  const { error: stampError } = await admin.from("billing_alerts").update({ emailed_at: new Date().toISOString() }).eq("id", id);
  // Sent: the next try meets the same key and stamps it.
  if (stampError) console.error("billing_alerts.emailed_at not saved:", stampError.message);
  return new Response(JSON.stringify({ success: true, id: result.id }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const admin = adminClient();

    // A sub's one-click unsubscribe (List-Unsubscribe): no sign-in, no body.
    const unsubscribed = await answerSubStop(req, appUrl(), (token) => admin.rpc("bw_sub_email_stop", { p_token: token, p_stop: true }));
    if (unsubscribed) return unsubscribed;

    // Database triggers (migration 063) call with a DB-generated secret instead
    // of a user token; the function asks the database whether it matches.
    const dispatchSecret = req.headers.get("x-bw-dispatch-secret");
    let caller: Caller;
    if (dispatchSecret) {
      const { data: ok, error } = await admin.rpc("bw_verify_email_dispatch_secret", { p_secret: dispatchSecret });
      if (error || ok !== true) throw new HttpError(401, "Invalid dispatch secret");
      caller = { kind: "service" };
    } else {
      caller = await requireCaller(req, admin);
      // 180 round 8: no email in the name of an account being deleted.
      const deleting = await callerDeletionRefusal(admin, caller);
      if (deleting) {
        return new Response(JSON.stringify(deleting.body), {
          status: deleting.status,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const { type, data: requestData } = (await req.json()) as EmailRequest;
    if ((type as string) === "quote_link" || (type as string) === "quote_reply") {
      return await sendQuoteClientEmail(admin, caller, type as unknown as "quote_link" | "quote_reply", requestData as never);
    }
    if ((type as string) === "quote_balance") {
      return await sendQuoteBalanceEmail(admin, caller, requestData as never);
    }
    if ((type as string) === "quote_final") {
      return await sendQuoteFinalEmail(admin, caller, requestData as never);
    }
    if ((type as string) === "contract") {
      return await sendContractEmail(admin, caller, requestData as never);
    }
    if ((type as string) === "sub_withdrawn") {
      if (!dispatchSecret) throw new HttpError(403, "Sub emails are sent by the server only");
      return await sendSubWithdrawn(admin, requestData as never);
    }
    if ((type as string) === "sub_rehearsal") {
      if (!dispatchSecret) throw new HttpError(403, "Sub emails are sent by the server only");
      return await sendSubRehearsal(admin, requestData as never);
    }
    if ((type as string) === "content_report") {
      if (!dispatchSecret) throw new HttpError(403, "Reports are sent by the server only");
      return await sendContentReport(admin, requestData as never);
    }
    if ((type as string) === "billing_alert") {
      if (!dispatchSecret) throw new HttpError(403, "Payment alerts are sent by the server only");
      return await sendBillingAlert(admin, requestData as never);
    }
    const template = TEMPLATE_FOR[type];
    if (!template) throw new HttpError(400, "Unsupported email type");

    if (type === "product_update") {
      if (!dispatchSecret) throw new HttpError(403, "Product updates are sent by the server only");
      if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
      const result = await sendProductUpdate(admin, requestData as unknown as DispatchData);
      return new Response(
        JSON.stringify({ success: true, ...result }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (type === "band_nudge") {
      if (!dispatchSecret) throw new HttpError(403, "Band reminders are sent by the server only");
      if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
      const result = await sendBandNudges(admin, requestData as unknown as DispatchData);
      return new Response(
        JSON.stringify({ success: true, ...result }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (type === "sub_notice") {
      if (!dispatchSecret) throw new HttpError(403, "Sub emails are sent by the server only");
      if (!RESEND_API_KEY) throw new HttpError(503, "Email sending is not configured");
      const result = await sendSubNotice(admin, requestData as unknown as { outboxId?: unknown });
      return new Response(
        JSON.stringify({ success: true, ...result }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let rawData = requestData;
    if (dispatchSecret) {
      const resolved = await resolveDispatch(admin, type, requestData as unknown as DispatchData);
      if ("skip" in resolved) {
        console.log(`Skipped ${type} email: ${resolved.skip}`);
        return new Response(
          JSON.stringify({ success: true, skipped: resolved.skip }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      rawData = resolved;
    }

    // From the app, only the invite email for a pending invitation the caller
    // may send: recipient, band, role and link all come from that row.
    let invitation: InvitationRow | null = null;
    if (caller.kind === "user") {
      if (type !== "onboarding_invite") throw new HttpError(403, "This email is sent by the server only");
      invitation = await invitationByToken(admin, rawData?.token);
      if (!invitation || invitation.status !== "pending") throw new HttpError(404, "Invitation not found");
      if (invitation.expires_at && new Date(invitation.expires_at).getTime() < Date.now()) {
        throw new HttpError(410, "Invitation expired");
      }
      if (invitation.email_sent_at && Date.now() - new Date(invitation.email_sent_at).getTime() < INVITE_EMAIL_INTERVAL_MS) {
        throw new HttpError(429, "The invite email was just sent");
      }
      rawData = {
        ...rawData,
        to: invitation.email,
        bandId: invitation.band_id,
        role: roleLabel(invitation.role),
        inviteUrl: inviteLink(appUrl(), invitation.token, Deno.env.get("INVITE_PATH")),
      };
    }

    const to = typeof rawData?.to === "string" ? rawData.to.trim().toLowerCase() : "";
    if (!EMAIL_RE.test(to)) throw new HttpError(400, "Missing or invalid recipient email");

    const vars: Record<string, string> = { To: to, AppURL: appUrl() };
    // In the reader's language (walk I6). Somebody invited without an account
    // reads the inviter's.
    const invite = type === "onboarding_invite" || type === "onboarding_reminder";
    const inviterId = invite ? invitation?.invited_by ?? rawData?.inviterId ?? (caller.kind === "user" ? caller.id : undefined) : undefined;
    const readerProfile = await profileByEmail(admin, to);
    const lang = readerLang(
      readerProfile?.preferred_language,
      inviterId && !readerProfile?.preferred_language ? (await profileOf(admin, inviterId))?.preferred_language : undefined,
    );
    const words = BAND_EMAIL_VALUES[lang];

    if (type === "welcome") {
      // Only to yourself (or from the server).
      if (caller.kind === "user" && (caller.email ?? "").toLowerCase() !== to) {
        throw new HttpError(403, "Welcome emails can only be sent to your own address");
      }
      // Name first; without one, the address.
      const firstName = clean(realName([rawData?.firstName], to)) || to;
      vars.NameSuffix = `, ${firstName}`;
    } else {
      // Every band email: authorise against the band and use its real name.
      const bandId = rawData?.bandId;
      if (!bandId) throw new HttpError(400, "Missing bandId");
      if (caller.kind === "user") {
        if (type === "member_joined") {
          const bands = await activeBandIds(admin, caller.id);
          if (!bands.includes(bandId)) throw new HttpError(403, "Not a member of this band");
        } else {
          await requireBandAdmin(admin, caller.id, bandId);
        }
      }
      const { data: band } = await admin.from("bands").select("name").eq("id", bandId).maybeSingle();
      if (!band) throw new HttpError(404, "Band not found");
      vars.BandName = clean(band.name, words.yourBand);
      vars.Role = roleInLang(clean(rawData.role, "Musician"), lang);

      if (type === "onboarding_invite" || type === "onboarding_reminder") {
        // A signed-in admin is the inviter: read their name here rather than
        // trusting the app, with the same name-or-address rule.
        let inviter = clean(rawData.inviterName);
        if (caller.kind === "user") {
          const me = await authUser(admin, caller.id);
          inviter = clean((await nameOf(admin, caller.id, me?.email, me?.user_metadata)).name) || clean(shownEmail(me?.email));
        }
        vars.InviterName = inviter || words.bandmate;
        vars.InviteURL = safeLink(rawData.inviteUrl);
      }
      if (type === "onboarding_reminder") {
        const days = Math.max(0, Math.min(30, Math.floor(Number(rawData.daysRemaining) || 0)));
        const when = days <= 0 ? words.today : days === 1 ? words.tomorrow : words.inDays(days);
        vars.ExpiresIn = when;
        vars.ExpiresInLabel = capitalise(when);
      }
      if (type === "member_joined") {
        // Name first; without one, the address. The big headline can't fit an
        // address, so there it falls back to "A new member".
        const name = clean(realName([rawData.newMemberName], rawData.newMemberEmail));
        const email = clean(shownEmail(rawData.newMemberEmail));
        vars.NewMemberName = name || email || words.newMember;
        vars.HeroName = name || words.newMember;
      }
      if (type === "invite_expired") {
        // Name first; without one, the address (resolveDispatch already did this).
        vars.InviteeName = clean(rawData.inviteeName, words.invitee);
      }
    }

    if (!RESEND_API_KEY) {
      console.error("RESEND_API_KEY not configured");
      // Say so: the app then tells the admin to share the link instead.
      return new Response(
        JSON.stringify({ success: false, code: "email_not_configured", error: "Email sending is not configured" }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { subject, html } = renderBandEmail(template, vars, lang);

    console.log(`Sending ${type} email`);

    const result = await resend("/emails", { from: FROM_EMAIL, ...REPLY, to: [to], subject, html });
    console.log("Email sent:", result.id);
    if (invitation) {
      await admin.from("band_invitations").update({ email_sent_at: new Date().toISOString() }).eq("id", invitation.id);
    }

    return new Response(
      JSON.stringify({ success: true, id: result.id }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Error:", error);
    const status = error instanceof HttpError ? error.status : 500;
    return new Response(
      JSON.stringify({ success: false, error: error instanceof HttpError ? error.message : "Could not send email" }),
      { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
