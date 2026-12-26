// The owner's home-screen counter: new sign-ups and bands, active bands,
// beta seats and waitlist, Live this week, and the plan limits (Resend
// emails of the billing month, Supabase egress as monthly active users).
//
// GET /functions/v1/owner-stats
//   x-owner-token: <OWNER_STATS_TOKEN>   (or Authorization: Bearer <token>)
// → JSON of aggregate counts only (no names, emails or ids), cached 60 s.
// Also the totals since the start, the active users, who comes back and the
// app's crash reports of the last 24 h (counts, screen and version only).
// Since 12-08: people by phone app (exact with 228's app_presence), bands
// with 2+ people, founding bands, client events of the month, gig pages and
// their views, plans and MRR, paying vs free people, every band's size.
// A missing or wrong token, or no secret set, gets 404 and reads nothing.
//
// Read-only: selects with the secret key, two read-only RPCs
// (bw_capacity_status, the site's public seat counter; bw_owner_client_events,
// 228) and Resend's list of
// sent emails (its monthly quota header when it sends one). Needs 228 for the
// app opens and the client counts (missing until applied: named in errors).
// The rules (New York days, who is a test, limit levels, the Resend month,
// the token) live in _shared/owner-stats.ts, tested by the app's
// suite (src/lib/__tests__/ownerStats.test.ts).
//
// Secrets: OWNER_STATS_TOKEN (set by the owner, ≥ 32 characters);
// OWNER_STATS_PARTNER_TOKEN (optional, the partner's own token, same rule);
// RESEND_API_KEY (already set for send-email) or OWNER_STATS_RESEND_KEY (a
// full-access key, if the sending key cannot list emails).
// Deploy with --no-verify-jwt (the token is the key). Widgets: scripts/owner-widget/.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  countResendEmails,
  nyDay,
  nyMidnight,
  nyWeekStart,
  ownerStatsHandler,
  shiftDay,
  type OwnerStatsInput,
} from "../_shared/owner-stats.ts";
import { nightIn } from "../_shared/next-night.ts";

/**
 * The secret-key client, made as the shared auth helpers make it. Not
 * imported from them: their users ship with the 175 release step
 * (docs/release-checklist.md), and this function needs none of their rules.
 */
function adminClient() {
  let key = "";
  try {
    const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    if (typeof keys?.default === "string") key = keys.default;
  } catch { /* the CLI's local stack: a single key */ }
  key ||= Deno.env.get("SUPABASE_SECRET_KEY") ?? "";
  if (!key) throw new Error("Server is missing its secret key");
  return createClient(Deno.env.get("SUPABASE_URL")!, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

type Admin = ReturnType<typeof adminClient>;
type Rows<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

const PAGE = 1000;
const MAX_PAGES = 50;

/** Every row of a query, a page at a time (PostgREST answers 1000 at most). */
async function all<T>(query: (from: number, to: number) => Rows<T>): Promise<T[]> {
  const out: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data, error } = await query(page * PAGE, page * PAGE + PAGE - 1);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

async function listAccounts(admin: Admin): Promise<OwnerStatsInput["accounts"]> {
  const out: OwnerStatsInput["accounts"] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PAGE });
    if (error) throw error;
    const users = data?.users ?? [];
    for (const u of users) {
      out.push({
        id: u.id,
        email: u.email ?? null,
        created_at: u.created_at,
        email_confirmed_at: u.email_confirmed_at ?? null,
        last_sign_in_at: u.last_sign_in_at ?? null,
        is_anonymous: (u as { is_anonymous?: boolean }).is_anonymous ?? false,
        signup_platform: typeof u.user_metadata?.signup_platform === "string" ? u.user_metadata.signup_platform : null,
      });
    }
    if (users.length < PAGE) break;
  }
  return out;
}

/**
 * Emails Resend sent in the last 24 h and in the billing month (Pro: 50,000
 * a month, _shared RESEND_PLAN). The month is Resend's x-resend-monthly-quota
 * header when it sends one, else the list read back to the 27th (20 pages at
 * most); the rules are in countResendEmails. Null when the key cannot list.
 */
async function resendEmails(now: Date) {
  const key = Deno.env.get("OWNER_STATS_RESEND_KEY") || Deno.env.get("RESEND_API_KEY");
  if (!key) return null;
  return countResendEmails({
    now,
    fetchPage: async (after) => {
      const res = await fetch(`https://api.resend.com/emails?limit=100${after ? `&after=${encodeURIComponent(after)}` : ""}`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) {
        await res.body?.cancel();
        return null;
      }
      const body = (await res.json()) as { data?: { id: string; created_at: string }[]; has_more?: boolean };
      return { rows: body.data ?? [], hasMore: body.has_more === true, monthlyQuota: res.headers.get("x-resend-monthly-quota") };
    },
  });
}

async function load(now: Date): Promise<OwnerStatsInput> {
  const admin = adminClient();
  const errors: string[] = [];
  const today = nyDay(now);
  const weekStart = nyWeekStart(today);
  const since30 = nyMidnight(shiftDay(today, -29)).toISOString();

  /** One source; a failure is named in the answer and counts as empty. */
  const read = async <T>(name: string, fallback: T, get: () => Promise<T>): Promise<T> => {
    try {
      return await get();
    } catch (e) {
      console.error(`owner-stats: ${name} failed`, (e as { message?: string })?.message ?? e);
      if (!errors.includes(name)) errors.push(name);
      return fallback;
    }
  };

  const [accounts, bands, memberships, exempt] = await Promise.all([
    read("accounts", [], () => listAccounts(admin)),
    read("bands", [], async () => {
      const bandsRead = (real: boolean) => all<OwnerStatsInput["bands"][number]>((f, t) => {
        const q = admin.from("bands").select("id,name,created_at,created_by");
        return (real ? q.is("personal_owner", null) : q).range(f, t);
      });
      // 325: a person's own songs live on a bands row too; it is not a band.
      try {
        return await bandsRead(true);
      } catch (e) {
        if ((e as { code?: string })?.code !== "42703") throw e; // the column isn't there before 325
        return await bandsRead(false);
      }
    }),
    read("members", [], () => all<OwnerStatsInput["memberships"][number]>((f, t) => admin.from("band_members").select("band_id,user_id,joined_at").range(f, t))),
    read("exempt", [], () => all<{ user_id: string }>((f, t) => admin.from("beta_capacity_exempt").select("user_id").range(f, t))),
  ]);

  const activity: OwnerStatsInput["activity"] = [];
  const devices: OwnerStatsInput["devices"] = [];
  await Promise.all([
    // Events created or edited (gigs, rehearsals, personal gigs have no band).
    read("events", null, async () => {
      const made = await all<{ band_id: string | null; created_by: string | null; created_at: string }>((f, t) =>
        admin.from("events").select("band_id,created_by,created_at").gte("created_at", since30).range(f, t));
      for (const e of made) activity.push({ band_id: e.band_id, user_id: e.created_by, at: e.created_at });
      const edited = await all<{ band_id: string | null; updated_at: string }>((f, t) =>
        admin.from("events").select("band_id,updated_at").gte("updated_at", since30).range(f, t));
      for (const e of edited) activity.push({ band_id: e.band_id, at: e.updated_at });
      return null;
    }),
    // Chat messages: the band of the chat (an event chat: the event's band).
    read("chat", null, async () => {
      const msgs = await all<{ chat_id: string; sender_id: string | null; created_at: string }>((f, t) =>
        admin.from("messages").select("chat_id,sender_id,created_at").gte("created_at", since30).range(f, t));
      if (msgs.length === 0) return null;
      const chats = await all<{ id: string; band_id: string | null; event_id: string | null }>((f, t) =>
        admin.from("chats").select("id,band_id,event_id").range(f, t));
      const eventIds = [...new Set(chats.filter((c) => !c.band_id && c.event_id).map((c) => c.event_id as string))];
      const eventBand = new Map<string, string | null>();
      for (let i = 0; i < eventIds.length; i += 100) {
        const { data, error } = await admin.from("events").select("id,band_id").in("id", eventIds.slice(i, i + 100));
        if (error) throw error;
        for (const e of data ?? []) eventBand.set(e.id, e.band_id);
      }
      const chatBand = new Map(chats.map((c) => [c.id, c.band_id ?? (c.event_id ? eventBand.get(c.event_id) ?? null : null)]));
      for (const m of msgs) activity.push({ band_id: chatBand.get(m.chat_id) ?? null, user_id: m.sender_id, at: m.created_at });
      return null;
    }),
    // Setlist edits.
    read("setlists", null, async () => {
      const rows = await all<{ band_id: string; updated_at: string }>((f, t) =>
        admin.from("setlists").select("band_id,updated_at").gte("updated_at", since30).range(f, t));
      for (const s of rows) activity.push({ band_id: s.band_id, at: s.updated_at });
      return null;
    }),
    // The app registering its push token (each launch): people only. Every
    // token is a platform hint; the last 30 days' are activity too.
    read("devices", null, async () => {
      const rows = await all<{ user_id: string; platform: string | null; updated_at: string }>((f, t) =>
        admin.from("push_tokens").select("user_id,platform,updated_at").range(f, t));
      const from = Date.parse(since30);
      for (const p of rows) {
        if (Date.parse(p.updated_at) >= from) activity.push({ user_id: p.user_id, at: p.updated_at });
        devices.push(p);
      }
      return null;
    }),
  ]);

  const [rehearsalSessions, weekGigs] = await Promise.all([
    read("live", [], () => all<{ band_id: string; started_at: string; started_by: string | null }>((f, t) =>
      admin.from("rehearsal_sessions").select("band_id,started_at,started_by").gte("started_at", since30).range(f, t))),
    read("gigs", [], () => all<OwnerStatsInput["weekGigs"][number]>((f, t) =>
      admin.from("events").select("id,band_id,event_date,event_type,status,is_recurring,recurrence_rule")
        .or(nightIn(weekStart, today)).not("band_id", "is", null).range(f, t))),
  ]);
  for (const r of rehearsalSessions) activity.push({ band_id: r.band_id, user_id: r.started_by, at: r.started_at });

  // The last 7 days' sign-ups (a few): their bands' events and their language.
  const since7 = nyMidnight(shiftDay(today, -6)).getTime();
  const newIds = accounts.filter((a) => Date.parse(a.created_at) >= since7).map((a) => a.id);
  const newIdSet = new Set(newIds);
  const newBandIds = [...new Set(memberships.filter((m) => newIdSet.has(m.user_id)).map((m) => m.band_id))];
  const chunks = <T>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 100) }, (_, i) => xs.slice(i * 100, i * 100 + 100));
  const [bandEvents, languages, invites] = await Promise.all([
    read("activation", [] as OwnerStatsInput["bandEvents"], async () => {
      const out: OwnerStatsInput["bandEvents"] = [];
      for (const ids of chunks(newBandIds)) {
        out.push(...await all<{ band_id: string; created_at: string }>((f, t) =>
          admin.from("events").select("band_id,created_at").in("band_id", ids).order("created_at").range(f, t)));
      }
      return out;
    }),
    read("profiles", [] as OwnerStatsInput["languages"], async () => {
      const out: OwnerStatsInput["languages"] = [];
      for (const ids of chunks(newIds)) {
        const { data, error } = await admin.from("profiles").select("id,preferred_language").in("id", ids);
        if (error) throw error;
        out.push(...(data ?? []));
      }
      return out;
    }),
    read("invites", [] as OwnerStatsInput["invites"], () => all<OwnerStatsInput["invites"][number]>((f, t) =>
      admin.from("band_invitations").select("band_id,email,expires_at").eq("status", "pending").range(f, t))),
  ]);

  const gigIds = weekGigs.map((g) => g.id);
  const since48h = new Date(now.getTime() - 2 * 86_400_000).toISOString();
  const [clientErrors, livePackEventIds, capacity, waitlist, emails] = await Promise.all([
    // Crash reports (174): when, where and on what. Never the message or the stack.
    read("app_errors", [] as OwnerStatsInput["clientErrors"], () => all<OwnerStatsInput["clientErrors"][number]>((f, t) =>
      admin.from("client_errors").select("created_at,platform,app_version,route").gte("created_at", since48h).order("id").range(f, t))),
    read("packs", [] as string[], async () => {
      const ids = new Set<string>();
      for (let i = 0; i < gigIds.length; i += 100) {
        const { data, error } = await admin.from("live_pack_status").select("event_id").in("event_id", gigIds.slice(i, i + 100));
        if (error) throw error;
        for (const p of data ?? []) ids.add(p.event_id);
      }
      return [...ids];
    }),
    read("beta", null, async () => {
      const { data, error } = await admin.rpc("bw_capacity_status");
      if (error) throw error;
      const c = (data ?? {}) as { cap?: number | null; taken?: number | null; state?: string | null };
      return { cap: c.cap ?? null, taken: c.taken ?? null, state: c.state ?? null };
    }),
    read("waitlist", null, async () => {
      const { count, error } = await admin.from("beta_waitlist").select("id", { count: "exact", head: true }).is("invited_at", null);
      if (error) throw error;
      return count ?? 0;
    }),
    read("resend", null, async () => {
      const n = await resendEmails(now);
      if (n === null) throw new Error("Resend list unavailable");
      return n;
    }),
  ]);

  // Added 12-08: platforms, founding, clients, gig pages, plans.
  const since24h = new Date(now.getTime() - 86_400_000).toISOString();
  const [presence, eventBandIds, founders, clientEvents, freeClientEventsLimit, publicGigs, gigHits, bandPlans, billing] = await Promise.all([
    // Which app each person opens (228): no activity, only the platform and version.
    read("presence", [] as OwnerStatsInput["presence"], () => all<OwnerStatsInput["presence"][number]>((f, t) =>
      admin.from("app_presence").select("user_id,platform,app_version,last_seen_at").range(f, t))),
    read("event_bands", [] as string[], async () => {
      const rows = await all<{ band_id: string }>((f, t) =>
        admin.from("events").select("band_id").not("band_id", "is", null).order("id").range(f, t));
      return [...new Set(rows.map((r) => r.band_id))];
    }),
    read("founders", [] as OwnerStatsInput["founders"], () => all<OwnerStatsInput["founders"][number]>((f, t) =>
      admin.from("plan_founders").select("band_id,ended_at").range(f, t))),
    read("client_events", [] as OwnerStatsInput["clientEvents"], async () => {
      const { data, error } = await admin.rpc("bw_owner_client_events");
      if (error) throw error;
      return ((data ?? []) as { band_id: string; client_events: number | string }[]).map((r) => ({ band_id: r.band_id, client_events: Number(r.client_events) || 0 }));
    }),
    read("plan_limits", null as number | null, async () => {
      const { data, error } = await admin.from("plan_limits").select("value").eq("plan", "free").eq("key", "client_events_month").maybeSingle();
      if (error) throw error;
      return typeof data?.value === "number" ? data.value : null;
    }),
    read("public_gigs", [] as OwnerStatsInput["publicGigs"], async () => {
      const pages = await all<{ code: string; event_id: string; is_public: boolean; created_at: string }>((f, t) =>
        admin.from("public_gigs").select("code,event_id,is_public,created_at").range(f, t));
      const bandOf = new Map<string, string | null>();
      for (const ids of chunks([...new Set(pages.map((p) => p.event_id))])) {
        const { data, error } = await admin.from("events").select("id,band_id").in("id", ids);
        if (error) throw error;
        for (const e of data ?? []) bandOf.set(e.id, e.band_id);
      }
      return pages.map((p) => ({ code: p.code, band_id: bandOf.get(p.event_id) ?? null, is_public: p.is_public, created_at: p.created_at }));
    }),
    read("gig_hits", [] as OwnerStatsInput["gigHits"], () => all<OwnerStatsInput["gigHits"][number]>((f, t) =>
      admin.from("public_gig_hits").select("code,minute,hits").gte("minute", since24h).range(f, t))),
    read("plans", [] as OwnerStatsInput["bandPlans"], () => all<OwnerStatsInput["bandPlans"][number]>((f, t) =>
      admin.from("band_plans").select("band_id,plan,source,status").range(f, t))),
    read("billing", [] as OwnerStatsInput["billing"], () => all<OwnerStatsInput["billing"][number]>((f, t) =>
      admin.from("billing_accounts").select("band_id,payer_user_id,plan,status,provider,sku,founding,sandbox").range(f, t))),
  ]);

  return {
    accounts,
    bands,
    memberships,
    exemptUserIds: exempt.map((e) => e.user_id),
    activity,
    rehearsalSessions,
    weekGigs,
    livePackEventIds,
    capacity,
    waitlist,
    emails24h: emails?.d24h ?? null,
    emailsMonth: emails ? { used: emails.month, source: emails.source } : null,
    errors,
    bandEvents,
    languages,
    devices,
    invites,
    clientErrors,
    presence,
    eventBandIds,
    founders,
    clientEvents,
    freeClientEventsLimit,
    publicGigs,
    gigHits,
    bandPlans,
    billing,
  };
}

// The owner's token, and the partner's own (unset it to revoke the partner only).
serve(ownerStatsHandler({
  token: () => [Deno.env.get("OWNER_STATS_TOKEN"), Deno.env.get("OWNER_STATS_PARTNER_TOKEN")],
  load,
}));
