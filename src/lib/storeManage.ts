/**
 * The store's Manage subscription (paid plans L7b).
 *
 * iOS opens StoreKit's own sheet (AppStore.showManageSubscriptions, the
 * app-local BwStoreManage plugin in ios/App/App/BandWithBridgeViewController.swift).
 * The App Store account page lists only real subscriptions: a TestFlight or
 * sandbox one is not there, so the owner and an App Store reviewer could not
 * change it from the page (TestFlight 202612071403, 12-07). The sheet shows
 * them, and returns when it is closed.
 *
 * The page stays the fallback: the sheet failed, the web, the demo. Android
 * opens Google Play's page.
 *
 * The plugin is a Proxy (`then` included): it is only ever called, never
 * awaited or returned (src/lib/__tests__/pluginProxyNotAwaited.test.ts).
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isDemoMode } from '@/lib/supabase';
import { storeManageUrl, type Store } from '@/lib/storePurchase';
import { openExternal } from '@/lib/nativeFiles';

interface StoreManagePlugin {
  /** Resolves when the sheet is closed; rejects when it could not be shown. */
  show(): Promise<void>;
}

let plugin: StoreManagePlugin | null = null;

/** Opens the store's Manage subscription: 'sheet' (closed again by now) or 'page' (opened outside the app). */
export async function openStoreManage(store: Store): Promise<'sheet' | 'page'> {
  if (store === 'apple' && Capacitor.getPlatform() === 'ios' && !isDemoMode) {
    try {
      plugin ??= registerPlugin<StoreManagePlugin>('BwStoreManage');
      await plugin.show();
      return 'sheet';
    } catch {
      // No sheet (no window scene, StoreKit error): the page below.
    }
  }
  await openExternal(await storeManageUrl(store));
  return 'page';
}
