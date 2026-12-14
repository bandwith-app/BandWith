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

export type PaidPlan = 'pro' | 'bandleader';
export type Period = 'month' | 'year';

export interface CheckoutOffer {
  ok: boolean;
  reason: string | null;
  plan: PaidPlan;
  offering: 'standard' | 'founder';
  sandbox: boolean;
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
    case 'nothing_to_cover':
      return t('None of your bands needs Bandleader right now.');
    case 'off':
    case 'sandbox_not_listed':
      return t('Plans are not open yet.');
    default:
      return t('Could not open the checkout. Try again.');
  }
}

export async function fetchCheckoutOffer(bandId: string, plan: PaidPlan): Promise<CheckoutOffer | null> {
  try {
    const { data, error } = await supabase.rpc('bw_checkout_offer', { p_band_id: bandId, p_plan: plan });
    return error ? null : parseCheckoutOffer(data);
  } catch {
    return null;
  }
}

/** An offer the server could not answer: closed, so the screen can tell it from "still loading". */
export const unavailableOffer = (plan: PaidPlan): CheckoutOffer => ({ ok: false, reason: 'unavailable', plan, offering: 'standard', sandbox: false });

/** The offer for this admin and plan: null while loading or off; closed (never null) on any error. */
export function useCheckoutOffer(bandId: string | null | undefined, plan: PaidPlan, enabled: boolean, key: unknown = null): CheckoutOffer | null {
  const [offer, setOffer] = useState<CheckoutOffer | null>(null);
  useEffect(() => {
    let alive = true;
    setOffer(null);
    if (!enabled || !bandId) return;
    void fetchCheckoutOffer(bandId, plan).then((o) => alive && setOffer(o ?? unavailableOffer(plan)));
    return () => {
      alive = false;
    };
  }, [bandId, plan, enabled, key]);
  return offer;
}

interface PaddleJs {
  Environment: { set: (env: string) => void };
  Initialize: (o: { token: string; eventCallback?: (e: { name?: string }) => void }) => void;
  Checkout: { open: (o: Record<string, unknown>) => void };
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
let openOnDone: (() => void) | null = null;

/**
 * Opens Paddle's checkout for this band and plan. `onDone` runs when Paddle
 * says the payment went through; the plan itself arrives from the webhook.
 * In the demo, the plan is written locally at once (no Paddle).
 */
export async function openCheckout(bandId: string, plan: PaidPlan, period: Period, onDone: () => void): Promise<{ error: string | null }> {
  try {
    if (isDemoMode) {
      const { error } = await supabase.rpc('bw_demo_checkout', { p_band_id: bandId, p_plan: plan, p_period: period });
      if (error) return { error: checkoutRefusal(null) };
      onDone();
      return { error: null };
    }
    const { data, error } = await supabase.functions.invoke('paddle-checkout', { body: { band_id: bandId, plan, period } });
    const res = isObj(data) ? data : {};
    if (error || typeof res.priceId !== 'string' || typeof res.clientToken !== 'string') {
      const reason = isObj(res) && typeof res.error === 'string' ? res.error : null;
      return { error: checkoutRefusal(reason) };
    }
    const paddle = await loadPaddle();
    openOnDone = onDone;
    if (initializedWith !== res.clientToken) {
      if (res.environment === 'sandbox') paddle.Environment.set('sandbox');
      paddle.Initialize({
        token: res.clientToken,
        eventCallback: (e) => {
          if (e?.name === 'checkout.completed') openOnDone?.();
        },
      });
      initializedWith = res.clientToken;
    }
    paddle.Checkout.open({
      items: [{ priceId: res.priceId, quantity: 1 }],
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
