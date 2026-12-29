/**
 * Where a subscription is managed from this device (walk 12-28, G2 and G3): Paddle's portal on the web, the store's own
 * Manage subscription in its app, the store's page from the web; from any other device nothing but the word of where it
 * was bought. In the phone and tablet apps a web purchase gets no link and no price (App Store 3.1.1, Google Play
 * payments), and the App Store app names no other platform's store (2.3.10).
 */
import { Capacitor } from '@capacitor/core';
import { checkoutHere, portalUrl } from '@/lib/checkout';
import { t } from '@/lib/i18n';
import { openExternal } from '@/lib/nativeFiles';
import type { PaidSource } from '@/lib/plans';
import { openStoreManage } from '@/lib/storeManage';
import { STORE_MANAGE_URL, storeFor } from '@/lib/storePurchase';

export type Door = 'portal' | 'store' | 'page' | null;

export function billingDoor(source: PaidSource | null | undefined): Door {
  if (!source) return null;
  if (checkoutHere()) return source === 'paddle' ? 'portal' : 'page';
  return source === storeFor(Capacitor.getPlatform()) ? 'store' : null;
}

/** Said when it was bought somewhere else than on this kind of device. */
export function boughtElsewhere(source: PaidSource | null | undefined): string | null {
  const door = billingDoor(source);
  if (!source || door === 'portal' || door === 'store') return null;
  if (source === 'paddle') return t('Paid on the web. Manage it on the web, where you bought it.');
  if (source === 'apple') return t('Bought in the App Store. Manage it there, where you bought it.');
  return Capacitor.getPlatform() === 'ios'
    ? t('Bought in another app store. Manage it there, where you bought it.')
    : t('Bought in the app on a phone or tablet. Manage it in the store where you bought it.');
}

/**
 * Opens it: 'sheet' = the App Store's own sheet, closed again by now; 'page' = opened outside the app; null = it could
 * not be opened. The band is how the portal finds the subscription.
 */
export async function openBilling(source: PaidSource, bandId: string): Promise<'sheet' | 'page' | null> {
  const door = billingDoor(source);
  if (door === 'store' && source !== 'paddle') return openStoreManage(source);
  const url = door === 'portal' ? await portalUrl(bandId) : door === 'page' && source !== 'paddle' ? STORE_MANAGE_URL[source] : null;
  if (!url) return null;
  await openExternal(url);
  return 'page';
}
