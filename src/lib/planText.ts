/**
 * Words for the band's plan (Settings → Plan, the launch notice). Pure: the
 * plan comes from `usePlan` (bw_band_entitlements). Members see the plan
 * only; the app never writes a price (Paddle and the stores show it).
 */
import { APP_URL } from '@/lib/appUrl';
import { dateName, getLocale, intlLocale, t, type Locale } from '@/lib/i18n';
import { cardRefused, isPaidSource, limitFor, oneTooMany, PUBLIC_LIMITS as LIMITS, type Entitlements, type LimitKey, type PayerBilling } from '@/lib/plans';

/** The web page with the plans and the checkout (P6). Never linked from iOS. */
export const PLAN_SITE_URL = `${APP_URL}/plans`;

/** Product names stay English. While the plans are off every band is on Free. */
export function planName(ent: Entitlements | null | undefined): string {
  if (!ent?.enforced) return 'Free';
  return ent.plan === 'pro' ? 'Pro' : ent.plan === 'bandleader' ? 'Bandleader' : 'Free';
}

/**
 * The Upgrade call on the plan card (the top of the Account hub and of App
 * settings): an admin of a Free band, once the plans are on. Members never
 * see it; with the plans off every band is "Free for now" and nothing is sold.
 */
/**
 * The 1st of a month as a date in a sentence ("opens on {date}"). French
 * writes "1er décembre" and Italian "1° dicembre"; Intl gives "1 décembre" /
 * "1 dicembre", which read wrong (owner 12-13). Other languages: Intl.
 */
export function firstOfMonthLabel(d: Date, locale: Locale): string {
  const month = new Intl.DateTimeFormat(intlLocale(locale), { month: 'long' }).format(d);
  if (locale === 'fr') return `1er ${month}`;
  if (locale === 'it') return `1° ${month}`;
  return new Intl.DateTimeFormat(intlLocale(locale), { month: 'long', day: 'numeric' }).format(d);
}

export function planUpgradeShown(ent: Entitlements | null | undefined): boolean {
  return !!ent?.enforced && ent.isAdmin && ent.plan === 'free' && !mustNotBuy(ent);
}

/** Their own subscription is there, refused or paused: it goes on again, a second one is never the way (walk 12-28, G5). */
export function mustNotBuy(ent: Entitlements | null | undefined): boolean {
  return cardRefused(ent?.billing) || ent?.billing?.state === 'paused' || ent?.billing?.state === 'refunded';
}

const DAY_MS = 86_400_000;
/** A day alone ("2027-01-01") is that day everywhere: `new Date` reads it as midnight UTC, the evening before in New York. */
const dayOrTime = (iso: string): Date => new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00` : iso);
export const longDate = (iso: string): string => {
  const d = dayOrTime(iso);
  const s = dateName(d, { day: 'numeric', month: 'long', year: 'numeric' });
  // "1° gennaio 2027", "1er janvier 2027": as firstOfMonthLabel.
  const first = d.getDate() === 1 ? { it: '1°', fr: '1er' }[getLocale() as string] : undefined;
  return first ? s.replace(/^1(?= )/, first) : s;
};

/** What BandWith offers ends on one day for everyone, the New York one (313): in Rome too it reads "until March 31". */
const newYorkDay = (ms: number): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);
export const offerDate = (iso: string): string => longDate(newYorkDay(Date.parse(iso)));

/**
 * From January 1 a band on free months without the founding price (313) has nothing to
 * buy until they end: this says from when. `then`: what happens that day: it chooses a
 * plan ('plan'), or Pro when Bandleader is on sale now ('pro'), or the reader's own
 * Bandleader takes it ('bandleader'). Null when it can choose now, or has no end.
 */
export function chooseFrom(ent: Entitlements | null | undefined, founder: boolean | undefined, now: Date, then: 'plan' | 'pro' | 'bandleader' = 'plan'): string | null {
  if (!ent?.enforced || !ent.isAdmin || ent.source !== 'grant' || ent.status !== 'active' || !ent.grantUntil || founder !== false) return null;
  const until = Date.parse(ent.grantUntil);
  if (!(until > now.getTime())) return null;
  const date = longDate(newYorkDay(until + 1000));
  if (then === 'bandleader') return t('Your Bandleader plan covers this band from {date}.', { date });
  return then === 'pro' ? t('You can choose Pro for this band from {date}.', { date }) : t('You can choose a plan from {date}.', { date });
}

/** One line under the plan's name. */
export function planLine(ent: Entitlements | null | undefined, now: Date): string {
  if (!ent) return t('Checking your band’s plan…');
  // 347: who pays reads their own subscription, admin or not: until when, when it renews, what a refused card costs.
  const own = ent.enforced && ent.billing?.holds ? (tooManyLine(ent.billing) ?? payerLine(ent.billing)) : null;
  if (own) return own;
  // UX audit 12-15 E-3: who pays is told so even if no longer an admin (they manage it, see PlanSection).
  if (!ent.isAdmin && ent.isPayer && ent.plan !== 'free') {
    return ent.plan === 'bandleader' ? t('Covered by your Bandleader plan.') : t('Paid by you.');
  }
  // W-5: a member never pays for the band; "Free for now" read like a bill coming.
  if (!ent.isAdmin) return t('Your band is on {plan}. Your admin manages the plan; you never pay for the band.', { plan: planName(ent) });
  if (!ent.enforced) return t('Free for now: every tool, as your role allows.');
  if (ent.plan === 'free') return t('Everything you need to play, with a few limits.');
  if (ent.source === 'trial' && ent.trialEndsAt) {
    const days = Math.max(1, Math.ceil((Date.parse(ent.trialEndsAt) - now.getTime()) / DAY_MS));
    return days === 1 ? t('Trial: 1 day left.') : t('Trial: {count} days left.', { count: days });
  }
  if (ent.source === 'grant') {
    return ent.grantUntil ? t('Offered by BandWith until {date}.', { date: offerDate(ent.grantUntil) }) : t('Offered by BandWith.');
  }
  if (ent.status === 'past_due' && !ent.isPayer) return t('Paid by another admin of the band. Their last payment didn’t go through.');
  if (ent.status === 'past_due') return t('The last payment didn’t go through. Update the card to keep {plan}.', { plan: planName(ent) });
  if (ent.plan === 'bandleader') return ent.isPayer ? t('Covered by your Bandleader plan.') : t('Covered by another admin’s Bandleader plan.');
  return ent.isPayer ? t('Paid by you.') : t('Paid by another admin of the band.');
}

const paidName = (p: 'pro' | 'bandleader'): string => (p === 'bandleader' ? 'Bandleader' : 'Pro');

/** The payer's own line (347), null when there is no more to say than before. */
function payerLine(b: PayerBilling): string | null {
  const plan = paidName(b.plan);
  switch (b.state) {
    case 'cancelled':
      if (!b.until) return null;
      if (b.otherWaits) return t('Canceled. {plan} until {date}, then another admin’s Pro goes on for this band.', { plan, date: longDate(b.until) });
      return [t('Canceled. {plan} until {date}, then Free: nothing is deleted.', { plan, date: longDate(b.until) }), b.foundingEnds && t('The founding price ends that day too.')].filter(Boolean).join(' ');
    case 'card_refused':
      if (b.foundingEnds) {
        return b.until
          ? t('The last payment didn’t go through. Update the card by {date} to keep {plan} and your founding price.', { plan, date: longDate(b.until) })
          : t('The last payment didn’t go through. Update the card to keep {plan} and your founding price.', { plan });
      }
      return b.until
        ? t('The last payment didn’t go through. Update the card by {date} to keep {plan}.', { plan, date: longDate(b.until) })
        : t('The last payment didn’t go through. Update the card to keep {plan}.', { plan });
    case 'unpaid':
      return t('The last payment didn’t go through, so {plan} is off. Update the card to turn it back on.', { plan });
    case 'paused':
      return t('Your subscription is paused. Resume it to turn {plan} back on.', { plan });
    case 'refunded':
      return b.renewsAt
        ? t('Your {plan} payment was refunded, but the subscription still runs and renews on {date}. Cancel it so you aren’t charged again.', { plan, date: longDate(b.renewsAt) })
        : t('Your {plan} payment was refunded, but the subscription still runs. Cancel it so you aren’t charged again.', { plan });
    case 'active':
      if (!b.renewsAt) return null;
      return b.plan === 'bandleader'
        ? t('Covered by your Bandleader plan. Renews on {date}.', { date: longDate(b.renewsAt) })
        : t('Paid by you. Renews on {date}.', { date: longDate(b.renewsAt) });
  }
}

/** Another admin's plan is there for the band: the reader's own is one too many. Never "update the card" (347). */
function tooManyLine(b: PayerBilling): string | null {
  if (!oneTooMany(b)) return null;
  const plan = paidName(b.plan);
  if (cardRefused(b)) return t('Another admin pays for this band now, and the last payment for your own {plan} didn’t go through. Cancel yours: if your card works again, you both pay.', { plan });
  if (b.state === 'paused') return t('Another admin pays for this band now, and your own {plan} is paused. Cancel yours: when it starts again, you both pay.', { plan });
  if (b.state !== 'active') return null;
  return b.renewsAt
    ? t('The band needs only one, and the other admin’s is in use. Cancel yours, or it renews on {date}.', { date: longDate(b.renewsAt) })
    : t('The band needs only one, and the other admin’s is in use. Cancel yours.');
}

/** One subscription of the reader, away from its band's page. */
export const subscriptionLine = (b: PayerBilling): string =>
  tooManyLine(b) ?? (b.state === 'active' && b.renewsAt ? t('Renews on {date}.', { date: longDate(b.renewsAt) }) : (payerLine(b) ?? t('Paid by you.')));

/** The reader pays a plan of their own while the band is on another one (244), or another admin does behind theirs: said, or it renews unseen. */
export function ownPlanLine(ent: Entitlements | null | undefined): string | null {
  const b = ent?.enforced ? ent.billing : null;
  if (b?.holds && b.state === 'active' && b.otherWaits) return t('Another admin also pays for Pro on this band. Yours is in use and theirs isn’t needed: ask them to cancel it, in Plan.');
  if (!b || b.holds) return null;
  const plan = paidName(b.plan);
  if (b.state === 'cancelled') return b.until ? t('Your own {plan} is canceled. It ends on {date}.', { plan, date: longDate(b.until) }) : null;
  if (b.state === 'active') {
    const extra = tooManyLine(b);
    if (extra) return `${t('You also pay for {plan} yourself.', { plan })} ${extra}`;
    const also = b.renewsAt ? t('You also pay for {plan} yourself. It renews on {date}.', { plan, date: longDate(b.renewsAt) }) : t('You also pay for {plan} yourself.', { plan });
    // Another admin's holds the band and is canceled, or its card was refused.
    return ent && ent.plan !== 'free' && isPaidSource(ent.source) && !ent.isPayer ? `${also} ${t('It takes over when the other admin’s plan ends.')}` : also;
  }
  const extra = tooManyLine(b);
  if (extra) return extra;
  // The band has its plan all the same (its free months, another plan): nothing is off, only theirs doesn't go on.
  if (ent && ent.plan !== 'free') {
    if (cardRefused(b)) return t('The last payment for your own {plan} didn’t go through. Update the card and it goes on by itself.', { plan });
    if (b.state === 'paused') return t('Your own {plan} subscription is paused.', { plan });
  }
  return payerLine(b);
}

export interface PlanUsageRow {
  key: LimitKey;
  label: string;
  value: string;
  /** 0–1, for the meter. */
  fill: number;
  over: boolean;
}

/** The counted limits, in this order, for the meters. */
const METERED: { key: LimitKey; label: () => string; unit?: 'mb' }[] = [
  { key: 'client_events_month', label: () => t('Client events this month') },
  { key: 'admins', label: () => t('Admins') },
  { key: 'storage_mb', label: () => t('Storage'), unit: 'mb' },
];

/**
 * Storage in the units of the pricing page (1 GB, 10 GB): GB from a 1 GB
 * room up, one decimal at most, in the reader's number format; MB below.
 */
export function storageAmounts(usedMb: number, limitMb: number): { used: string; limit: string; unit: 'MB' | 'GB' } {
  if (limitMb < 1024) return { used: String(usedMb), limit: String(limitMb), unit: 'MB' };
  const gb = (mb: number) => new Intl.NumberFormat(intlLocale(), { maximumFractionDigits: 1 }).format(Math.round((mb / 1024) * 10) / 10);
  return { used: gb(usedMb), limit: gb(limitMb), unit: 'GB' };
}

/** Meters for admins while the plans are on: only limits with a number. */
export function planUsageRows(ent: Entitlements | null | undefined): PlanUsageRow[] {
  if (!ent?.enforced || !ent.isAdmin) return [];
  const rows: PlanUsageRow[] = [];
  for (const m of METERED) {
    const limit = ent.limits[m.key];
    if (typeof limit !== 'number') continue;
    const used = ent.usage[m.key] ?? 0;
    const vars = { used, limit };
    rows.push({
      key: m.key,
      label: m.label(),
      value: m.unit === 'mb' ? storageText(used, limit) : t('{used} of {limit}', vars),
      fill: limit > 0 ? Math.min(1, used / limit) : 1,
      over: used > limit,
    });
  }
  return rows;
}

function storageText(usedMb: number, limitMb: number): string {
  const s = storageAmounts(usedMb, limitMb);
  return s.unit === 'GB' ? t('{used} of {limit} GB', s) : t('{used} of {limit} MB', s);
}

/**
 * What a plan gives, under its name where it is bought (App Store 3.1.2(c)).
 * `bw_band_entitlements` answers with the band's current plan only, so Pro's
 * numbers are the public ones of bandwith.fun/pricing (no amounts in that
 * file), and they show only once the server has the limits it enforces
 * (`plan_limits`) and, for Bandleader, the number of bands
 * (`BandleaderOffer.cap`). Until then: the same in words, no numbers.
 */
export function planIncludes(plan: 'pro' | 'bandleader', ent: Entitlements | null | undefined, bands?: number | null): string {
  return includesText(plan, typeof ent?.limits.admins === 'number' && typeof ent.limits.storage_mb === 'number', bands);
}

/** The same before the plans start: nothing is sold yet, so these are the numbers of the pricing page. */
export const planWillInclude = (plan: 'pro' | 'bandleader'): string => includesText(plan, true, LIMITS.bandleaderBands);

/** What Free will be limited to, before the plans start: the numbers of the pricing page, one a row so none needs a plural, and what only Pro has. */
export function freeLimitRows(): { label: string; value: string }[] {
  const n = (v: number) => new Intl.NumberFormat(intlLocale()).format(v);
  const { free } = LIMITS;
  return [
    { label: t('Client events a month'), value: n(free.clientEvents) },
    { label: t('Admins'), value: n(free.admins) },
    { label: t('Storage'), value: t('{storage} GB', { storage: n(Number.parseInt(free.storage, 10)) }) },
    { label: t('Money charts'), value: t('Last {days} days', { days: free.chartDays }) },
    { label: t('Free bands you can run as admin'), value: n(free.bandsAsAdmin) },
    { label: t('Click apart from the backing track'), value: t('With Pro') },
  ];
}

function includesText(plan: 'pro' | 'bandleader', written: boolean, bands?: number | null): string {
  const room = { admins: LIMITS.pro.admins, storage: Number.parseInt(LIMITS.pro.storage, 10) };
  if (plan === 'pro') {
    return written
      ? t('Everything in Free, plus unlimited client events, up to {admins} admins and {storage} GB of storage, and the click apart from the backing track.', room)
      : t('Everything in Free, plus more room for client events, admins and storage, and the click apart from the backing track.');
  }
  return written && bands
    ? t('Pro on up to {bands} bands you run: unlimited client events, up to {admins} admins and {storage} GB of storage for each, and the click apart from the backing track.', { ...room, bands })
    : t('Pro on the bands you run, with one payment: more room for client events, admins and storage, and the click apart from the backing track.');
}

export interface PlanNotice {
  date: string;
}

/** The launch notice (§5.3): admins only, while the plans are off, with a date. */
export function planNotice(ent: Entitlements | null | undefined): PlanNotice | null {
  if (!ent || ent.enforced || !ent.isAdmin || !ent.notice) return null;
  const date = ent.notice.date;
  return typeof date === 'string' && !Number.isNaN(Date.parse(date)) ? { date } : null;
}

export const noticeDate = (n: PlanNotice): string => longDate(n.date);

/**
 * Settings → Plan before the plans start (owner, Dec 23): the start date, for every
 * admin until anyone can buy. A test band's too, whose plans are already on: there the
 * buy buttons and the date show together. Its own field (313), apart from the notice
 * on Home; that notice's date if only that one is written.
 */
export function planStart(ent: Entitlements | null | undefined, now = new Date()): PlanNotice | null {
  if (!ent?.isAdmin || ent.checkout) return null;
  if (!ent.startsOn || Number.isNaN(Date.parse(ent.startsOn))) return planNotice(ent);
  // The device's copy may be older than the start: a day already here is not announced.
  return ent.startsOn > newYorkDay(now.getTime()) ? { date: ent.startsOn } : null;
}

// ------------------------------------------------------------ branding --

/** "Made with BandWith" on quote and setlist PDFs: plans on and `branding` = 0 (§4.3). */
export function madeWithMark(ent: Entitlements | null | undefined): boolean {
  return !!ent?.enforced && limitFor(ent, 'branding') === 0;
}

/**
 * The contract PDF's "Generated with BandWith" line, there since before the
 * plans: kept while they are off, dropped once the band's plan includes branding.
 */
export function bandWithFooter(ent: Entitlements | null | undefined): boolean {
  return !ent?.enforced || madeWithMark(ent);
}
