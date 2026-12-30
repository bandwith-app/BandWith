/**
 * The app's side of the store's review card and write-a-review page. The plugin is
 * ios/App/App/StoreReviewPlugin.swift and its Android twin; an app from before it does nothing.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { getAppVersion } from './appVersion';
import { isPlayBuild } from './androidStore';
import { isDemoMode } from './supabase';
import { APP_STORE_URL, PLAY_STORE_URL, storeOsOf, type StoreOs } from './storeBanner';

interface StoreReviewPlugin {
  /** `asked`: the system's card was requested. Never whether it showed: nobody can know that. */
  ask(): Promise<{ asked?: boolean }>;
}
const Native = registerPlugin<StoreReviewPlugin>('BwStoreReview');

export const APPLE_REVIEW_URL = `${APP_STORE_URL}?action=write-review`;

/** Browser tests stand in for the app with this (development builds only). */
interface Stand {
  platform: 'ios' | 'android';
  version: string;
  ask: () => void;
}
const stand = (): Stand | undefined => (import.meta.env.DEV ? (globalThis as { __bwStoreReview?: Stand }).__bwStoreReview : undefined);

export interface ReviewApp {
  platform: string;
  fromStore: boolean;
  demo: boolean;
  version: () => Promise<string | null>;
}

/** What this copy of the app is, for lib/reviewAsk. */
export function reviewApp(): ReviewApp {
  const s = stand();
  if (s) return { platform: s.platform, fromStore: true, demo: false, version: async () => s.version };
  const platform = Capacitor.getPlatform();
  return {
    platform,
    fromStore: platform === 'ios' || (platform === 'android' && isPlayBuild()),
    demo: isDemoMode,
    version: getAppVersion,
  };
}

/** True when the card was requested. Silent on every failure. */
export async function askStoreForReview(): Promise<boolean> {
  try {
    const s = stand();
    if (s) {
      s.ask();
      return true;
    }
    if (!Capacitor.isPluginAvailable('BwStoreReview')) return false;
    return (await Native.ask())?.asked === true;
  } catch {
    return false;
  }
}

export interface ReviewPage {
  store: StoreOs;
  url: string;
}

const APPLE: ReviewPage = { store: 'ios', url: APPLE_REVIEW_URL };
const GOOGLE: ReviewPage = { store: 'android', url: PLAY_STORE_URL };

/**
 * Where "Leave a review" goes: the store of the app or of the phone's browser; both on a computer,
 * where either phone may be theirs.
 */
export function reviewPages(platform: string = Capacitor.getPlatform(), ua: string = navigator.userAgent, touch: number = navigator.maxTouchPoints): ReviewPage[] {
  const os = platform === 'ios' || platform === 'android' ? platform : storeOsOf(ua, touch);
  if (os === 'ios') return [APPLE];
  if (os === 'android') return [GOOGLE];
  return [APPLE, GOOGLE];
}
