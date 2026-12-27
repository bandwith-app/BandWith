import { Capacitor, registerPlugin } from '@capacitor/core';
import { PLAY_LISTING_URL, PLAY_PACKAGE, isPlayBuild } from './androidStore';
import { waitingChanges } from './liveOutbox';

/**
 * APK → Google Play (docs/plans/apk-to-play.md). The sideloaded tester APK
 * (com.bandwith.app, GitHub releases) is retired: its last release, built by
 * scripts/release-android.sh with VITE_APK_FAREWELL=1, covers the app with a
 * farewell screen (src/app/components/layout/ApkFarewell.tsx):
 *
 * 1. "BandWith is now on Google Play": opens the Play app on fun.bandwith.app
 *    (market://), or the listing page in the browser.
 * 2. Back in front with the Play app on the phone: "Done! Remove the old
 *    version" opens Android's uninstall dialog for this app (it can't be
 *    silent: the person taps OK), or launches the new app. Offered only once
 *    nothing made on this phone is still waiting to be sent, so nothing is
 *    lost: the account, the bands and the plan are on the server.
 *
 * The Play build, iOS and the web never show it.
 */
type Env = Record<string, string | boolean | undefined>;

export const PLAY_MARKET_URL = `market://details?id=${PLAY_PACKAGE}`;

export function isApkFarewellBuild(env: Env = import.meta.env as Env, platform: string = Capacitor.getPlatform()): boolean {
  return platform === 'android' && env.VITE_APK_FAREWELL === '1' && !isPlayBuild(env);
}

export type FarewellStep = 'get' | 'checking' | 'pending' | 'remove';

/** `pending`: changes still waiting on this phone, null while they are being counted. */
export function farewellStep({ playInstalled, pending }: { playInstalled: boolean; pending: number | null }): FarewellStep {
  if (!playInstalled) return 'get';
  if (pending === null) return 'checking';
  return pending > 0 ? 'pending' : 'remove';
}

// ------------------------------------------------------------- waiting --

export interface PendingCounts {
  /** Stage notes, suggestions, setlist orders and rehearsal notes (liveOutbox, rehearsalNotesOutbox). */
  changes: number;
  /** Chat messages not sent yet (refused ones are not waiting: the server said no). */
  messages: number;
  /** Offline edits to gigs and the calendar (offline/syncQueue). */
  edits: number;
  /** "New gig" drafts not uploaded yet (wizardDrafts). */
  drafts: number;
}

export interface PendingSources {
  changes(userId: string): number | Promise<number>;
  messages(userId: string): Promise<number>;
  edits(): Promise<number>;
  drafts(userId: string): number;
}

export interface PendingSenders {
  changes(userId: string): Promise<unknown>;
  messages(userId: string): Promise<unknown>;
  edits(): Promise<unknown>;
  drafts(userId: string): Promise<unknown>;
}

export const pendingTotal = (c: PendingCounts): number => c.changes + c.messages + c.edits + c.drafts;

export const defaultPendingSources: PendingSources = {
  async changes(userId) {
    // What an admin said a client paid waits on its own (gigPayment).
    const { owedCount } = await import('./services/gigPayment');
    return waitingChanges(userId) + owedCount();
  },
  async messages(userId) {
    const { readChatOutboxAll } = await import('./offline/storage');
    return (await readChatOutboxAll(userId)).filter((e) => e.refused === undefined).length;
  },
  async edits() {
    const { getPendingMutations } = await import('./offline/syncQueue');
    return (await getPendingMutations()).length;
  },
  drafts(userId) {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem('bw-event-drafts-v1') || '[]');
      if (!Array.isArray(raw)) return 0;
      return raw.filter((d) => d && typeof d === 'object' && (d as { userId?: unknown }).userId === userId && !(d as { synced?: unknown }).synced).length;
    } catch {
      return 0;
    }
  },
};

/** Something that can't be read counts as one waiting: removal is never offered on a guess. */
async function safe(read: () => number | Promise<number>): Promise<number> {
  try {
    const n = await read();
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch {
    return 1;
  }
}

export async function countPending(userId: string | null | undefined, sources: PendingSources = defaultPendingSources): Promise<PendingCounts> {
  const edits = await safe(() => sources.edits());
  if (!userId) return { changes: 0, messages: 0, edits, drafts: 0 };
  const [changes, messages, drafts] = await Promise.all([
    safe(() => sources.changes(userId)),
    safe(() => sources.messages(userId)),
    safe(() => sources.drafts(userId)),
  ]);
  return { changes, messages, edits, drafts };
}

export const defaultPendingSenders: PendingSenders = {
  async changes(userId) {
    const { sendWaitingNow } = await import('@/app/hooks/useLiveOutbox');
    const { settleOwed } = await import('./services/gigPayment');
    await settleOwed();
    return sendWaitingNow(userId);
  },
  async messages(userId) {
    const { flushChatOutbox } = await import('./chatOutbox');
    return flushChatOutbox(userId);
  },
  async edits() {
    return (await import('./offline/syncAll')).syncAll();
  },
  async drafts(userId) {
    const { syncEventDrafts } = await import('./wizardDrafts');
    return syncEventDrafts(userId);
  },
};

/** "Send now": everything that waits goes, each kind on its own; then what is left. */
export async function sendPending(
  userId: string | null | undefined,
  senders: PendingSenders = defaultPendingSenders,
  sources: PendingSources = defaultPendingSources,
): Promise<PendingCounts> {
  const runs: Promise<unknown>[] = [senders.edits()];
  if (userId) runs.push(senders.changes(userId), senders.messages(userId), senders.drafts(userId));
  await Promise.allSettled(runs);
  return countPending(userId, sources);
}

// -------------------------------------------------------------- native --

/** The farewell methods of BwApkUpdate (ApkUpdatePlugin.java): the Play package only. */
export interface FarewellPlugin {
  isInstalled(options: { packageName: string }): Promise<{ installed: boolean }>;
  launch(options: { packageName: string }): Promise<void>;
  uninstallSelf(): Promise<void>;
  openStore(options: { packageName: string }): Promise<void>;
}

export interface FarewellDeps {
  /** null when the native plugin isn't there (web, iOS, the Play build). */
  plugin: () => FarewellPlugin | null;
  openBrowser?: (url: string) => Promise<void>;
}

let nativePlugin: FarewellPlugin | null = null;
const nativeDeps: FarewellDeps = {
  plugin: () => {
    if (Capacitor.getPlatform() !== 'android' || !Capacitor.isPluginAvailable('BwApkUpdate')) return null;
    nativePlugin ??= registerPlugin<FarewellPlugin>('BwApkUpdate');
    return nativePlugin;
  },
  openBrowser: async (url) => {
    const { openExternal } = await import('./nativeFiles');
    await openExternal(url);
  },
};

/** The Play app on fun.bandwith.app; the listing page when there's no Play Store app. */
export async function openPlayListing(deps: FarewellDeps = nativeDeps): Promise<void> {
  const plugin = deps.plugin();
  if (plugin) {
    try {
      await plugin.openStore({ packageName: PLAY_PACKAGE });
      return;
    } catch {
      /* no Play Store app: the page */
    }
  }
  await (deps.openBrowser ?? nativeDeps.openBrowser!)(PLAY_LISTING_URL);
}

export async function playAppInstalled(deps: FarewellDeps = nativeDeps): Promise<boolean> {
  try {
    return !!(await deps.plugin()?.isInstalled({ packageName: PLAY_PACKAGE }))?.installed;
  } catch {
    return false;
  }
}

export async function openPlayApp(deps: FarewellDeps = nativeDeps): Promise<boolean> {
  const plugin = deps.plugin();
  if (!plugin) return false;
  try {
    await plugin.launch({ packageName: PLAY_PACKAGE });
    return true;
  } catch {
    return false;
  }
}

/** Android's "Do you want to uninstall this app?" for this APK (the person confirms). */
export async function removeThisApp(deps: FarewellDeps = nativeDeps): Promise<boolean> {
  const plugin = deps.plugin();
  if (!plugin) return false;
  try {
    await plugin.uninstallSelf();
    return true;
  } catch {
    return false;
  }
}
