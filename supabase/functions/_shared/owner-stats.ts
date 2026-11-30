// The owner's home-screen counter (owner-stats edge function): the rules,
// kept apart from the database reads so the app's tests load them as they
// are (src/lib/__tests__/ownerStats.test.ts). No imports.
//
// What goes out is aggregate counts only: no names, emails or ids (the one
// exception: the names of bands at risk). App errors go out as counts with
// the screen and version hit most, never a message or a stack.
// Days and weeks are New York days (the owner lives there); weeks start on
// Monday. Test bands and test accounts never count (testAccountIds).

export const OWNER_STATS_TZ = "America/New_York";

/** Our own test bands (docs/flags.md). Real bands, Mirage Music included, count. */
export const TEST_BAND_NAMES: readonly string[] = ["gb admin band", "velvet static", "gli sprucidi"];

/** Free-plan limits the widget warns about. */
export const LIMITS = {
  /** Resend free plan: 100 emails a day (counted over the last 24 h). */
  emails24h: 100,
  /** Supabase egress on the free plan runs out at about 85 monthly active users. */
  mau30d: 85,
} as const;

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
  return typeof name === "string" && TEST_BAND_NAMES.includes(norm(name));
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
  /** Band events dated from this week's Monday to today. */
  weekGigs: { id: string; band_id: string | null; event_date: string; event_type: string | null; status: string | null }[];
  /** Events someone holds a Live pack for (live_pack_status, 170). */
  livePackEventIds: string[];
  /** bw_capacity_status() (128). */
  capacity: { cap: number | null; taken: number | null; state: string | null } | null;
  /** Waitlist entries not invited yet. */
  waitlist: number | null;
  /** Emails Resend sent in the last 24 h. */
  emails24h: number | null;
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
}

export interface OwnerStats {
  v: 1;
  generated_at: string;
  tz: string;
  today: string;
  signups: SignupCounts;
  bands: Counts;
  active_bands_7d: number;
  /** Sign-ups of the last 7 days in a real band with a first event within 48 h. */
  activation_48h: { activated: number; signups: number };
  /** Real bands older than 14 days with no activity for 14 days: the count, and their names (bands only, never people). */
  at_risk: { count: number | null; names: string[] };
  /** The last 7 days' sign-ups by language and by platform. */
  sources_7d: { languages: Record<string, number>; platforms: Record<string, number> };
  /** Live invitations of real bands not answered yet. */
  invites_pending: number | null;
  beta: { taken: number | null; cap: number | null; state: string | null; waitlist: number | null };
  live_week: { total: number; rehearsals: number; gigs: number; since: string };
  limits: {
    level: Level;
    email_24h: { used: number | null; limit: number; level: Level };
    mau_30d: { used: number | null; limit: number; level: Level };
  };
  excluded: { bands: number; accounts: number };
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
}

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
  const realBand = (id: string | null | undefined) => !!id && !testBandIds.has(id);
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
  const invitesPending = input.errors.includes("invites")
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
  const bandsOk = !input.errors.includes("bands");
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
      e.event_date >= weekStart &&
      e.event_date <= today &&
      (e.event_type ?? "gig") !== "rehearsal" &&
      !CANCELLED.has((e.status ?? "").toLowerCase()),
  ).length;

  const emailLevel = limitLevel(input.emails24h, LIMITS.emails24h);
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
    bands: counts(newBands, now, today),
    active_bands_7d: active.size,
    activation_48h: { activated, signups: signupAccounts.length },
    at_risk: activitySourcesOk ? { count: atRisk.length, names: atRisk.slice(0, 30) } : { count: null, names: [] },
    sources_7d: { languages, platforms },
    invites_pending: invitesPending,
    beta: {
      taken: input.capacity?.taken ?? null,
      cap: input.capacity?.cap ?? null,
      state: input.capacity?.state ?? null,
      waitlist: input.waitlist,
    },
    live_week: { total: rehearsals + gigs, rehearsals, gigs, since: weekStart },
    limits: {
      level: worstLevel([emailLevel, mauLevel]),
      email_24h: { used: input.emails24h, limit: LIMITS.emails24h, level: emailLevel },
      mau_30d: { used: mauUsed, limit: LIMITS.mau30d, level: mauLevel },
    },
    excluded: { bands: testBandIds.size, accounts: excludedAccounts.size },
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
  };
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

export function ownerStatsHandler(deps: {
  token: () => string | null | undefined;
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
    if (!tokenMatches(presentedToken(req), deps.token())) return text("Not found", 404);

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
