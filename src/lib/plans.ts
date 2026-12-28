/**
 * Paid plans (docs/plans/paid-plans.md, P1, migration 160). Pure: no network.
 *
 * - The plan is on the band (`band_plans`, no row = Free).
 * - Limit values live in the database (`plan_limits`), never in code. A key
 *   with no value written, or NULL, is unlimited.
 * - Everything is switched off until `platform_switches.plans_enforced` is
 *   on. While it is off every band behaves as in the beta: no limits.
 * - The server enforces the limits (P2). The app only explains them, so when
 *   it knows nothing (offline, first launch) it never blocks.
 *
 * `resolvePlan` mirrors the SQL `bw_band_effective_plan`; both are checked
 * against `__fixtures__/planCases.json`.
 */

/** The numbers of bandwith.fun/pricing, for what the app says before the server's own are here (no amounts in that file). */
export { LIMITS as PUBLIC_LIMITS } from '../../site/src/content/limits';

export const PLAN_IDS = ['free', 'pro', 'bandleader'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export const LIMIT_KEYS = [
  'client_events_month',
  'admins',
  'storage_mb',
  'analytics_days',
  'branding',
  'bands_as_admin',
  // Track: the click the app makes on the right (0: not in the plan, as with branding).
  'click_track',
] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];

export type PlanSource = 'paddle' | 'apple' | 'google' | 'grant' | 'trial';
export type PlanStatus = 'active' | 'trialing' | 'past_due' | 'paused' | 'canceled' | 'ended';

/** A `band_plans` row, as far as the effective plan is concerned. */
export interface BandPlanRow {
  plan: string;
  source: string;
  status: string;
  trial_ends_at?: string | null;
  grant_until?: string | null;
  past_due_since?: string | null;
  /** Bandleader band whose payer is no longer its admin: covered until then (222). */
  covered_until?: string | null;
}

/**
 * Where the reader's own subscription stands (347): `active` renews, `cancelled` runs to `until`, `card_refused` keeps
 * the plan to `until`, `unpaid` is past that day while the web or the store may still charge the card, `paused` at the store,
 * `refunded` was given back and still runs on the web: it charges again on `renewsAt` unless it is canceled.
 */
export type BillingState = 'active' | 'cancelled' | 'card_refused' | 'unpaid' | 'paused' | 'refunded';
export type PaidSource = 'paddle' | 'apple' | 'google';
export interface PayerBilling {
  /** The subscription, to tell two of them apart. */
  id?: string | null;
  plan: 'pro' | 'bandleader';
  source: PaidSource;
  state: BillingState;
  until: string | null;
  renewsAt: string | null;
  /** False: the band has another plan now, and this one is paid all the same (244). */
  holds: boolean;
  /** Another admin pays the plan the band has, and it goes on: this one is one too many, to cancel and not to put right (347). */
  otherPays?: boolean;
  /** The band is on this one, and another admin's Pro is paid behind it: theirs takes the band when this one ends (347). */
  otherWaits?: boolean;
  /** Bought at the founding price, which can't be had again after this subscription (347). */
  foundingEnds?: boolean;
}

export interface Entitlements {
  /** `plans_enforced`: off = the beta, every limit unlimited. */
  enforced: boolean;
  plan: PlanId;
  /** Admins, and who pays whatever their role (347). Others: null. */
  source: PlanSource | null;
  status: PlanStatus | null;
  trialEndsAt: string | null;
  grantUntil: string | null;
  /** The caller pays for this band (sees the billing links). */
  isPayer: boolean;
  isAdmin: boolean;
  /** Per key: a number, or null = unlimited. A missing key is unlimited too. */
  limits: Record<string, number | null>;
  /** Counters the server keeps (storage, sends this month). */
  usage: Record<string, number>;
  /** `plans_checkout`: buy buttons allowed (admins only). */
  checkout: boolean;
  /** Admins, while the plans are off: the launch notice from `plan_settings`. */
  notice: Record<string, unknown> | null;
  /** Admins, until then: the day the plans start (313), "YYYY-MM-DD". */
  startsOn?: string | null;
  /** The reader's own subscription for this band, admin or not (347); null for everybody else. */
  billing?: PayerBilling | null;
  /** When the server stopped waiting for a payment the reader said they made for this band (347): it arrived, or it was put right by hand. */
  paymentSettledAt?: string | null;
  /** Admins, while the last payment for the band's plan has failed: the last day it stays on (347); null when nobody can say. */
  refusedUntil?: string | null;
}

const isPlan = (v: unknown): v is PlanId => typeof v === 'string' && (PLAN_IDS as readonly string[]).includes(v);
const time = (v: string | null | undefined): number | null => {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
};
const DAY_MS = 86_400_000;

/**
 * The plan a band actually has now. `graceDays` is `plan_settings.grace_days`
 * (null when not written: a past-due band then keeps its plan until the
 * provider ends the subscription).
 */
export function resolvePlan(row: BandPlanRow | null | undefined, now: Date, graceDays: number | null | undefined): PlanId {
  if (!row || !isPlan(row.plan) || row.plan === 'free') return 'free';
  const at = now.getTime();
  if (row.source === 'trial') {
    const end = time(row.trial_ends_at);
    return row.status === 'trialing' && end !== null && end > at ? row.plan : 'free';
  }
  if (row.source === 'grant') {
    if (row.status !== 'active') return 'free';
    const until = time(row.grant_until);
    return until === null || until > at ? row.plan : 'free';
  }
  const covered = time(row.covered_until);
  if (covered !== null && covered <= at) return 'free';
  if (row.status === 'active' || row.status === 'trialing') return row.plan;
  if (row.status === 'past_due') {
    const since = time(row.past_due_since);
    if (since === null || graceDays === null || graceDays === undefined) return row.plan;
    return since + graceDays * DAY_MS > at ? row.plan : 'free';
  }
  return 'free';
}

export const plansEnforced = (ent: Entitlements | null | undefined): boolean => !!ent?.enforced;

/** The limit for a key: a number, or null = unlimited (always null while switched off). */
export function limitFor(ent: Entitlements | null | undefined, key: LimitKey): number | null {
  if (!ent?.enforced) return null;
  const v = ent.limits[key];
  return typeof v === 'number' ? v : null;
}

/** Whether the app may make a click track for this band. Not known, or plans off: yes, as everywhere. */
export const clickTrackIn = (ent: Entitlements | null | undefined): boolean => limitFor(ent, 'click_track') !== 0;

/** Whether `add` more fit, with `used` already there. */
export function canUse(ent: Entitlements | null | undefined, key: LimitKey, used: number, add = 1): boolean {
  const limit = limitFor(ent, key);
  return limit === null || used + add <= limit;
}

/** Above the limit (after a downgrade): existing things stay, adding is refused. */
export function isOverLimit(ent: Entitlements | null | undefined, key: LimitKey, used: number): boolean {
  const limit = limitFor(ent, key);
  return limit !== null && used > limit;
}

const LIMIT_RE = /BW_PLAN_LIMIT:([a-z_]+)/;

/** The limit key in a server refusal (`BW_PLAN_LIMIT:<key>`, P2), or null. */
export function planLimitKey(error: { message?: string | null; hint?: string | null; details?: string | null } | null | undefined): LimitKey | null {
  if (!error) return null;
  for (const s of [error.message, error.details, error.hint]) {
    const m = typeof s === 'string' ? LIMIT_RE.exec(s) : null;
    if (m && (LIMIT_KEYS as readonly string[]).includes(m[1])) return m[1] as LimitKey;
  }
  return null;
}

// ------------------------------------------------------------- parsing --

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const SOURCES: readonly string[] = ['paddle', 'apple', 'google', 'grant', 'trial'];
const STATUSES: readonly string[] = ['active', 'trialing', 'past_due', 'paused', 'canceled', 'ended'];

/** An answer back in the shape of `bw_band_entitlements`: for the device's copy and the demo. Every field `parseEntitlements` reads. */
export const entitlementsRow = (e: Entitlements) => ({
  enforced: e.enforced,
  plan: e.plan,
  source: e.source,
  status: e.status,
  trial_ends_at: e.trialEndsAt,
  grant_until: e.grantUntil,
  is_payer: e.isPayer,
  is_admin: e.isAdmin,
  limits: e.limits,
  usage: e.usage,
  checkout: e.checkout,
  notice: e.notice,
  starts_on: e.startsOn ?? null,
  payment_settled_at: e.paymentSettledAt ?? null,
  billing: e.billing ? { id: e.billing.id ?? null, plan: e.billing.plan, source: e.billing.source, state: e.billing.state, until: e.billing.until, renews_at: e.billing.renewsAt, holds: e.billing.holds, other_pays: e.billing.otherPays === true, other_waits: e.billing.otherWaits === true, founding_ends: e.billing.foundingEnds === true } : null,
  refused_until: e.refusedUntil ?? null,
});

const PAID: readonly string[] = ['paddle', 'apple', 'google'];
const BILLING_STATES: readonly string[] = ['active', 'cancelled', 'card_refused', 'unpaid', 'paused', 'refunded'];
/** Bought with a card or in a store: not a trial, not offered. */
export const isPaidSource = (v: unknown): v is PaidSource => typeof v === 'string' && PAID.includes(v);

/** One subscription as `bw_payer_billing` and `bw_my_subscriptions` tell it (347), or null if unreadable. */
export function parseBilling(v: unknown): PayerBilling | null {
  if (!isObj(v) || (v.plan !== 'pro' && v.plan !== 'bandleader') || !isPaidSource(v.source)) return null;
  if (typeof v.state !== 'string' || !BILLING_STATES.includes(v.state)) return null;
  return { ...(str(v.id) ? { id: str(v.id) } : {}), plan: v.plan, source: v.source, state: v.state as BillingState, until: str(v.until), renewsAt: str(v.renews_at), holds: v.holds !== false, ...(v.other_pays === true ? { otherPays: true } : {}), ...(v.other_waits === true ? { otherWaits: true } : {}), ...(v.founding_ends === true ? { foundingEnds: true } : {}) };
}

/** The card was refused, in its days of grace or after them: the card is what to change, never a second purchase. */
export const cardRefused = (b: PayerBilling | null | undefined): boolean => b?.state === 'card_refused' || b?.state === 'unpaid';

/** One too many: another admin's goes on without it. Theirs holds the band, or waits behind this one that has stopped. */
export const oneTooMany = (b: PayerBilling | null | undefined): boolean =>
  !!b && b.state !== 'cancelled' && (!!b.otherPays || (!!b.otherWaits && b.plan === 'pro' && (cardRefused(b) || b.state === 'paused')));

/** What `bw_band_entitlements` returns, or null if unreadable. */
export function parseEntitlements(v: unknown): Entitlements | null {
  if (!isObj(v)) return null;
  const limits: Record<string, number | null> = {};
  if (isObj(v.limits)) {
    for (const [k, n] of Object.entries(v.limits)) if (n === null || (typeof n === 'number' && Number.isFinite(n))) limits[k] = n;
  }
  const usage: Record<string, number> = {};
  if (isObj(v.usage)) {
    for (const [k, n] of Object.entries(v.usage)) if (typeof n === 'number' && Number.isFinite(n)) usage[k] = n;
  }
  const source = str(v.source);
  const status = str(v.status);
  return {
    enforced: v.enforced === true,
    plan: isPlan(v.plan) ? v.plan : 'free',
    source: source && SOURCES.includes(source) ? (source as PlanSource) : null,
    status: status && STATUSES.includes(status) ? (status as PlanStatus) : null,
    trialEndsAt: str(v.trial_ends_at),
    grantUntil: str(v.grant_until),
    isPayer: v.is_payer === true,
    isAdmin: v.is_admin === true,
    limits,
    usage,
    checkout: v.checkout === true,
    notice: isObj(v.notice) ? v.notice : null,
    startsOn: str(v.starts_on),
    billing: parseBilling(v.billing),
    ...(str(v.refused_until) ? { refusedUntil: str(v.refused_until) } : {}),
    ...(str(v.payment_settled_at) ? { paymentSettledAt: str(v.payment_settled_at) } : {}),
  };
}

// ------------------------------------------------ local (demo) answer --

/** A `billing_accounts` row, as far as its state is concerned (demo). */
export interface BillingAccountRow {
  plan?: unknown;
  provider?: unknown;
  status?: unknown;
  current_period_end?: unknown;
  cancel_at?: unknown;
  past_due_since?: unknown;
  /** Given back: paid until here, and off. */
  refunded_until?: unknown;
}

/** 347 bw_billing_states for one row. The events that tell a subscription ended for a refused card are the server's: `ended` is over here. */
export function billingOf(a: BillingAccountRow | null | undefined, holds: boolean, now: Date, graceDays: number | null): PayerBilling | null {
  if (!a || (a.plan !== 'pro' && a.plan !== 'bandleader') || !isPaidSource(a.provider)) return null;
  const end = str(a.current_period_end);
  const cancel = str(a.cancel_at);
  const at = now.getTime();
  const base = { plan: a.plan, source: a.provider, until: null, renewsAt: null, holds } as const;
  if (a.status === 'paused') return { ...base, state: 'paused' };
  if (a.status === 'past_due') {
    const since = time(str(a.past_due_since)) ?? at;
    const lasts = [
      graceDays === null ? null : since + graceDays * DAY_MS,
      cancel ? Date.parse(cancel) + DAY_MS : null,
      end ? Date.parse(end) + Math.max(graceDays ?? 0, 1) * DAY_MS : null,
    ].filter((v): v is number => v !== null);
    const last = lasts.length ? Math.min(...lasts) : null;
    const until = last === null ? null : new Date(last).toISOString();
    // Canceled while the card was refused: it runs to that day and is over, no card to update.
    if (last === null || last > at) return { ...base, state: cancel ? 'cancelled' : 'card_refused', until };
    return !cancel && since > at - 60 * DAY_MS ? { ...base, state: 'unpaid', until } : null;
  }
  // Given back and never canceled: it charges again, until its next charge is a week overdue.
  if (a.status === 'ended' && a.refunded_until && !cancel && end && Date.parse(end) + 7 * DAY_MS > at) return { ...base, state: 'refunded', renewsAt: end };
  if (a.status !== 'active' && a.status !== 'trialing') return null;
  if (cancel) return Date.parse(cancel) + DAY_MS > at ? { ...base, state: 'cancelled', until: cancel } : null;
  return { ...base, state: 'active', renewsAt: end };
}

export interface LocalPlanInput {
  switches: { key: string; enabled: boolean }[];
  planLimits: { plan: string; key: string; value: number | null }[];
  settings: { key: string; value: unknown }[];
  bandPlan: BandPlanRow | null;
  payerUserId: string | null;
  /** The reader's own subscription for this band (347). */
  billing?: PayerBilling | null;
  userId: string;
  isMember: boolean;
  isAdmin: boolean;
  now: Date;
}

/** 313 bw_plans_start_on: the launch day of the founding rules, while it has not come. */
function launchDay(rules: unknown, now: Date): string | null {
  const day = isObj(rules) ? rules.launch_date : null;
  return typeof day === 'string' && Date.parse(`${day}T00:00:00`) > now.getTime() ? day : null;
}

/** `bw_band_entitlements` computed from local rows (demo mode), same rules as the SQL. */
export function computeEntitlements(input: LocalPlanInput): Entitlements | null {
  if (!input.isMember) return null;
  const sw = (key: string) => input.switches.some((s) => s.key === key && s.enabled === true);
  const setting = (key: string) => input.settings.find((s) => s.key === key)?.value;
  const grace = setting('grace_days');
  const plan = resolvePlan(input.bandPlan, input.now, typeof grace === 'number' ? grace : null);
  const enforced = sw('plans_enforced');
  const limits: Record<string, number | null> = {};
  for (const l of input.planLimits) if (l.plan === plan) limits[l.key] = l.value;
  const admin = input.isAdmin;
  const row = input.bandPlan;
  const payer = !!input.payerUserId && input.payerUserId === input.userId;
  const notice = setting('launch_notice');
  return {
    enforced,
    plan,
    source: (admin || payer) && row && SOURCES.includes(row.source) ? (row.source as PlanSource) : null,
    status: (admin || payer) && row && STATUSES.includes(row.status) ? (row.status as PlanStatus) : null,
    trialEndsAt: admin ? row?.trial_ends_at ?? null : null,
    grantUntil: admin ? row?.grant_until ?? null : null,
    isPayer: payer,
    isAdmin: admin,
    limits,
    usage: {},
    checkout: admin && sw('plans_checkout'),
    notice: admin && !enforced && isObj(notice) ? notice : null,
    startsOn: admin && !enforced ? launchDay(setting('founding_rules'), input.now) : null,
    billing: input.billing ?? null,
  };
}
