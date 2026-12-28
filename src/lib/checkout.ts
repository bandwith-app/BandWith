/**
 * Buying a plan on the web (paid plans L7, plan §9). The server decides
 * everything: whether this admin may buy this plan for this band now, and at
 * which offering (bw_checkout_offer, migration 224); paddle-checkout picks
 * the price. Paddle's own overlay shows the price, taxes and the card form:
 * no price is ever written here. Web only: the phone and tablet apps buy
 * through their store (L7b, storePurchase.ts), and iOS never links out (App
 * Store 3.1.1).
 */
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase, isDemoMode } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { answerWithin, askTwice } from '@/lib/askTwice';
import { longDate } from '@/lib/planText';
import type { Entitlements } from '@/lib/plans';

export type PaidPlan = 'pro' | 'bandleader';
export type Period = 'month' | 'year';

export interface CheckoutOffer {
  ok: boolean;
  reason: string | null;
  plan: PaidPlan;
  offering: 'standard' | 'founder';
  sandbox: boolean;
  /** Another admin's Pro for this band is stopped and can charge them again (347): said before buying. */
  otherRunning?: boolean;
  /** `payment_arriving`, for more than 15 minutes now (347). */
  paymentLate?: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function parseCheckoutOffer(v: unknown): CheckoutOffer | null {
  if (!isObj(v) || (v.plan !== 'pro' && v.plan !== 'bandleader')) return null;
  return {
    ok: v.ok === true,
    reason: typeof v.reason === 'string' ? v.reason : null,
    plan: v.plan,
    offering: v.offering === 'founder' ? 'founder' : 'standard',
    sandbox: v.sandbox === true,
    ...(v.other_running === true ? { otherRunning: true } : {}),
    ...(v.payment_late === true ? { paymentLate: true } : {}),
  };
}

/** The buttons show when the server says yes, or for the owner's listed test band in the sandbox. */
export const checkoutOpen = (o: CheckoutOffer | null | undefined): boolean => !!o && (o.ok || (o.sandbox && o.reason === 'off'));

/** Where this build can take a payment itself: the web app (the demo too). */
export const checkoutHere = (platform = Capacitor.getPlatform()): boolean => platform === 'web';

/**
 * The "Test checkout (sandbox)" note under the buttons of the listed test
 * band: on the web only, for the owner. The phone and tablet apps never show
 * it, since store review rejects test or beta wording (App Store 2.2); the
 * review notes say the purchases there are sandbox.
 */
export const sandboxNoteShown = (offers: readonly CheckoutOffer[], platform = Capacitor.getPlatform()): boolean =>
  platform === 'web' && offers.some((o) => !o.ok);

export function checkoutRefusal(reason: string | null | undefined): string {
  switch (reason) {
    case 'already_paid':
      return t('This band already has a paid plan.');
    case 'not_admin':
      return t('Only band admins can do this.');
    case 'needs_two_bands':
      return t('Bandleader is for people who run two or more bands.');
    // 244 (review 12-13, F15, F5, F14).
    case 'granted':
      return t('BandWith already offers this band a plan.');
    case 'pro_running':
      return t('You already pay for Pro. Cancel it first, then choose Bandleader.');
    // 347: never two by accident.
    case 'payment_arriving':
      return t('Payment received, turning your plan on.');
    case 'payment_failed':
      return t('Your last payment didn’t go through. Update the card instead of buying again.');
    case 'payment_failed_other':
      return t('Another admin’s last payment for this band didn’t go through. The plan comes back when their card works. You can choose one here if they cancel theirs, or 60 days after it failed.');
    case 'refund_running':
      return t('The subscription you were refunded for is still running. Cancel it before you buy again.');
    case 'paused':
      return t('Your subscription is paused. Resume it instead of buying again.');
    case 'nothing_to_cover':
      return t('None of your bands needs Bandleader right now.');
    case 'off':
    case 'sandbox_not_listed':
      return t('Plans are not open yet.');
    default:
      return t('Could not open the checkout. Try again.');
  }
}

/** Another admin's payment failed, on the plan's page: still on, until when, and "comes back" only once it is off. Null: the band has another plan. */
export function otherPaymentFailed(ent: Pick<Entitlements, 'plan' | 'status' | 'refusedUntil'> | null | undefined): string | null {
  if (!ent || ent.plan === 'free') return checkoutRefusal('payment_failed_other');
  if (ent.status !== 'past_due') return null;
  const plan = ent.plan === 'bandleader' ? 'Bandleader' : 'Pro';
  return [
    ent.refusedUntil
      ? t('The band stays on {plan} until {date}. If their card doesn’t work by then, it goes to Free.', { plan, date: longDate(ent.refusedUntil) })
      : t('The band stays on {plan} for now. If their card doesn’t work, it goes to Free.', { plan }),
    t('You can choose a plan here if they cancel theirs, or 60 days after it failed.'),
  ].join(' ');
}

export async function fetchCheckoutOffer(bandId: string, plan: PaidPlan): Promise<CheckoutOffer | null> {
  try {
    const { data, error } = await supabase.rpc('bw_checkout_offer', { p_band_id: bandId, p_plan: plan });
    return error ? null : parseCheckoutOffer(data);
  } catch {
    return null;
  }
}

/** An offer the server could not answer, twice: closed, so the screen can tell it from "still loading" and offer to try again. */
export const offerFailed = (o: CheckoutOffer | null | undefined): boolean => o?.reason === 'unavailable';
export const unavailableOffer = (plan: PaidPlan): CheckoutOffer => ({ ok: false, reason: 'unavailable', plan, offering: 'standard', sandbox: false });

/** The offer for this admin and plan: null while loading or off; closed (never null) on any error. */
export function useCheckoutOffer(bandId: string | null | undefined, plan: PaidPlan, enabled: boolean, key: unknown = null): CheckoutOffer | null {
  const [offer, setOffer] = useState<CheckoutOffer | null>(null);
  useEffect(() => {
    let alive = true;
    setOffer(null);
    if (!enabled || !bandId) return;
    void askTwice(() => (alive ? answerWithin<CheckoutOffer | null>(fetchCheckoutOffer(bandId, plan), null) : Promise.resolve(null)), (o) => o === null && alive).then((o) => alive && setOffer(o ?? unavailableOffer(plan)));
    return () => {
      alive = false;
    };
  }, [bandId, plan, enabled, key]);
  return offer;
}

interface PaddlePreviewLine {
  price?: { id?: string };
  totals?: { subtotal?: string };
  formattedTotals?: { subtotal?: string };
}
interface PaddleJs {
  Environment: { set: (env: string) => void };
  Initialize: (o: { token: string; eventCallback?: (e: { name?: string; data?: { transaction_id?: unknown } }) => void }) => void;
  Checkout: { open: (o: Record<string, unknown>) => void };
  PricePreview?: (o: { items: { priceId: string; quantity: number }[] }) => Promise<{ data?: { details?: { lineItems?: PaddlePreviewLine[] } } }>;
}

const PADDLE_JS = 'https://cdn.paddle.com/paddle/v2/paddle.js';
let paddleReady: Promise<PaddleJs> | null = null;

function loadPaddle(): Promise<PaddleJs> {
  const w = window as unknown as { Paddle?: PaddleJs };
  if (w.Paddle) return Promise.resolve(w.Paddle);
  paddleReady ??= new Promise<PaddleJs>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = PADDLE_JS;
    s.async = true;
    s.onload = () => (w.Paddle ? resolve(w.Paddle) : reject(new Error('paddle')));
    s.onerror = () => {
      paddleReady = null;
      reject(new Error('paddle'));
    };
    document.head.appendChild(s);
  });
  return paddleReady;
}

let initializedWith: string | null = null;
/**
 * The checkout open now. Paddle keeps the callback of its first Initialize,
 * so it reads this instead of the first checkout's `onDone`: a second band
 * paid in the same session is the one refreshed (Codex review F18, 12-13).
 */
let openOnDone: ((transactionId?: string) => void) | null = null;

/** One Initialize per token; its callback reads `openOnDone`, whoever initialized first (checkout or price preview). */
function initPaddle(paddle: PaddleJs, token: string, environment: unknown) {
  if (initializedWith === token) return;
  if (environment === 'sandbox') paddle.Environment.set('sandbox');
  paddle.Initialize({
    token,
    eventCallback: (e) => {
      if (e?.name === 'checkout.completed') openOnDone?.(typeof e.data?.transaction_id === 'string' ? e.data.transaction_id : undefined);
    },
  });
  initializedWith = token;
}

/** What the checkout function hands out for one plan and period (read-only: offer check + price id). */
async function checkoutTicket(bandId: string, plan: PaidPlan, period: Period) {
  const { data, error } = await supabase.functions.invoke('paddle-checkout', { body: { band_id: bandId, plan, period } });
  const res = isObj(data) ? data : {};
  if (error || typeof res.priceId !== 'string' || typeof res.clientToken !== 'string') {
    return { ok: false as const, reason: isObj(res) && typeof res.error === 'string' ? res.error : null };
  }
  return { ok: true as const, res, priceId: res.priceId, clientToken: res.clientToken };
}

export interface WebPrices {
  month?: string;
  year?: string;
  /** Whole percent a year saves against twelve months, when it saves at least 1%. */
  yearSaves?: number;
}

/** The yearly saving against twelve months, in whole percent (null below 1%). */
export function yearSaving(month: number, year: number): number | null {
  if (!(month > 0) || !(year > 0)) return null;
  const pct = Math.round((1 - year / (12 * month)) * 100);
  return pct >= 1 ? pct : null;
}

/**
 * UX audit 12-15, E-5: on the web, the prices on the buttons before Paddle
 * opens ("$14.99 a month" / "$149 a year · save 17%"), in the buyer's
 * currency from Paddle's own price preview, before tax. Empty in the demo
 * and on any error: the buttons then read Monthly / Yearly.
 */
export async function fetchWebPrices(bandId: string, plan: PaidPlan): Promise<WebPrices> {
  if (isDemoMode) return {};
  try {
    const [m, y] = await Promise.all([checkoutTicket(bandId, plan, 'month'), checkoutTicket(bandId, plan, 'year')]);
    if (!m.ok || !y.ok) return {};
    const paddle = await loadPaddle();
    if (!paddle.PricePreview) return {};
    initPaddle(paddle, m.clientToken, m.res.environment);
    const preview = await paddle.PricePreview({ items: [{ priceId: m.priceId, quantity: 1 }, { priceId: y.priceId, quantity: 1 }] });
    const lines = preview?.data?.details?.lineItems ?? [];
    const line = (id: string) => lines.find((l) => l.price?.id === id);
    const ml = line(m.priceId);
    const yl = line(y.priceId);
    const out: WebPrices = {};
    if (ml?.formattedTotals?.subtotal) out.month = ml.formattedTotals.subtotal;
    if (yl?.formattedTotals?.subtotal) out.year = yl.formattedTotals.subtotal;
    const saves = yearSaving(Number(ml?.totals?.subtotal), Number(yl?.totals?.subtotal));
    if (out.month && out.year && saves) out.yearSaves = saves;
    return out;
  } catch {
    return {};
  }
}

/** The web prices for the offers on screen, by plan (empty while loading, off the web, in the demo, on any error). */
export function useWebPrices(bandId: string | null | undefined, offers: readonly CheckoutOffer[], enabled: boolean): Partial<Record<PaidPlan, WebPrices>> {
  const [prices, setPrices] = useState<Partial<Record<PaidPlan, WebPrices>>>({});
  const key = offers.map((o) => `${o.plan}:${o.offering}`).join(',');
  useEffect(() => {
    let alive = true;
    setPrices({});
    if (!enabled || !bandId || offers.length === 0) return;
    void Promise.all(offers.map(async (o) => [o.plan, await fetchWebPrices(bandId, o.plan)] as const)).then((rows) => {
      if (alive) setPrices(Object.fromEntries(rows));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the offers
  }, [bandId, key, enabled]);
  return prices;
}

/**
 * Opens Paddle's checkout for this band and plan. `onDone` runs when Paddle
 * says the payment went through, with its transaction; the plan itself arrives from the webhook.
 * In the demo, the plan is written locally at once (no Paddle).
 */
export async function openCheckout(bandId: string, plan: PaidPlan, period: Period, onDone: (transactionId?: string) => void): Promise<{ error: string | null }> {
  try {
    if (isDemoMode) {
      const { error } = await supabase.rpc('bw_demo_checkout', { p_band_id: bandId, p_plan: plan, p_period: period });
      if (error) return { error: checkoutRefusal(null) };
      onDone();
      return { error: null };
    }
    const ticket = await checkoutTicket(bandId, plan, period);
    if (!ticket.ok) return { error: checkoutRefusal(ticket.reason) };
    const { res } = ticket;
    const paddle = await loadPaddle();
    openOnDone = onDone;
    initPaddle(paddle, ticket.clientToken, res.environment);
    paddle.Checkout.open({
      items: [{ priceId: ticket.priceId, quantity: 1 }],
      customData: res.customData,
      ...(typeof res.email === 'string' ? { customer: { email: res.email } } : {}),
      settings: { displayMode: 'overlay', allowLogout: false },
    });
    return { error: null };
  } catch {
    return { error: checkoutRefusal(null) };
  }
}

/** The payer's Paddle portal (cancel, card, invoices), in the browser. */
export async function portalUrl(bandId: string): Promise<string | null> {
  if (isDemoMode) return null;
  try {
    const { data, error } = await supabase.functions.invoke('paddle-portal', { body: { band_id: bandId } });
    return !error && isObj(data) && typeof data.url === 'string' ? data.url : null;
  } catch {
    return null;
  }
}
