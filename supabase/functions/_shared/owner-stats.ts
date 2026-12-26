// The owner's home-screen counter (owner-stats edge function): the rules,
// kept apart from the database reads so the app's tests load them as they
// are (src/lib/__tests__/ownerStats.test.ts). Its one import is pure too.
//
// What goes out is aggregate counts only: no names, emails or ids (the one
// exception: the names of bands at risk). App errors go out as counts with
// the screen and version hit most, never a message or a stack.
// Days and weeks are New York days (the owner lives there); weeks start on
// Monday. Test bands and test accounts never count (testAccountIds).

import { nightsBetween } from "./next-night.ts";

export const OWNER_STATS_TZ = "America/New_York";

/** Our own test bands (docs/flags.md). Real bands, Mirage Music included, count. */
export const TEST_BAND_NAMES: readonly string[] = ["gb admin band", "velvet static", "gli sprucidi"];

/** Apple's review bands, made by the App Store demo account: "App Review Band", "App Review Band 2"… (12-08). */
const APP_REVIEW_BAND = /^app review band( \d+)?$/;

/**
 * Our Resend plan, as the Resend dashboard showed it on 2026-11-30:
 * Transactional Pro ($20/mo) since 2026-11-27, 50,000 emails a month, no
 * daily limit, the month renewing on the 27th (00:00 UTC). Change these two
 * numbers when the plan changes. The cycle day must be 1–28 (every month has it).
 */
export const RESEND_PLAN = { monthlyEmails: 50_000, cycleDay: 27 } as const;

/**
 * Our Supabase plan, as the dashboard showed it on 2026-11-30: org ARIA on
 * Pro since 2026-11-30 (250 GB egress per billing cycle, cycle 30th → 30th,
 * spend cap on, BandWith on Micro compute). mbPerMonthlyUser is what one
 * monthly user cost in egress on the free plan: 0.66 GB for 29 MAU in the
 * cycle 30 Oct – 30 Nov 2026 (~23 MB each). Change these when either moves.
 */
export const SUPABASE_PLAN = { egressGbPerCycle: 250, mbPerMonthlyUser: 23 } as const;

/** The limits the widget warns about. */
export const LIMITS = {
  /** Resend Pro: emails in the current billing month (RESEND_PLAN). */
  emailsMonth: RESEND_PLAN.monthlyEmails,
  /**
   * Monthly users the Pro egress carries: 250 GB ÷ ~23 MB ≈ 10,870, rounded
   * down to the thousand for headroom = 10,000. (Free was ~85.)
   */
  mau30d:
    Math.floor((SUPABASE_PLAN.egressGbPerCycle * 1000) / SUPABASE_PLAN.mbPerMonthlyUser / 1000) * 1000,
} as const;

/** Pages of Resend's email list read at most (100 emails each) when its quota header is missing. */
export const RESEND_MAX_PAGES = 20;

export const CACHE_MS = 60_000;
/** A shorter secret is treated as no secret (nobody gets in). */
export const MIN_TOKEN_LENGTH = 32;

// ── New York days ───────────────────────────────────────────────────────────

const dayFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: OWNER_STATS_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const partsFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: OWNER_STATS_TZ,
  hourCycle: "h23",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "numeric",
  minute: "numeric",
  second: "numeric",
});

/** The New York calendar day of an instant, as YYYY-MM-DD. */
export function nyDay(at: Date): string {
  return dayFormat.format(at);
}

/** Minutes New York is ahead of UTC at that instant (−300 in winter, −240 in summer). */
function nyOffsetMinutes(at: Date): number {
  const p: Record<string, number> = {};
  for (const { type, value } of partsFormat.formatToParts(at)) if (type !== "literal") p[type] = Number(value);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

/** The instant New York's day `day` (YYYY-MM-DD) starts. */
export function nyMidnight(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  // Guess with the offset at that UTC midnight, then correct once (DST days).
  let t = utcMidnight - nyOffsetMinutes(new Date(utcMidnight)) * 60_000;
  t = utcMidnight - nyOffsetMinutes(new Date(t)) * 60_000;
  return new Date(t);
}

/** `day` moved by `n` calendar days. */
export function shiftDay(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** The Monday of the week `day` is in. */
export function nyWeekStart(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return shiftDay(day, -((weekday + 6) % 7));
}

// ── Limits ──────────────────────────────────────────────────────────────────

export type Level = "ok" | "warn" | "alert" | "unknown";

export function limitLevel(used: number | null | undefined, limit: number): Level {
  if (typeof used !== "number" || !Number.isFinite(used) || limit <= 0) return "unknown";
  const ratio = used / limit;
  if (ratio >= 0.9) return "alert";
  if (ratio >= 0.7) return "warn";
  return "ok";
}

const RANK: Record<Level, number> = { unknown: 0, ok: 1, warn: 2, alert: 3 };

/** The worst known level; unknown only when nothing is known. */
export function worstLevel(levels: Level[]): Level {
  return levels.reduce<Level>((worst, l) => (RANK[l] > RANK[worst] ? l : worst), "unknown");
}

// ── Who is a test ───────────────────────────────────────────────────────────

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export function isTestBandName(name: string | null | undefined): boolean {
  return typeof name === "string" && (TEST_BAND_NAMES.includes(norm(name)) || APP_REVIEW_BAND.test(norm(name)));
}

/** Addresses only tests use: example domains, reserved test TLDs, +test aliases. */
export function isTestEmail(email: string | null | undefined): boolean {
  if (typeof email !== "string") return false;
  const e = email.trim().toLowerCase();
  return (
    /@(.+\.)?example\.(com|org|net)$/.test(e) ||
    /\.(test|example|invalid|localhost)$/.test(e) ||
    /\+test[^@]*@/.test(e)
  );
}

export interface Account {
  id: string;
  email?: string | null;
  created_at: string;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
  is_anonymous?: boolean | null;
  /** user_metadata.signup_platform (ios / android / web), set at sign-up since 11-24. */
  signup_platform?: string | null;
}

export interface Membership {
  band_id: string;
  user_id: string;
  joined_at?: string | null;
}

/**
 * Test accounts: listed in beta_capacity_exempt (our test and review
 * accounts, 128), on a test address, or in a test band and in no real band.
 * Someone in a test band who also plays in a real one (Mirage) is real.
 */
export function testAccountIds(input: {
  accounts: Account[];
  memberships: Membership[];
  testBandIds: Set<string>;
  exemptUserIds: string[];
}): Set<string> {
  const ids = new Set<string>(input.exemptUserIds);
  for (const a of input.accounts) if (isTestEmail(a.email)) ids.add(a.id);
  const inTest = new Set<string>();
  const inReal = new Set<string>();
  for (const m of input.memberships) (input.testBandIds.has(m.band_id) ? inTest : inReal).add(m.user_id);
  for (const id of inTest) if (!inReal.has(id)) ids.add(id);
  return ids;
}

// ── The numbers ─────────────────────────────────────────────────────────────

export interface OwnerStatsInput {
  /** Every account (auth admin list). */
  accounts: Account[];
  /** Every band. */
  bands: { id: string; name: string | null; created_at: string; created_by?: string | null }[];
  /** Every band membership row. */
  memberships: Membership[];
  exemptUserIds: string[];
  /** Real activity in the last 30 days: a band and/or a person, and when. */
  activity: { band_id?: string | null; user_id?: string | null; at: string }[];
  /** Rehearsals run in Live mode (rehearsal_sessions, 131). */
  rehearsalSessions: { band_id: string; started_at: string }[];
  /** Band events that may have a night from this week's Monday to today: what repeats is dated on its first. */
  weekGigs: { id: string; band_id: string | null; event_date: string; event_type: string | null; status: string | null; is_recurring?: boolean | null; recurrence_rule?: unknown }[];
  /** Events someone holds a Live pack for (live_pack_status, 170). */
  livePackEventIds: string[];
  /** bw_capacity_status() (128). */
  capacity: { cap: number | null; taken: number | null; state: string | null } | null;
  /** Waitlist entries not invited yet. */
  waitlist: number | null;
  /** Emails Resend sent in the last 24 h (information only: Pro has no daily limit). */
  emails24h: number | null;
  /** Emails of the current Resend billing month, and where the number comes from. */
  emailsMonth: { used: number; source: EmailMonthSource } | null;
  /** Sources that could not be read (named in the answer, never their error). */
  errors: string[];
  /** When each event of the 7-day sign-ups' bands was created (activation). */
  bandEvents: { band_id: string; created_at: string }[];
  /** profiles.preferred_language of the 7-day sign-ups. */
  languages: { id: string; preferred_language: string | null }[];
  /** Push tokens: the platform a person's app runs on. */
  devices: { user_id: string; platform: string | null; updated_at: string }[];
  /** Band invitations still pending (status 'pending'). */
  invites: { band_id: string; email: string | null; expires_at: string | null }[];
  /**
   * The app's crash reports of the last 48 h (client_errors, 174): when,
   * where and on what. The table keeps no person, so our own tests are in it.
   */
  clientErrors: { created_at: string; platform: string | null; app_version: string | null; route: string | null }[];
  // Added 12-08.
  /** Which app each person opens, and its version (app_presence, 228). */
  presence: { user_id: string; platform: string | null; app_version: string | null; last_seen_at: string }[];
  /** Bands with at least one event (any time, repeats allowed). */
  eventBandIds: string[];
  /** Founder plans (plan_founders, 220): ended_at null = still a founder. */
  founders: { band_id: string; ended_at: string | null }[];
  /** Client events of the band's current month (bw_owner_client_events, 228). */
  clientEvents: { band_id: string; client_events: number }[];
  /** plan_limits free / client_events_month, null while not written. */
  freeClientEventsLimit: number | null;
  /** Shareable gig pages (public_gigs) with the band of their event. */
  publicGigs: { code: string; band_id: string | null; is_public: boolean; created_at: string }[];
  /** Page views a minute (public_gig_hits, kept one day). */
  gigHits: { code: string; minute: string; hits: number }[];
  /** The plan of each band (band_plans). */
  bandPlans: { band_id: string; plan: string; source: string; status: string }[];
  /** Store subscriptions (billing_accounts), for the MRR. */
  billing: { band_id: string | null; payer_user_id?: string | null; plan: string | null; status: string | null; provider: string | null; sku: string | null; founding: boolean | null; sandbox: boolean | null }[];
}

export interface OwnerStats {
  v: 1;
  generated_at: string;
  tz: string;
  today: string;
  signups: SignupCounts;
  /** Null counts, and no series, when the bands could not be read. */
  bands: { [K in Exclude<keyof Counts, "series14">]: number | null } & { series14: number[] };
  active_bands_7d: number | null;
  /** Sign-ups of the last 7 days in a real band with a first event within 48 h. */
  activation_48h: { activated: number | null; signups: number };
  /** Real bands older than 14 days with no activity for 14 days: the count, and their names (bands only, never people). */
  at_risk: { count: number | null; names: string[] };
  /** The last 7 days' sign-ups by language and by platform. */
  sources_7d: { languages: Record<string, number>; platforms: Record<string, number> };
  /** Live invitations of real bands not answered yet. */
  invites_pending: number | null;
  beta: { taken: number | null; cap: number | null; state: string | null; waitlist: number | null };
  live_week: { total: number | null; rehearsals: number | null; gigs: number | null; since: string };
  limits: {
    level: Level;
    /**
     * Read by phone scripts before v4.2 under a "24 h" label: always empty
     * since Resend Pro (11-30), so they show a dash, never a wrong number.
     */
    email_24h: { used: null; limit: null; level: "unknown" };
    /** Emails of the Resend billing month that began `since` (UTC day) and renews `renews`. */
    email_month: { used: number | null; limit: number; level: Level; since: string; renews: string; source: EmailMonthSource | null };
    mau_30d: { used: number | null; limit: number; level: Level };
  };
  excluded: { bands: number | null; accounts: number };
  errors: string[];
  // Added 11-30 (still v 1: fields are only added, older phone scripts ignore them).
  /** Since the start: real accounts (how many in a real band) and real bands (how many active in 7 days). */
  totals: { accounts: number | null; accounts_in_band: number | null; bands: number | null; bands_active_7d: number | null };
  /** Real people seen in the last 7 and 30 days (sign-in or an action of their own). d30 is the MAU number. */
  active_users: { d7: number | null; d30: number | null };
  /** Of the sign-ups of 8 to 14 days ago (`from`..`to`, New York days), how many were active in the last 7 days. */
  returning: { active: number | null; signups: number | null; from: string; to: string };
  /** Crash reports of the last 24 h, the 24 h before, and where most of them come from. */
  app_errors_24h: {
    count: number | null;
    prev_24h: number | null;
    top_screen: { name: string; count: number } | null;
    top_version: { name: string; count: number } | null;
    platforms: Record<string, number>;
  };
  /** Emails Resend sent in the last 24 h: information only, no limit (added 11-30). */
  emails_24h: number | null;
  // Added 12-08.
  /**
   * Real people by the phone app they use (app opens, else push token, else
   * the sign-up; web when nothing native). `exact` once the app reports its
   * opens (228); d30 and the newest versions only then.
   */
  platforms: {
    exact: boolean;
    people: { ios: number; android: number; web: number; unknown: number } | null;
    d30: { ios: number; android: number; web: number } | null;
    versions: { ios: { name: string; count: number } | null; android: { name: string; count: number } | null };
  };
  /** Real bands with two or more people, out of all real bands; how many of them were active in 7 days. */
  multi_member_bands: { count: number | null; of: number | null; active_7d: number | null };
  /** Real bands with an event so far (the founding rule), and founder plans granted. */
  founding: { candidates: number | null; granted: number | null };
  /** Client events of this month in real bands; free bands past the Free limit. */
  client_events: { events: number | null; bands: number | null; over_free: number | null; free_limit: number };
  /** Shareable gig pages of real bands and their views in the last 24 h. */
  public_gigs: { pages: number | null; public: number | null; new_7d: number | null; views_24h: number | null };
  /** Bands by plan, and the monthly revenue of the live store subscriptions (USD, list prices). */
  plans: {
    paying: number | null;
    past_due: number | null;
    trialing: number | null;
    granted: number | null;
    pro: number | null;
    bandleader: number | null;
    mrr_usd: number | null;
  };
  /**
   * Real people: paying = a live store subscription of their own (active or
   * past due), by their top plan; free = everyone else. in_paid_band: people
   * in a band on a paid plan or trial, paying or not.
   */
  users: { paying: number | null; free: number | null; pro: number | null; bandleader: number | null; in_paid_band: number | null };
  /**
   * Every real band (name only) with how many people it has, biggest first,
   * and its state: active (activity in 7 days), quiet (older than 14 days,
   * nothing for 14 days: the at-risk rule), new (younger than 14 days), calm
   * (the rest). Null state when an activity source could not be read.
   */
  band_sizes: { name: string; members: number; state: BandState | null }[] | null;
}

export type BandState = "active" | "quiet" | "new" | "calm";

/** Client events a month on the Free plan until plan_limits says otherwise (decided 12-05). */
export const FREE_CLIENT_EVENTS = 1;

/** List prices in USD (decided 12-05, founding prices live on the site). */
export const PLAN_PRICES: Record<string, { month: number; year: number; foundingMonth: number; foundingYear: number }> = {
  pro: { month: 14.99, year: 149, foundingMonth: 8.99, foundingYear: 89 },
  bandleader: { month: 24.99, year: 249, foundingMonth: 14.99, foundingYear: 149 },
};

const STORES = new Set(["paddle", "apple", "google"]);
const LIVE_PLAN = new Set(["active", "trialing", "past_due"]);

/** "1.0.24" against "1.0.9": by number, part by part. */
function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.\-]/).map((x) => parseInt(x, 10));
  const pb = b.split(/[.\-]/).map((x) => parseInt(x, 10));
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = Number.isFinite(pa[i]) ? pa[i] : -1;
    const y = Number.isFinite(pb[i]) ? pb[i] : -1;
    if (x !== y) return x - y;
  }
  return a.localeCompare(b);
}

/**
 * header: Resend's own monthly counter (x-resend-monthly-quota); list: the
 * list of sent emails read back to the start of the month; list_capped: the
 * list stopped at RESEND_MAX_PAGES, so the month is at least that many.
 */
export type EmailMonthSource = "header" | "list" | "list_capped";

interface Counts {
  today: number;
  yesterday: number;
  /** Yesterday up to the same time of day as now: the fair ▲ comparison. */
  yesterday_by_now: number;
  d7: number;
  d30: number;
  /** One count per New York day, oldest first, today last. */
  series14: number[];
}

interface SignupCounts extends Counts {
  /** Today beats every earlier day. */
  record_today: boolean;
  /** The best day before today. */
  best_day: { day: string; count: number } | null;
}

const ms = (iso: string | null | undefined) => (iso ? Date.parse(iso) : NaN);
const CANCELLED = new Set(["cancelled", "canceled"]);
const TWO_DAYS = 2 * 86_400_000;
const DAY = 86_400_000;
/** Screen and version names are short labels ("Stage", "1.0.18"); cut anything longer. */
const MAX_LABEL = 40;

/** The most frequent label (ties: alphabetical), or null when there is none. */
function top(tally: Map<string, number>): { name: string; count: number } | null {
  let best: { name: string; count: number } | null = null;
  for (const [name, count] of tally) {
    if (!best || count > best.count || (count === best.count && name < best.name)) best = { name, count };
  }
  return best;
}

function counts(instants: number[], now: Date, today: string): Counts {
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(today, i - 13));
  const index = new Map(days.map((d, i) => [d, i]));
  const series14 = days.map(() => 0);
  const todayStart = nyMidnight(today).getTime();
  const yStart = nyMidnight(shiftDay(today, -1)).getTime();
  const d7Start = nyMidnight(shiftDay(today, -6)).getTime();
  const d30Start = nyMidnight(shiftDay(today, -29)).getTime();
  const yByNow = yStart + (now.getTime() - todayStart);
  const c: Counts = { today: 0, yesterday: 0, yesterday_by_now: 0, d7: 0, d30: 0, series14 };
  for (const t of instants) {
    if (!Number.isFinite(t) || t > now.getTime()) continue;
    if (t >= todayStart) c.today++;
    else if (t >= yStart) {
      c.yesterday++;
      if (t < yByNow) c.yesterday_by_now++;
    }
    if (t >= d7Start) c.d7++;
    if (t >= d30Start) c.d30++;
    const i = index.get(nyDay(new Date(t)));
    if (i !== undefined) series14[i]++;
  }
  return c;
}

export function computeOwnerStats(input: OwnerStatsInput, now: Date): OwnerStats {
  const today = nyDay(now);
  const weekStart = nyWeekStart(today);
  const weekStartMs = nyMidnight(weekStart).getTime();
  const d7Start = nyMidnight(shiftDay(today, -6)).getTime();
  const d30Start = nyMidnight(shiftDay(today, -29)).getTime();

  const testBandIds = new Set(input.bands.filter((b) => isTestBandName(b.name)).map((b) => b.id));
  // A band that was read: a person's My songs (325) has an id too, and is not one. With the bands
  // unread nothing is known to be a band, and whatever counts them is unknown below (never a zero).
  const bandsOk = !input.errors.includes("bands");
  const bandIds = new Set(input.bands.map((b) => b.id));
  const realBand = (id: string | null | undefined) => !!id && bandIds.has(id) && !testBandIds.has(id);
  const testIds = testAccountIds({
    accounts: input.accounts,
    memberships: input.memberships,
    testBandIds,
    exemptUserIds: input.exemptUserIds,
  });
  const anonymous = new Set(input.accounts.filter((a) => a.is_anonymous).map((a) => a.id));
  const realAccount = (id: string | null | undefined) => !!id && !testIds.has(id) && !anonymous.has(id);
  const accountIds = new Set(input.accounts.map((a) => a.id));

  // Sign-ups: real accounts; an email sign-up never confirmed after 2 days
  // stops counting, as for the beta seats (bw_beta_taken, 128).
  const counted = input.accounts
    .filter((a) => realAccount(a.id))
    .filter((a) => !!a.email_confirmed_at || now.getTime() - ms(a.created_at) <= TWO_DAYS);
  const signups = counted.map((a) => ms(a.created_at));

  const newBands = input.bands.filter((b) => realBand(b.id)).map((b) => ms(b.created_at));

  // Record: today's sign-ups against every earlier New York day.
  const perDay = new Map<string, number>();
  for (const t of signups) if (Number.isFinite(t) && t <= now.getTime()) perDay.set(nyDay(new Date(t)), (perDay.get(nyDay(new Date(t))) ?? 0) + 1);
  let best: { day: string; count: number } | null = null;
  for (const [day, count] of perDay) {
    if (day < today && (!best || count > best.count || (count === best.count && day > best.day))) best = { day, count };
  }
  const todayCount = perDay.get(today) ?? 0;

  // Activation: the last 7 days' sign-ups, in a real band within 48 h, that
  // band having an event (gig or rehearsal) created within those 48 h too.
  const signupAccounts = counted.filter((a) => ms(a.created_at) >= d7Start && ms(a.created_at) <= now.getTime());
  const firstEvent = new Map<string, number>();
  for (const e of input.bandEvents) {
    const t = ms(e.created_at);
    if (Number.isFinite(t) && t < (firstEvent.get(e.band_id) ?? Infinity)) firstEvent.set(e.band_id, t);
  }
  const H48 = 48 * 3_600_000;
  const activated = signupAccounts.filter((a) => {
    const until = ms(a.created_at) + H48;
    return input.memberships.some(
      (m) => m.user_id === a.id && realBand(m.band_id) && ms(m.joined_at) <= until && (firstEvent.get(m.band_id) ?? Infinity) <= until,
    );
  }).length;

  // Where they come from: language (profile) and platform (latest push token).
  const languageOf = new Map(input.languages.map((l) => [l.id, (l.preferred_language ?? "").trim().toLowerCase()]));
  const platformOf = new Map<string, { platform: string; at: number }>();
  for (const d of input.devices) {
    const at = ms(d.updated_at);
    const prev = platformOf.get(d.user_id);
    if (d.platform && (!prev || at > prev.at)) platformOf.set(d.user_id, { platform: d.platform.toLowerCase(), at });
  }
  const languages: Record<string, number> = {};
  const platforms: Record<string, number> = {};
  for (const a of signupAccounts) {
    const lang = languageOf.get(a.id) || "unknown";
    languages[lang] = (languages[lang] ?? 0) + 1;
    const platform = platformOf.get(a.id)?.platform || "unknown";
    platforms[platform] = (platforms[platform] ?? 0) + 1;
  }

  // Pending invitations: live, real bands, real addresses.
  const invitesPending = !bandsOk || input.errors.includes("invites")
    ? null
    : input.invites.filter(
        (i) => realBand(i.band_id) && !isTestEmail(i.email) && (!i.expires_at || ms(i.expires_at) > now.getTime()),
      ).length;

  const active = new Set<string>();
  for (const a of input.activity) if (realBand(a.band_id) && ms(a.at) >= d7Start) active.add(a.band_id!);
  for (const r of input.rehearsalSessions) if (realBand(r.band_id) && ms(r.started_at) >= d7Start) active.add(r.band_id);

  // At risk: real bands at least 14 days old, nothing in the last 14 days.
  const d14Start = nyMidnight(shiftDay(today, -13)).getTime();
  const recent = new Set<string>();
  for (const a of input.activity) if (a.band_id && ms(a.at) >= d14Start) recent.add(a.band_id);
  for (const r of input.rehearsalSessions) if (ms(r.started_at) >= d14Start) recent.add(r.band_id);
  const activitySourcesOk = !["events", "chat", "setlists", "live", "bands"].some((e) => input.errors.includes(e));
  const atRisk = input.bands
    .filter((b) => realBand(b.id) && ms(b.created_at) < d14Start && !recent.has(b.id))
    .map((b) => (b.name ?? "").trim() || "—")
    .sort((a, b) => a.localeCompare(b));

  // MAU proxy: real people seen in 30 days (sign-in, or their own activity).
  // The same people over 7 days are the active users of the week.
  const seen = new Set<string>();
  const seen7 = new Set<string>();
  for (const a of input.accounts) {
    if (!realAccount(a.id)) continue;
    if (ms(a.last_sign_in_at) >= d30Start) seen.add(a.id);
    if (ms(a.last_sign_in_at) >= d7Start) seen7.add(a.id);
  }
  for (const a of input.activity) {
    if (!a.user_id || !accountIds.has(a.user_id) || !realAccount(a.user_id)) continue;
    if (ms(a.at) >= d30Start) seen.add(a.user_id);
    if (ms(a.at) >= d7Start) seen7.add(a.user_id);
  }

  // Since the start: the sign-ups added up, and how many play in a real band.
  const accountsOk = !input.errors.includes("accounts");
  const membersOk = !input.errors.includes("members");
  const inRealBand = new Set<string>();
  for (const m of input.memberships) if (realBand(m.band_id)) inRealBand.add(m.user_id);
  const totalAccounts = counted.filter((a) => ms(a.created_at) <= now.getTime());
  const totalBands = input.bands.filter((b) => realBand(b.id) && !(ms(b.created_at) > now.getTime())).length;

  // Who comes back: the sign-ups of 8 to 14 days ago, seen in the last 7 days
  // (a sign-in on the sign-up day is before the window, so it does not count).
  const lastWeek = counted.filter((a) => ms(a.created_at) >= d14Start && ms(a.created_at) < d7Start);

  // App errors: the last 24 h against the 24 h before.
  const errorsOk = !input.errors.includes("app_errors");
  const screens = new Map<string, number>();
  const versions = new Map<string, number>();
  const errorPlatforms: Record<string, number> = {};
  let errors24 = 0;
  let errorsPrev = 0;
  const label = (v: string | null | undefined) => (typeof v === "string" ? v.trim().slice(0, MAX_LABEL) : "");
  for (const e of input.clientErrors) {
    const t = ms(e.created_at);
    if (!Number.isFinite(t) || t > now.getTime()) continue;
    if (t > now.getTime() - DAY) {
      errors24++;
      const screen = label(e.route);
      if (screen) screens.set(screen, (screens.get(screen) ?? 0) + 1);
      const version = label(e.app_version);
      if (version) versions.set(version, (versions.get(version) ?? 0) + 1);
      const platform = label(e.platform).toLowerCase() || "unknown";
      errorPlatforms[platform] = (errorPlatforms[platform] ?? 0) + 1;
    } else if (t > now.getTime() - 2 * DAY) errorsPrev++;
  }

  const rehearsals = input.rehearsalSessions.filter(
    (r) => realBand(r.band_id) && ms(r.started_at) >= weekStartMs && ms(r.started_at) <= now.getTime(),
  ).length;
  const packs = new Set(input.livePackEventIds);
  const gigs = input.weekGigs.filter(
    (e) =>
      realBand(e.band_id) &&
      packs.has(e.id) &&
      nightsBetween(e, weekStart, today, 1).length > 0 &&
      (e.event_type ?? "gig") !== "rehearsal" &&
      !CANCELLED.has((e.status ?? "").toLowerCase()),
  ).length;


  // ── Added 12-08 ──
  const ok = (name: string) => !input.errors.includes(name);
  const native = (p: string | null | undefined) => {
    const v = (p ?? "").trim().toLowerCase();
    return v === "ios" || v === "android" ? v : v === "web" ? "web" : "";
  };

  // Which phone app: the latest native app open, else the latest native push
  // token, else the sign-up; web when the only trace is web.
  const presenceOk = ok("presence");
  const presence = presenceOk ? input.presence.filter((p) => accountIds.has(p.user_id) && realAccount(p.user_id)) : [];
  const latestNative = (rows: { user_id: string; platform: string | null; at: number }[]) => {
    const out = new Map<string, { platform: string; at: number }>();
    const web = new Set<string>();
    for (const r of rows) {
      const p = native(r.platform);
      if (p === "web") web.add(r.user_id);
      else if (p && (!out.has(r.user_id) || r.at > out.get(r.user_id)!.at)) out.set(r.user_id, { platform: p, at: r.at });
    }
    return { out, web };
  };
  const byOpen = latestNative(presence.map((p) => ({ user_id: p.user_id, platform: p.platform, at: ms(p.last_seen_at) })));
  const byToken = latestNative(input.devices.map((d) => ({ user_id: d.user_id, platform: d.platform, at: ms(d.updated_at) })));
  const people = { ios: 0, android: 0, web: 0, unknown: 0 };
  for (const a of totalAccounts) {
    const signup = native(a.signup_platform);
    const nativeApp = byOpen.out.get(a.id)?.platform ?? byToken.out.get(a.id)?.platform ?? (signup === "ios" || signup === "android" ? signup : "");
    const p = nativeApp || (byOpen.web.has(a.id) || byToken.web.has(a.id) || signup === "web" ? "web" : "unknown");
    people[p as keyof typeof people]++;
  }
  const exact = presence.length > 0;
  const d30 = { ios: new Set<string>(), android: new Set<string>(), web: new Set<string>() };
  const newest: Record<"ios" | "android", { name: string; people: Set<string> } | null> = { ios: null, android: null };
  for (const p of presence) {
    const at = ms(p.last_seen_at);
    const platform = native(p.platform);
    if (!platform || !(at >= d30Start) || at > now.getTime()) continue;
    d30[platform as keyof typeof d30].add(p.user_id);
    const version = label(p.app_version);
    if ((platform === "ios" || platform === "android") && version) {
      const cur = newest[platform];
      const cmp = cur ? compareVersions(version, cur.name) : 1;
      if (cmp > 0) newest[platform] = { name: version, people: new Set([p.user_id]) };
      else if (cmp === 0) cur!.people.add(p.user_id);
    }
  }
  const versionOut = (v: { name: string; people: Set<string> } | null) => (v ? { name: v.name, count: v.people.size } : null);

  // Bands with two or more people.
  const bandPeople = new Map<string, Set<string>>();
  for (const m of input.memberships) {
    if (!realBand(m.band_id) || anonymous.has(m.user_id)) continue;
    if (!bandPeople.has(m.band_id)) bandPeople.set(m.band_id, new Set());
    bandPeople.get(m.band_id)!.add(m.user_id);
  }
  const realBandIds = input.bands.filter((b) => realBand(b.id)).map((b) => b.id);
  const multiIds = realBandIds.filter((id) => (bandPeople.get(id)?.size ?? 0) >= 2);
  const multi = multiIds.length;
  const stateOf = (b: { id: string; created_at: string }): BandState =>
    active.has(b.id) ? "active" : ms(b.created_at) >= d14Start ? "new" : recent.has(b.id) ? "calm" : "quiet";

  // Founding: real bands with an event so far; founder plans still on.
  const withEvents = new Set(input.eventBandIds.filter((id) => realBand(id)));
  const founders = new Set(input.founders.filter((f) => realBand(f.band_id) && !f.ended_at).map((f) => f.band_id));

  // Plans: what each real band is on.
  const plansOk = bandsOk && ok("plans");
  const onPaidPlan = new Set<string>();
  const plans = { paying: 0, past_due: 0, trialing: 0, granted: 0, pro: 0, bandleader: 0 };
  for (const b of input.bandPlans) {
    if (!realBand(b.band_id)) continue;
    const plan = b.plan.toLowerCase();
    const status = b.status.toLowerCase();
    const source = b.source.toLowerCase();
    if (plan === "free" || !LIVE_PLAN.has(status)) continue;
    onPaidPlan.add(b.band_id);
    if (status === "trialing" || source === "trial") plans.trialing++;
    else if (source === "grant") plans.granted++;
    else if (STORES.has(source)) {
      plans.paying++;
      if (status === "past_due") plans.past_due++;
      if (plan === "pro") plans.pro++;
      if (plan === "bandleader") plans.bandleader++;
    }
  }
  let mrrCents = 0;
  for (const b of input.billing) {
    if (b.sandbox || (b.band_id && !realBand(b.band_id))) continue;
    if ((b.status ?? "").toLowerCase() !== "active" || !STORES.has((b.provider ?? "").toLowerCase())) continue;
    const price = PLAN_PRICES[(b.plan ?? "").toLowerCase()];
    if (!price) continue;
    const yearly = /annual|year/i.test(b.sku ?? "");
    const amount = yearly ? (b.founding ? price.foundingYear : price.year) / 12 : b.founding ? price.foundingMonth : price.month;
    mrrCents += Math.round(amount * 100);
  }

  // Client events of the month.
  const freeLimit = typeof input.freeClientEventsLimit === "number" ? input.freeClientEventsLimit : FREE_CLIENT_EVENTS;
  const perBand = new Map<string, number>();
  for (const c of input.clientEvents) {
    if (!realBand(c.band_id)) continue;
    perBand.set(c.band_id, (perBand.get(c.band_id) ?? 0) + (Number(c.client_events) || 0));
  }
  let clientTotal = 0;
  let clientBands = 0;
  let overFree = 0;
  for (const [band, n] of perBand) {
    clientTotal += n;
    if (n > 0) clientBands++;
    if (n > freeLimit && !(plansOk && onPaidPlan.has(band))) overFree++;
  }

  // Gig pages.
  const pages = input.publicGigs.filter((g) => !g.band_id || realBand(g.band_id));
  const pageCodes = new Set(pages.map((g) => g.code));
  const views = input.gigHits
    .filter((h) => pageCodes.has(h.code) && ms(h.minute) > now.getTime() - DAY && ms(h.minute) <= now.getTime())
    .reduce((n, h) => n + (Number(h.hits) || 0), 0);
  const gigsOk = bandsOk && ok("public_gigs");


  // People: who pays (their own live store subscription), by their top plan.
  const billingOk = bandsOk && ok("billing");
  const rank: Record<string, number> = { pro: 1, bandleader: 2 };
  const payerPlan = new Map<string, string>();
  for (const b of input.billing) {
    const payer = b.payer_user_id ?? "";
    const plan = (b.plan ?? "").toLowerCase();
    if (!payer || !accountIds.has(payer) || !realAccount(payer) || b.sandbox) continue;
    if (b.band_id && !realBand(b.band_id)) continue;
    if (!["active", "past_due"].includes((b.status ?? "").toLowerCase()) || !STORES.has((b.provider ?? "").toLowerCase())) continue;
    if (!rank[plan]) continue;
    if ((rank[payerPlan.get(payer) ?? ""] ?? 0) < rank[plan]) payerPlan.set(payer, plan);
  }
  const realPeople = new Set(totalAccounts.map((a) => a.id));
  const payers = [...payerPlan].filter(([id]) => realPeople.has(id));
  const inPaidBand = new Set<string>();
  for (const m of input.memberships) if (onPaidPlan.has(m.band_id) && realPeople.has(m.user_id)) inPaidBand.add(m.user_id);
  const bandSizes = input.bands
    .filter((b) => realBand(b.id))
    .map((b) => ({ name: (b.name ?? "").trim() || "—", members: bandPeople.get(b.id)?.size ?? 0, state: activitySourcesOk ? stateOf(b) : null }))
    .sort((a, b) => b.members - a.members || a.name.localeCompare(b.name));

  const emailsUsed = input.emailsMonth?.used ?? null;
  const emailLevel = limitLevel(emailsUsed, LIMITS.emailsMonth);
  const cycle = resendCycle(now);
  const mauUsed = input.errors.includes("accounts") ? null : seen.size;
  const mauLevel = limitLevel(mauUsed, LIMITS.mau30d);

  const excludedAccounts = new Set([...testIds, ...anonymous].filter((id) => accountIds.has(id)));

  return {
    v: 1,
    generated_at: now.toISOString(),
    tz: OWNER_STATS_TZ,
    today,
    signups: {
      ...counts(signups, now, today),
      record_today: !!best && todayCount > best.count,
      best_day: best,
    },
    bands: bandsOk ? counts(newBands, now, today) : { today: null, yesterday: null, yesterday_by_now: null, d7: null, d30: null, series14: [] },
    active_bands_7d: bandsOk ? active.size : null,
    activation_48h: { activated: bandsOk ? activated : null, signups: signupAccounts.length },
    at_risk: activitySourcesOk ? { count: atRisk.length, names: atRisk.slice(0, 30) } : { count: null, names: [] },
    sources_7d: { languages, platforms },
    invites_pending: invitesPending,
    beta: {
      taken: input.capacity?.taken ?? null,
      cap: input.capacity?.cap ?? null,
      state: input.capacity?.state ?? null,
      waitlist: input.waitlist,
    },
    live_week: bandsOk ? { total: rehearsals + gigs, rehearsals, gigs, since: weekStart } : { total: null, rehearsals: null, gigs: null, since: weekStart },
    limits: {
      level: worstLevel([emailLevel, mauLevel]),
      email_24h: { used: null, limit: null, level: "unknown" },
      email_month: {
        used: emailsUsed,
        limit: LIMITS.emailsMonth,
        level: emailLevel,
        since: cycle.start.toISOString().slice(0, 10),
        renews: cycle.end.toISOString().slice(0, 10),
        source: input.emailsMonth?.source ?? null,
      },
      mau_30d: { used: mauUsed, limit: LIMITS.mau30d, level: mauLevel },
    },
    excluded: { bands: bandsOk ? testBandIds.size : null, accounts: excludedAccounts.size },
    errors: [...input.errors],
    totals: {
      accounts: accountsOk ? totalAccounts.length : null,
      accounts_in_band: accountsOk && bandsOk && membersOk ? totalAccounts.filter((a) => inRealBand.has(a.id)).length : null,
      bands: bandsOk ? totalBands : null,
      bands_active_7d: bandsOk ? active.size : null,
    },
    active_users: { d7: accountsOk ? seen7.size : null, d30: mauUsed },
    returning: {
      active: accountsOk ? lastWeek.filter((a) => seen7.has(a.id)).length : null,
      signups: accountsOk ? lastWeek.length : null,
      from: shiftDay(today, -13),
      to: shiftDay(today, -7),
    },
    app_errors_24h: errorsOk
      ? { count: errors24, prev_24h: errorsPrev, top_screen: top(screens), top_version: top(versions), platforms: errorPlatforms }
      : { count: null, prev_24h: null, top_screen: null, top_version: null, platforms: {} },
    emails_24h: input.emails24h,
    platforms: {
      exact,
      people: accountsOk ? people : null,
      d30: exact ? { ios: d30.ios.size, android: d30.android.size, web: d30.web.size } : null,
      versions: { ios: versionOut(newest.ios), android: versionOut(newest.android) },
    },
    multi_member_bands: bandsOk && membersOk
      ? { count: multi, of: realBandIds.length, active_7d: activitySourcesOk ? multiIds.filter((id) => active.has(id)).length : null }
      : { count: null, of: null, active_7d: null },
    founding: {
      candidates: bandsOk && ok("event_bands") ? withEvents.size : null,
      granted: bandsOk && ok("founders") ? founders.size : null,
    },
    client_events: bandsOk && ok("client_events")
      ? { events: clientTotal, bands: clientBands, over_free: overFree, free_limit: freeLimit }
      : { events: null, bands: null, over_free: null, free_limit: freeLimit },
    public_gigs: gigsOk
      ? {
          pages: pages.length,
          public: pages.filter((g) => g.is_public).length,
          new_7d: pages.filter((g) => ms(g.created_at) >= d7Start && ms(g.created_at) <= now.getTime()).length,
          views_24h: ok("gig_hits") ? views : null,
        }
      : { pages: null, public: null, new_7d: null, views_24h: null },
    plans: {
      ...(plansOk ? plans : { paying: null, past_due: null, trialing: null, granted: null, pro: null, bandleader: null }),
      mrr_usd: billingOk ? mrrCents / 100 : null,
    },
    users:
      accountsOk && billingOk
        ? {
            paying: payers.length,
            free: realPeople.size - payers.length,
            pro: payers.filter(([, p]) => p === "pro").length,
            bandleader: payers.filter(([, p]) => p === "bandleader").length,
            in_paid_band: plansOk && membersOk ? inPaidBand.size : null,
          }
        : { paying: null, free: null, pro: null, bandleader: null, in_paid_band: null },
    band_sizes: bandsOk && membersOk ? bandSizes.slice(0, 60) : null,
  };
}

// ── Resend ──────────────────────────────────────────────────────────────────

/** The Resend billing month `now` is in: from the most recent cycle day, 00:00 UTC, to the next one. */
export function resendCycle(now: Date, day: number = RESEND_PLAN.cycleDay): { start: Date; end: Date } {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();
  let start = Date.UTC(y, m, day);
  if (start > now.getTime()) start = Date.UTC(y, m - 1, day);
  const s = new Date(start);
  return { start: s, end: new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + 1, day)) };
}

/** `x-resend-monthly-quota` (emails used this month) as a whole number; null when missing or odd. */
export function parseQuotaHeader(value: string | null | undefined): number | null {
  if (typeof value !== "string" || !/^\s*\d+\s*$/.test(value)) return null;
  const n = Number(value.trim());
  return Number.isSafeInteger(n) ? n : null;
}

export interface ResendPage {
  rows: { id: string; created_at: string }[];
  hasMore: boolean;
  /** The response's x-resend-monthly-quota header, as sent (null when absent). */
  monthlyQuota: string | null;
}

/**
 * Emails of the last 24 h and of the billing month, from Resend's list of
 * sent emails (newest first, 100 a page; Resend keeps 30 days, a billing
 * month has up to 31: on its last day the first day's emails may already be
 * gone). Its monthly quota header, when present and not below the emails
 * already seen this month, is the month (it is what Resend counts: every
 * recipient, received emails too); the list then only needs the last 24 h.
 * Without it, the list is read back to the start of the month, `maxPages`
 * at most. Null when a page cannot be read.
 */
export async function countResendEmails(opts: {
  now: Date;
  fetchPage: (after: string) => Promise<ResendPage | null>;
  maxPages?: number;
}): Promise<{ d24h: number; month: number; source: EmailMonthSource } | null> {
  const since24 = opts.now.getTime() - DAY;
  const cycleStart = resendCycle(opts.now).start.getTime();
  const maxPages = opts.maxPages ?? RESEND_MAX_PAGES;
  let header: number | null = null;
  let d24h = 0;
  let inCycle = 0;
  let past24 = false;
  let pastCycle = false;
  let after = "";
  const trusted = () => header !== null && header >= inCycle;
  for (let page = 0; page < maxPages; page++) {
    const p = await opts.fetchPage(after);
    if (!p) return null;
    if (page === 0) header = parseQuotaHeader(p.monthlyQuota);
    for (const r of p.rows) {
      const t = parseResendDate(r.created_at);
      if (!Number.isFinite(t)) continue;
      if (t >= since24) d24h++;
      else past24 = true;
      if (t >= cycleStart) inCycle++;
      else pastCycle = true;
    }
    if (!p.hasMore || p.rows.length === 0) {
      past24 = pastCycle = true; // the whole list is read
      break;
    }
    if (past24 && (pastCycle || trusted())) break;
    after = p.rows[p.rows.length - 1].id;
  }
  if (header !== null && trusted()) return { d24h, month: header, source: "header" };
  return { d24h, month: inCycle, source: pastCycle ? "list" : "list_capped" };
}

/**
 * Resend's `created_at` ("2026-11-29 14:02:11.674981+00", or ISO) as epoch
 * ms; NaN when unreadable (never counted).
 */
export function parseResendDate(value: string | null | undefined): number {
  if (typeof value !== "string") return NaN;
  const iso = value.trim().replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00");
  return Date.parse(iso);
}

// ── The token ───────────────────────────────────────────────────────────────

/** Constant-time comparison; an unset or short secret lets nobody in. */
export function tokenMatches(presented: string | null | undefined, expected: string | null | undefined): boolean {
  if (typeof expected !== "string" || expected.length < MIN_TOKEN_LENGTH) return false;
  if (typeof presented !== "string") return false;
  const a = new TextEncoder().encode(presented);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

/** The token from `x-owner-token` or `Authorization: Bearer …`. Never from the URL (it would end up in logs). */
export function presentedToken(req: Request): string | null {
  const header = req.headers.get("x-owner-token");
  if (header) return header.trim();
  const auth = req.headers.get("authorization") ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return m ? m[1].trim() : null;
}

// ── The handler ─────────────────────────────────────────────────────────────

const text = (body: string, status: number, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", ...extra } });

/** True if the presented token matches any of the secrets; every one is compared, each in constant time. */
export function anyTokenMatches(
  presented: string | null | undefined,
  secrets: string | null | undefined | ReadonlyArray<string | null | undefined>,
): boolean {
  const list = Array.isArray(secrets) ? secrets : [secrets as string | null | undefined];
  let ok = false;
  for (const s of list) ok = tokenMatches(presented, s) || ok;
  return ok;
}

export function ownerStatsHandler(deps: {
  /** The owner's token, or several (owner + partner): each one gets the same answer. */
  token: () => string | null | undefined | ReadonlyArray<string | null | undefined>;
  load: (now: Date) => Promise<OwnerStatsInput>;
  now?: () => Date;
  cacheMs?: number;
}): (req: Request) => Promise<Response> {
  const clock = deps.now ?? (() => new Date());
  const cacheMs = deps.cacheMs ?? CACHE_MS;
  let cached: { at: number; body: string } | null = null;

  return async (req: Request) => {
    if (req.method !== "GET" && req.method !== "HEAD") return text("Method not allowed", 405, { Allow: "GET, HEAD" });
    // 404 for a missing, wrong or unset token: the endpoint does not say it exists.
    if (!anyTokenMatches(presentedToken(req), deps.token())) return text("Not found", 404);

    const now = clock();
    if (!cached || now.getTime() - cached.at >= cacheMs || now.getTime() < cached.at) {
      try {
        const stats = computeOwnerStats(await deps.load(now), now);
        cached = { at: now.getTime(), body: JSON.stringify(stats) };
      } catch (e) {
        console.error("owner-stats: load failed", (e as { message?: string })?.message ?? e);
        return text("Unavailable", 503);
      }
    }
    return new Response(req.method === "HEAD" ? null : cached.body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `private, max-age=${Math.round(cacheMs / 1000)}`,
        "X-Robots-Tag": "noindex",
      },
    });
  };
}
