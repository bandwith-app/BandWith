/**
 * Buying a plan in the phone and tablet apps (paid plans L7b, plan §9):
 * the App Store and Google Play, through RevenueCat. The server decides
 * exactly as on the web (bw_checkout_offer, migration 224): whether this
 * admin may buy this plan for this band now, and at which offering. The store
 * sheet shows the price in the buyer's currency: no price is written here.
 *
 * RevenueCat's catalog: offering `default` (standard) and `founder`, the
 * same package ids in both ($rc_monthly / $rc_annual for Pro,
 * bandleader_monthly / bandleader_annual for Bandleader); product ids are
 * the skus in plan_settings.billing_products. The app user id is the payer's
 * user id and the band travels as the subscriber attribute `band_id`, set
 * right before the purchase: revenuecat-webhook reads both.
 *
 * Apple allows one live subscription per subscription group and Apple ID, so
 * an iOS account that already pays through the App Store is sent to Manage
 * subscription instead of a second purchase that Apple would turn into a
 * change of the first one. Every answer that says "use Manage subscription"
 * carries `manage`, and the screen offers it right there (TestFlight 12-07:
 * on a band still on Free there was no way to it).
 */
import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase, isDemoMode } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { checkoutOpen, checkoutRefusal, fetchCheckoutOffer, type CheckoutOffer, type PaidPlan, type Period } from '@/lib/checkout';
import { answerWithin, askTwice } from '@/lib/askTwice';
import { isPlayBuild } from '@/lib/androidStore';

export type Store = 'apple' | 'google';

export const storeFor = (platform: string): Store | null => (platform === 'ios' ? 'apple' : platform === 'android' ? 'google' : null);

type Env = Record<string, string | boolean | undefined>;

/**
 * The public SDK key of this store's RevenueCat app (none: the store purchase is off in this build).
 * Google Play only in the Play build (fun.bandwith.app): the tester APK is another package, with
 * no Play products to buy.
 */
export function storeKey(store: Store | null, env: Env = import.meta.env as Env): string | null {
  if (!store) return null;
  if (store === 'google' && !isPlayBuild(env)) return null;
  const v = env[store === 'apple' ? 'VITE_REVENUECAT_IOS_KEY' : 'VITE_REVENUECAT_ANDROID_KEY'];
  return typeof v === 'string' && v.trim() !== '' ? v.trim() : null;
}

/** Where this build buys through a store: the phone and tablet apps with a key, or the demo. */
export function storeHere(platform = Capacitor.getPlatform(), demo = isDemoMode, env?: Env): Store | null {
  const store = storeFor(platform);
  if (!store) return null;
  return demo || storeKey(store, env) ? store : null;
}

export const STORE_OFFERING: Record<CheckoutOffer['offering'], string> = { standard: 'default', founder: 'founder' };

export function storePackageId(plan: PaidPlan, period: Period): string {
  if (plan === 'pro') return period === 'month' ? '$rc_monthly' : '$rc_annual';
  return period === 'month' ? 'bandleader_monthly' : 'bandleader_annual';
}

interface PkgLike {
  identifier: string;
}
interface OfferingsLike<P extends PkgLike> {
  all: Record<string, { availablePackages: P[] } | undefined>;
}

/** The package for the server's offering, plan and period; never another offering's. */
export function pickPackage<P extends PkgLike>(offerings: OfferingsLike<P> | null | undefined, offer: CheckoutOffer, period: Period): P | null {
  const o = offerings?.all?.[STORE_OFFERING[offer.offering]];
  const id = storePackageId(offer.plan, period);
  return o?.availablePackages?.find((p) => p.identifier === id) ?? null;
}

/** Our products are the skus bw_pro_… and bw_bandleader_…. */
export const isOurSubscription = (productId: string): boolean => /^bw_(pro|bandleader)_/.test(productId.split(':')[0]);

/** On iOS, one App Store subscription per account and group: a second one goes through Manage subscription. */
export const appleHasOne = (store: Store | null, activeSubscriptions: readonly string[] | null | undefined): boolean =>
  store === 'apple' && (activeSubscriptions ?? []).some(isOurSubscription);

/** `manage`: the way out is the store's Manage subscription, so the screen shows it with the error. */
export type StoreResult = { status: 'done' } | { status: 'cancelled' } | { status: 'pending' } | { status: 'error'; error: string; manage?: true };

/** What the store said, in the shape the screen shows. */
export function storeOutcome(e: unknown): StoreResult {
  const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '';
  const cancelled = e && typeof e === 'object' && 'userCancelled' in e && (e as { userCancelled: unknown }).userCancelled === true;
  if (code === '1' || cancelled) return { status: 'cancelled' };
  if (code === '20') return { status: 'pending' };
  if (code === '6') return { status: 'error', error: t('This account already pays for this plan. Use Manage subscription to change it.'), manage: true };
  if (code === 'apple_has_one') return { status: 'error', error: t('This account already has an App Store subscription. Use Manage subscription to change it.'), manage: true };
  if (code === 'unavailable') return { status: 'error', error: t('This plan is not available in the store yet.') };
  return { status: 'error', error: t('Could not complete the purchase. Try again.') };
}

/** The store's own page for the payer's subscriptions: the only way there from the web, or from a device without that store. */
export const STORE_MANAGE_URL: Record<Store, string> = {
  apple: 'https://apps.apple.com/account/subscriptions',
  google: 'https://play.google.com/store/account/subscriptions',
};

type PurchasesApi = typeof import('@revenuecat/purchases-capacitor').Purchases;
/**
 * The plugin is a Capacitor Proxy: every property is a native call, `then`
 * included. Awaiting it, or resolving a Promise with it, calls a native
 * `then` that never answers ("Purchases.then() is not implemented on ios")
 * and everything hangs. So it only ever travels inside this box.
 */
type PurchasesBox = { api: PurchasesApi };
let sdk: Promise<PurchasesBox> | null = null;
let configuredFor: string | null = null;

async function purchases(store: Store, userId: string): Promise<PurchasesBox> {
  sdk ??= import('@revenuecat/purchases-capacitor')
    .then((m) => ({ api: m.Purchases }))
    .catch((e: unknown) => {
      sdk = null; // the next try loads it again
      throw e;
    });
  const box = await sdk;
  const P = box.api;
  const key = storeKey(store);
  if (!key) throw { code: 'unavailable' };
  if (configuredFor === null) {
    const { isConfigured } = await P.isConfigured();
    if (!isConfigured) await P.configure({ apiKey: key, appUserID: userId });
    else await P.logIn({ appUserID: userId });
    configuredFor = userId;
  } else if (configuredFor !== userId) {
    await P.logIn({ appUserID: userId });
    configuredFor = userId;
  }
  return box;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getUser();
  return data?.user?.id ?? null;
}

/**
 * Buys `offer.plan` for this band in the store. `onDone` runs when the store
 * says the payment went through; the plan itself arrives from the webhook.
 * In the demo the plan is written locally at once, as on the web.
 */
export async function buyInStore(store: Store, bandId: string, offer: CheckoutOffer, period: Period, onDone: () => void): Promise<StoreResult> {
  try {
    if (isDemoMode) {
      if (appleHasOne(store, await demoActiveSubscriptions(store))) return storeOutcome({ code: 'apple_has_one' });
      const { error } = await supabase.rpc('bw_demo_checkout', { p_band_id: bandId, p_plan: offer.plan, p_period: period, p_source: store });
      if (error) return storeOutcome(null);
      onDone();
      return { status: 'done' };
    }
    const userId = await currentUserId();
    if (!userId) return storeOutcome(null);
    // Asked again at the tap: this screen may have been open since before a payment made elsewhere.
    const now = await fetchCheckoutOffer(bandId, offer.plan);
    if (!now) return storeOutcome(null);
    if (!checkoutOpen(now)) return { status: 'error', error: checkoutRefusal(now.reason) };
    const P = (await purchases(store, userId)).api;
    const { customerInfo } = await P.getCustomerInfo();
    if (appleHasOne(store, customerInfo.activeSubscriptions)) return storeOutcome({ code: 'apple_has_one' });
    const pkg = pickPackage(await P.getOfferings(), offer, period);
    if (!pkg) return storeOutcome({ code: 'unavailable' });
    await P.setAttributes({ band_id: bandId });
    await P.purchasePackage({ aPackage: pkg });
    onDone();
    return { status: 'done' };
  } catch (e) {
    return storeOutcome(e);
  }
}

/** `found`: the account has one of our plans (its band: `restoredOn`); `elsewhere`: the store keeps it for another BandWith account. */
export type RestoreResult = { status: 'found' | 'none' | 'elsewhere' | 'cancelled' } | { status: 'error'; error: string };

/** Restore purchases (App Store review asks for it): the webhook brings the plan back. */
export function restoreInStore(store: Store): Promise<RestoreResult> {
  const failed: RestoreResult = { status: 'error', error: t('Could not restore your purchases. Try again.') };
  return answerWithin(askRestore(store, failed), failed, RESTORE_MS);
}

/** Long enough to sign in to the store. */
const RESTORE_MS = 120_000;

async function askRestore(store: Store, failed: RestoreResult): Promise<RestoreResult> {
  try {
    let active: readonly string[];
    if (isDemoMode) active = await demoActiveSubscriptions(store);
    else {
      const userId = await currentUserId();
      if (!userId) return failed;
      const P = (await purchases(store, userId)).api;
      active = (await P.restorePurchases()).customerInfo.activeSubscriptions ?? [];
    }
    return { status: active.some(isOurSubscription) ? 'found' : 'none' };
  } catch (e) {
    const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '';
    if (code === '7' || code === '13') return { status: 'elsewhere' };
    return storeOutcome(e).status === 'cancelled' ? { status: 'cancelled' } : failed;
  }
}

/** The demo's stand-in for the store account: the products the demo payer has live through this store. */
async function demoActiveSubscriptions(store: Store): Promise<string[]> {
  const { data } = await supabase.rpc('bw_demo_store_subscriptions', { p_source: store });
  return Array.isArray(data) ? data.map(String) : [];
}

/** The payer's live subscriptions in this store, as the store knows them (empty when it cannot tell). */
async function activeSubscriptions(store: Store): Promise<string[]> {
  if (isDemoMode) return demoActiveSubscriptions(store);
  const userId = await currentUserId();
  if (!userId) return [];
  const P = (await purchases(store, userId)).api;
  const { customerInfo } = await P.getCustomerInfo();
  return [...(customerInfo.activeSubscriptions ?? [])];
}

/** iOS: the App Store account already has one of our plans, so any change goes through Manage subscription. */
export async function storeHasOne(store: Store): Promise<boolean> {
  if (store !== 'apple') return false;
  try {
    return appleHasOne(store, await activeSubscriptions(store));
  } catch {
    return false;
  }
}

/** Where Manage subscription goes: the page the store gives for this account, else the store's own page. */
export async function storeManageUrl(store: Store): Promise<string> {
  if (isDemoMode || storeFor(Capacitor.getPlatform()) !== store) return STORE_MANAGE_URL[store];
  try {
    const userId = await currentUserId();
    if (!userId) return STORE_MANAGE_URL[store];
    const P = (await purchases(store, userId)).api;
    const { customerInfo } = await P.getCustomerInfo();
    const url = customerInfo.managementURL;
    return typeof url === 'string' && /^https:\/\//.test(url) ? url : STORE_MANAGE_URL[store];
  } catch {
    return STORE_MANAGE_URL[store];
  }
}

/** Whether the App Store account already has one of our plans; asked again when `key` changes. */
export function useStoreHasOne(store: Store | null, key: string): boolean {
  const [hasOne, setHasOne] = useState(false);
  useEffect(() => {
    let alive = true;
    setHasOne(false);
    if (store !== 'apple') return;
    void storeHasOne(store).then((v) => {
      if (alive) setHasOne(v);
    });
    return () => {
      alive = false;
    };
  }, [store, key]);
  return hasOne;
}

export type StorePrices = Partial<Record<Period, string>>;

/** The store answered and has no product for this offer (not approved there yet): a button would only fail. */
export const storeHasNone = (offer: CheckoutOffer, prices: StorePrices | null | undefined): boolean =>
  !isDemoMode && offer.offering === 'founder' && !!prices && !prices.month && !prices.year;

/** The store's own price strings for these packages, in the buyer's currency (none in the demo). */
export function storePriceStrings<P extends PkgLike & { product?: { priceString?: string } }>(
  offerings: OfferingsLike<P> | null | undefined,
  offer: CheckoutOffer,
): StorePrices {
  const out: StorePrices = {};
  for (const period of ['month', 'year'] as const) {
    const s = pickPackage(offerings, offer, period)?.product?.priceString;
    if (typeof s === 'string' && s !== '') out[period] = s;
  }
  return out;
}

/** Null when the store could not be asked. */
export async function fetchStorePrices(store: Store, offer: CheckoutOffer): Promise<StorePrices | null> {
  if (isDemoMode) return {};
  try {
    const userId = await currentUserId();
    if (!userId) return null;
    const P = (await purchases(store, userId)).api;
    return storePriceStrings(await P.getOfferings(), offer);
  } catch {
    return null;
  }
}

/** A buy button needs its price (App Store 3.1.2). The demo, never in a published build, has no store to ask. */
export const priceNeeded = !isDemoMode;

/** Both periods have the store's price. */
export const pricesWhole = (p: StorePrices | null | undefined): boolean => !!p?.month && !!p.year;

type PlanPrices = Partial<Record<PaidPlan, StorePrices | null>>;

export interface StorePriceState {
  /** By plan: null when the store could not be asked, no entry while loading. */
  prices: PlanPrices;
  loading: boolean;
  /** Asks the store again, for the person's "Try again". */
  retry: () => void;
}

const askStore = async (store: Store, offers: readonly CheckoutOffer[]): Promise<PlanPrices> =>
  Object.fromEntries(await Promise.all(offers.map(async (o) => [o.plan, await answerWithin<StorePrices | null>(fetchStorePrices(store, o), null)] as const)));

/** The store prices for the offers on screen. Asked once more by itself when one is missing. */
export function useStorePrices(store: Store | null, offers: readonly CheckoutOffer[]): StorePriceState {
  const [got, setGot] = useState<{ key: string; prices: PlanPrices } | null>(null);
  const [tries, setTries] = useState(0);
  const retry = useCallback(() => setTries((n) => n + 1), []);
  const asks = !!store && offers.length > 0;
  const key = `${store}|${offers.map((o) => `${o.plan}:${o.offering}`).join(',')}|${tries}`;
  useEffect(() => {
    let alive = true;
    setGot(null); // the same offers coming back are asked again, not shown from before
    if (!store || !asks) return;
    void askTwice(
      () => askStore(store, offers),
      (p) => alive && priceNeeded && offers.some((o) => !pricesWhole(p[o.plan])),
      // A second try that says less keeps what the first one said.
      (first, second) => Object.fromEntries(offers.map((o) => [o.plan, pricesWhole(first[o.plan]) ? first[o.plan] : (second[o.plan] ?? first[o.plan])])),
    ).then((prices) => {
      if (alive) setGot({ key, prices });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the store and the offers
  }, [key]);
  const ready = asks && got?.key === key;
  return { prices: ready ? got.prices : {}, loading: asks && !ready, retry };
}
