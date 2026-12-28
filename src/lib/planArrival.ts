/**
 * From "payment received" to "the plan is on" (walk 12-28, N1). The plan comes from the provider's webhook,
 * a moment after the payment and sometimes minutes: until then the app says so and sells nothing for that band,
 * also after the person leaves the screen or closes the app, and keeps asking.
 *
 * The server knows too (`bw_payment_sent`, 347): it refuses a second purchase, on any device, for a day (one Paddle
 * confirmed, until it arrives), and tells the owner when the plan is late. A server from before 347 doesn't: this side holds alone.
 */
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';
import { onAppResume } from '@/lib/appResume';
import { showAppToast } from '@/lib/appToast';
import { fetchCheckoutOffer, type PaidPlan } from '@/lib/checkout';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { isPaidSource, parseBilling, type Entitlements } from '@/lib/plans';
import { invalidatePlan, planAccount } from '@/lib/usePlan';

const PREFIX = 'bw-paid:';
const DAY_MS = 86_400_000;
/** Pauses between two looks: close at first, then every half minute, about ten minutes in all. */
export const LOOKS_MS: readonly number[] = [0, 3_000, 5_000, 7_000, 15_000, ...Array<number>(19).fill(30_000)];
const LATE_MS = 10 * 60_000;
/** Late, with the plan screen open: still a look now and then. */
const LATE_LOOK_MS = 120_000;
/** This device's clock and the server's are never quite the same. */
const CLOCKS_MS = 2 * 60_000;

export interface PaymentNote {
  plan: PaidPlan;
  at: number;
  /** False: another admin's payment, or one made on another device; the server says when it is over. */
  mine: boolean;
}
export interface PaymentOnItsWay extends PaymentNote {
  /** Ten minutes of looking, and the plan isn't here. */
  late: boolean;
  /** A look is running. */
  looking: boolean;
}

/** By storage key: null = looked for and not there. */
const known = new Map<string, PaymentOnItsWay | null>();
const running = new Map<string, symbol>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

// Another account: nothing of this one's stays in memory and its look stops. Back again, its note is read from the device.
onDeviceAccountLeaves(() => {
  known.clear();
  running.clear();
  tell();
});

const keyOf = (bandId: string): string | null => {
  const user = planAccount();
  return user ? `${PREFIX}${user}:${bandId}` : null;
};

const isNote = (v: unknown): v is PaymentNote => {
  const n = v as PaymentNote | null;
  return !!n && typeof n === 'object' && (n.plan === 'pro' || n.plan === 'bandleader') && typeof n.at === 'number';
};

function read(key: string | null): PaymentOnItsWay | null {
  if (!key) return null;
  if (!known.has(key)) {
    let note: PaymentOnItsWay | null = null;
    try {
      const kept: unknown = JSON.parse(localStorage.getItem(key) || 'null');
      if (isNote(kept)) note = { plan: kept.plan, at: kept.at, mine: true, late: Date.now() - kept.at > LATE_MS, looking: false };
    } catch {
      /* unreadable: as if there were none */
    }
    known.set(key, note);
  }
  const note = known.get(key) ?? null;
  // After a day the server says it again if it still waits (`payment_arriving`, late).
  return note && Date.now() - note.at < DAY_MS ? note : null;
}

function write(key: string, note: PaymentOnItsWay | null) {
  known.set(key, note);
  try {
    if (note?.mine) localStorage.setItem(key, JSON.stringify({ plan: note.plan, at: note.at }));
    else localStorage.removeItem(key);
  } catch {
    /* storage blocked: held while the app is open */
  }
  tell();
}

/** The plan of this payment is on the band, or (Bandleader) on the reader's account; 'over': the server waits for it no more (347). */
async function isHere(bandId: string, note: PaymentNote): Promise<boolean | 'over'> {
  const ent = await invalidatePlan(bandId);
  if (!note.mine) {
    if (ent && isPaidSource(ent.source) && ent.plan !== 'free' && (note.plan === 'pro' || ent.plan === 'bandleader')) return true;
    const offer = await fetchCheckoutOffer(bandId, note.plan);
    return !!offer && offer.reason !== 'payment_arriving';
  }
  if (paidByMe(ent, note.plan)) return true;
  // It can be on the account and not on this band: another plan has it.
  const { data, error } = await supabase.rpc('bw_my_subscriptions');
  const onAccount = !error && Array.isArray(data) && data.some((s) => {
    const b = parseBilling(s);
    if (b?.plan !== note.plan || (b.state !== 'active' && b.state !== 'cancelled')) return false;
    const bands = (s as { bands?: unknown }).bands;
    return b.plan === 'bandleader' || (Array.isArray(bands) && bands.some((x) => (x as { id?: unknown } | null)?.id === bandId));
  });
  if (onAccount) return true;
  // Put right by hand (refunded, never paid): the person is told nothing false for the rest of the day.
  const settled = Date.parse(ent?.paymentSettledAt ?? '');
  return settled >= note.at - CLOCKS_MS ? 'over' : false;
}

function paidByMe(ent: Entitlements | null, plan: PaidPlan): boolean {
  if (!ent?.isPayer || !isPaidSource(ent.source)) return false;
  if (ent.billing) return ent.billing.plan === plan && (ent.billing.state === 'active' || ent.billing.state === 'cancelled');
  return ent.plan === plan;
}

async function lookFor(key: string, bandId: string, pauses: readonly number[]) {
  const me = Symbol(key);
  running.set(key, me);
  const mine = () => running.get(key) === me;
  const update = (part: Partial<PaymentOnItsWay>) => {
    const note = known.get(key);
    if (note) write(key, { ...note, ...part });
  };
  update({ looking: true });
  for (const ms of pauses) {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    const note = mine() ? read(key) : null;
    // Another look took over, the account changed, or it is over.
    if (!note || keyOf(bandId) !== key) break;
    const here = await isHere(bandId, note).catch(() => false);
    if (!mine()) return;
    if (here) {
      running.delete(key);
      write(key, null);
      // The person may be anywhere in the app by now (never over Live: appToast).
      if (note.mine && here !== 'over') showAppToast(note.plan === 'pro' ? t('Pro is on') : t('Bandleader is on'), 'success');
      return;
    }
  }
  if (!mine()) return;
  running.delete(key);
  update({ looking: false, late: true });
}

/** The web or the store said this payment is done. */
export function paymentMade(bandId: string, plan: PaidPlan, transactionId?: string): void {
  void sayToServer(bandId, plan).then(() => (transactionId ? proveIt(bandId, transactionId) : undefined));
  const key = keyOf(bandId);
  if (!key) {
    void invalidatePlan(bandId);
    return;
  }
  write(key, { plan, at: Date.now(), mine: true, late: false, looking: true });
  void lookFor(key, bandId, LOOKS_MS);
}

async function sayToServer(bandId: string, plan: PaidPlan) {
  for (const ms of [0, 2_000, 10_000]) {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    try {
      const { error } = await supabase.rpc('bw_payment_sent', { p_band_id: bandId, p_plan: plan });
      if (!error) return;
    } catch {
      /* offline for a moment: said again below */
    }
  }
}

/** Paddle confirms it to the server (paddle-checkout), so the band's other admins don't pay too. Without it only this person's word holds, for them alone. */
async function proveIt(bandId: string, transactionId: string) {
  for (const ms of [0, 5_000, 20_000]) {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    try {
      const { data } = await supabase.functions.invoke('paddle-checkout', { body: { band_id: bandId, transaction_id: transactionId } });
      if ((data as { proved?: unknown } | null)?.proved === true) return;
    } catch {
      /* said again below */
    }
  }
}

/** The server waits for a payment this device knows nothing of (`payment_arriving`): made on another one, or by another admin. `late`: and not a moment ago. */
export function paymentElsewhere(bandId: string, plan: PaidPlan, late = false): void {
  const key = keyOf(bandId);
  if (!key || read(key)) return;
  write(key, { plan, at: Date.now(), mine: false, late, looking: true });
  void lookFor(key, bandId, LOOKS_MS);
}

/** The payment this band waits for, or null. Where it is shown, the look goes on. */
export function usePaymentOnItsWay(bandId: string | null): { payment: PaymentOnItsWay | null; again: () => void } {
  const key = bandId ? keyOf(bandId) : null;
  const payment = useSyncExternalStore(subscribe, () => read(key));
  const again = useCallback(() => {
    const note = read(key);
    if (note && key && bandId && !running.has(key)) void lookFor(key, bandId, note.late ? [0] : LOOKS_MS);
  }, [key, bandId]);
  useEffect(() => {
    again();
    return onAppResume(again);
  }, [again]);
  const late = !!payment?.late;
  useEffect(() => {
    if (!late) return;
    const timer = setInterval(again, LATE_LOOK_MS);
    return () => clearInterval(timer);
  }, [late, again]);
  return { payment, again };
}

/** Test helper: what an app closed and opened again knows. */
export const __forgetPaymentsInMemory = () => {
  known.clear();
  running.clear();
};
