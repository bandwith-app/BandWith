/**
 * Bandleader (paid plans L5, plan §0.2, migration 222): one person's plan that
 * gives Pro to the bands that person runs as an admin, up to a cap.
 *
 * The server decides everything (`bw_bandleader_offer`): which bands the
 * caller runs, which need Pro, who pays for each and until when. It is offered
 * only to an admin of at least two bands, and the app compares with the real
 * need first: when only one band needs Pro, Pro on that band costs less.
 * No prices here; buying comes with checkout (L7).
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { answerWithin, askTwice } from '@/lib/askTwice';
import { t } from '@/lib/i18n';
import { longDate, offerDate } from '@/lib/planText';
import { PLAN_IDS, type PlanId } from '@/lib/plans';

export interface BandleaderBand {
  bandId: string;
  name: string;
  /** The band's plan now. */
  plan: PlanId;
  /** Who pays now: the caller, another admin, BandWith (a grant); null on Free or a trial. */
  paidBy: 'me' | 'other' | 'bandwith' | null;
  /** Covered by the caller's own live Bandleader plan. */
  covered: boolean;
  /** The caller is no longer its admin: covered until then. */
  coveredUntil: string | null;
  /** Paid by another admin: the day that subscription ends (it can join then). */
  otherEndsAt: string | null;
  grantUntil: string | null;
  /** 12-20 #174 (280): its founding months, which a Bandleader at the founding price takes from the first payment. */
  foundingUntil?: string | null;
  /** It pays or trials now, or a Free limit is reached. */
  needsPro: boolean;
}

export interface BandleaderOffer {
  /** Admin of at least two bands. */
  eligible: boolean;
  /** `plan_settings.bandleader_band_cap`, or null when not written. */
  cap: number | null;
  /** The caller's live Bandleader plan, or null. */
  account: { status: string; currentPeriodEnd: string | null; cancelAt: string | null } | null;
  bands: BandleaderBand[];
  /** The server could not answer, twice: nothing is known, and the screen offers to try again. */
  failed?: true;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null);
const PAYERS = ['me', 'other', 'bandwith'] as const;

export function parseBandleaderOffer(v: unknown): BandleaderOffer | null {
  if (!isObj(v)) return null;
  const bands: BandleaderBand[] = [];
  for (const b of Array.isArray(v.bands) ? v.bands : []) {
    if (!isObj(b) || !str(b.band_id)) continue;
    const plan = str(b.plan);
    const paid = str(b.paid_by);
    bands.push({
      bandId: str(b.band_id)!,
      name: str(b.name) ?? '',
      plan: plan && (PLAN_IDS as readonly string[]).includes(plan) ? (plan as PlanId) : 'free',
      paidBy: paid && (PAYERS as readonly string[]).includes(paid) ? (paid as BandleaderBand['paidBy']) : null,
      covered: b.covered === true,
      coveredUntil: str(b.covered_until),
      otherEndsAt: str(b.other_ends_at),
      grantUntil: str(b.grant_until),
      foundingUntil: str(b.founding_until),
      needsPro: b.needs_pro === true,
    });
  }
  const acct = isObj(v.account) && str(v.account.status) ? v.account : null;
  return {
    eligible: v.eligible === true,
    cap: typeof v.cap === 'number' && Number.isInteger(v.cap) && v.cap >= 1 ? v.cap : null,
    account: acct ? { status: str(acct.status)!, currentPeriodEnd: str(acct.current_period_end), cancelAt: str(acct.cancel_at) } : null,
    bands,
  };
}

/**
 * The reader's Bandleader takes the bands on free months when those end: true when it is
 * still running then and has room for every one of them (which goes first is the server's).
 */
export function bandleaderTakesOver(offer: BandleaderOffer | null | undefined, grantUntil: string | null | undefined): boolean {
  if (!offer?.account || !offer.cap || !grantUntil) return false;
  if (offer.account.cancelAt && !(Date.parse(offer.account.cancelAt) > Date.parse(grantUntil))) return false;
  const waiting = offer.bands.filter((b) => !b.covered && b.paidBy === 'bandwith' && b.grantUntil).length;
  return offer.bands.filter((b) => b.covered).length + waiting <= offer.cap;
}

export type BandleaderAdvice = { kind: 'payer' | 'pro_cheaper' | 'bandleader' | 'none'; text: string };

/** What to tell the caller before paying, or null when Bandleader is not offered. */
export function bandleaderAdvice(offer: BandleaderOffer | null | undefined): BandleaderAdvice | null {
  if (!offer?.eligible) return null;
  if (offer.account) {
    const covered = offer.bands.filter((b) => b.covered).length;
    return {
      kind: 'payer',
      text: offer.cap
        ? t('Your Bandleader plan covers {count} of {cap} bands.', { count: covered, cap: offer.cap })
        : covered === 1
          ? t('Your Bandleader plan covers {count} band.', { count: 1 })
          : t('Your Bandleader plan covers {count} bands.', { count: covered }),
    };
  }
  const need = offer.bands.filter((b) => b.needsPro);
  if (need.length === 0) return { kind: 'none', text: t('None of your bands needs Pro right now. Free has everything you need to play.') };
  if (need.length === 1) {
    return { kind: 'pro_cheaper', text: t('Only {band} needs Pro right now. Pro on that band costs less than Bandleader.', { band: need[0].name }) };
  }
  return {
    kind: 'bandleader',
    text: offer.cap
      ? t('{count} of your bands need Pro. Bandleader gives Pro to up to {cap} bands you run, with one payment.', { count: need.length, cap: offer.cap })
      : t('{count} of your bands need Pro. Bandleader gives Pro to the bands you run, with one payment.', { count: need.length }),
  };
}

/**
 * From Pro on one band to Bandleader (`pro_running`): Pro is canceled first, and Bandleader can be chosen from that
 * moment (311 reads the cancel, not the end). `founder`: the reader's founding price, which goes when that Pro ends.
 */
export const bandleaderSteps = (founder: boolean): string[] => [
  t('Cancel Pro where you manage it. It stays on until the end of the period you paid.'),
  founder
    ? t('Then choose Bandleader here, before Pro ends: your founding price stays.')
    : t('Then choose Bandleader here. It covers this band when Pro ends.'),
];

/** One line under a band's name. */
export function bandleaderBandLine(b: BandleaderBand, _now: Date): string {
  if (b.coveredUntil) return t('Covered until {date}: you’re no longer its admin.', { date: longDate(b.coveredUntil) });
  if (b.covered) return t('Covered by your Bandleader plan.');
  if (b.paidBy === 'other') {
    return b.otherEndsAt
      ? t('On {plan}, paid by another admin. It can join Bandleader on {date}.', { plan: planWord(b.plan), date: longDate(b.otherEndsAt) })
      : t('On {plan}, paid by another admin.', { plan: planWord(b.plan) });
  }
  if (b.paidBy === 'me') return t('On Pro, paid by you. Bandleader covers it once that plan ends.');
  if (b.paidBy === 'bandwith' && b.foundingUntil) {
    return t('Founding months until {date}. Bandleader covers it from the first payment, and they end then.', { date: offerDate(b.foundingUntil) });
  }
  if (b.paidBy === 'bandwith') return b.grantUntil ? t('Offered by BandWith until {date}.', { date: offerDate(b.grantUntil) }) : t('Offered by BandWith.');
  if (b.plan !== 'free') return t('On a Pro trial.');
  return b.needsPro ? t('On Free, at a Free limit.') : t('On Free.');
}

const planWord = (p: PlanId) => (p === 'bandleader' ? 'Bandleader' : p === 'pro' ? 'Pro' : 'Free');

const FAILED: BandleaderOffer = { eligible: false, cap: null, account: null, bands: [], failed: true };

/** The caller's offer, null when there is none, `failed` when the server could not answer. */
export async function fetchBandleaderOffer(): Promise<BandleaderOffer | null> {
  try {
    const { data, error } = await supabase.rpc('bw_bandleader_offer');
    return error ? FAILED : parseBandleaderOffer(data);
  } catch {
    return FAILED;
  }
}

/** The offer, asked again when `key` changes: undefined until the server answers, null when off or none. */
export function useBandleaderOffer(enabled: boolean, key: unknown = null): BandleaderOffer | null | undefined {
  const [got, setGot] = useState<{ key: unknown; offer: BandleaderOffer | null } | null>(null);
  useEffect(() => {
    let alive = true;
    if (!enabled) return;
    void askTwice(() => answerWithin<BandleaderOffer | null>(fetchBandleaderOffer(), FAILED), (o) => !!o?.failed && alive).then((offer) => alive && setGot({ key, offer }));
    return () => {
      alive = false;
    };
  }, [enabled, key]);
  if (!enabled) return null;
  return got && got.key === key ? got.offer : undefined;
}
