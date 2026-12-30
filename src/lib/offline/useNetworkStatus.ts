import { useState, useEffect, useCallback, useRef } from 'react';
import { offlineQueueUser, processSyncQueue, subscribeToSyncQueue, syncPassDone, type AnswerRow, type DroppedMutation, type QueuedRsvp, type SyncResult } from './syncQueue';
import { justBack } from './onlineToSay';
import { SYNC_NOW_EVENT, type SyncNowRequest } from './syncNow';
import { SERVER_BACK, getIsNetworkOnline, probeServer, setDeviceNetworkState, subscribeNetworkStatus } from './networkState';

export { isOfflineError } from './networkErrors';

export interface NetworkStatus {
  isOnline: boolean;
  wasOffline: boolean;
  pendingSyncCount: number;
  /** Of those, the ones the server rejected that wait for their retry time (not sent now). */
  retryLaterCount: number;
  /** Manual sync: retries rejected changes straight away. */
  triggerSync: () => Promise<SyncResult>;
}

/** While online with changes waiting, look again this often (each mutation keeps its own backoff). */
const PENDING_RECHECK_MS = 60_000;
/**
 * Offline after a save or read that hung, while the device says it's
 * online: ask the server this often (Codex review 12-13 A4).
 */
export const SERVER_PROBE_MS = 15_000;

export { getIsNetworkOnline, reportNetworkStatus } from './networkState';

export const useNetworkStatus = (
  onSyncSuccess?: (msg: string) => void,
  onSyncDropped?: (dropped: DroppedMutation[]) => void,
  /** Invite answers made offline that reached the server: tell the admins now (C-14). */
  onRsvpsSent?: (sent: QueuedRsvp[]) => void,
  /** The user's own answers as the server has them after the replay (Codex rev4 of #703 #4 #5). */
  onRsvpRows?: (rows: AnswerRow[]) => void,
): NetworkStatus => {
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });
  const [wasOffline, setWasOffline] = useState<boolean>(false);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [retryLaterCount, setRetryLaterCount] = useState<number>(0);
  const retryAtRef = useRef<number[]>([]);
  const countRetryLater = useCallback(() => {
    const now = Date.now();
    setRetryLaterCount(retryAtRef.current.filter((t) => t > now).length);
  }, []);
  const isInitialMount = useRef(true);

  // Callers pass inline callbacks: keep the latest ones in refs so the sync
  // triggers stay stable and only run on mount, reconnect, timer or tap.
  const onSyncSuccessRef = useRef(onSyncSuccess);
  const onSyncDroppedRef = useRef(onSyncDropped);
  onSyncSuccessRef.current = onSyncSuccess;
  onSyncDroppedRef.current = onSyncDropped;
  const onRsvpsSentRef = useRef(onRsvpsSent);
  onRsvpsSentRef.current = onRsvpsSent;
  const onRsvpRowsRef = useRef(onRsvpRows);
  onRsvpRowsRef.current = onRsvpRows;

  const runSync = useCallback(async (force: boolean) => {
    const result = await processSyncQueue(
      (msg) => onSyncSuccessRef.current?.(msg),
      force ? { force: true } : undefined
    );
    // Another account signed in while the pass ran: what it sent is not this account's to show,
    // roll back or tell the admins about (Codex rev5 of #703 #5).
    if (result.owner !== undefined && result.owner !== offlineQueueUser()) return result;
    if (result.droppedMutations.length > 0) onSyncDroppedRef.current?.(result.droppedMutations);
    if (result.rsvpsSent?.length) onRsvpsSentRef.current?.(result.rsvpsSent);
    // Last: the server's answer wins over the one rolled back above.
    if (result.rsvpRows?.length) onRsvpRowsRef.current?.(result.rsvpRows);
    return result;
  }, []);

  // Coming back after a hung request runs a pass (handleStatusChange); a
  // "Try again" tap makes it a forced one and answers with its result.
  const forceRecovery = useRef(false);
  const recoverySync = useRef<Promise<SyncResult> | null>(null);

  // "Send now" / "Try again": after a hung request the app may think it's
  // offline while the device is not; ask the server first (A4). Fully
  // online, it sends at once (no probe).
  const triggerSync = useCallback(async () => {
    const deviceUp = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (deviceUp && !getIsNetworkOnline()) {
      forceRecovery.current = true;
      recoverySync.current = null;
      try {
        await probeServer();
      } finally {
        forceRecovery.current = false;
      }
      if (recoverySync.current) return recoverySync.current;
    }
    return runSync(true);
  }, [runSync]);

  // Subscribe to pending queue mutations
  useEffect(() => {
    const unsubscribe = subscribeToSyncQueue((count, retryAt = []) => {
      setPendingSyncCount(count);
      retryAtRef.current = retryAt;
      countRetryLater();
    });
    return unsubscribe;
  }, [countRetryLater]);

  // Listen to programmatic network status reports & window online/offline events
  useEffect(() => {
    let reported = typeof navigator === 'undefined' || navigator.onLine !== false;
    const handleStatusChange = (online: boolean) => {
      const wasDown = !reported;
      reported = online;
      setIsOnline(online);
      if (!online) {
        setWasOffline(true);
      } else if (wasDown) {
        // The server answered again after a hung request (A4): the waiting
        // changes go now, as on the device's own `online` event.
        countRetryLater();
        recoverySync.current = runSync(forceRecovery.current);
      }
    };
    const unsubscribeStatus = subscribeNetworkStatus(handleStatusChange);

    const handleOnline = async (e: Event) => {
      // Our own, after a hung request: handleStatusChange has run the waiting changes.
      if ((e as CustomEvent<unknown>).detail === SERVER_BACK) return;
      setDeviceNetworkState(true);
      reported = true;
      setIsOnline(true);
      // Back online: which waiting changes go now, which wait for their retry time.
      countRetryLater();
      if (!isInitialMount.current) {
        setWasOffline(true);
        // Process offline mutation queue automatically on reconnect
        await runSync(false);
      }
    };

    const handleOffline = () => {
      setDeviceNetworkState(false);
      reported = false;
      setIsOnline(false);
      setWasOffline(true);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial sync check if starting online with pending mutations
    if (navigator.onLine) {
      void runSync(false);
    }
    isInitialMount.current = false;

    return () => {
      unsubscribeStatus();
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [runSync, countRetryLater]);

  // A save kept behind an earlier waiting change, with signal: both go now (eventEdits, 282).
  useEffect(() => {
    // Not forced: other changes keep their retry times (each try counts towards giving up). A pass
    // already running is waited for: it started before this save was kept.
    const now = (e: Event) => {
      const asked = (e as CustomEvent<SyncNowRequest | null>).detail;
      const run = syncPassDone(30_000).then(() => runSync(!!asked?.force));
      if (asked) asked.run = run;
    };
    window.addEventListener(SYNC_NOW_EVENT, now);
    return () => window.removeEventListener(SYNC_NOW_EVENT, now);
  }, [runSync]);

  // Rejected changes wait in backoff; look again periodically while there is work.
  useEffect(() => {
    if (!isOnline || pendingSyncCount === 0) return;
    const id = setInterval(() => { void runSync(false); }, PENDING_RECHECK_MS);
    return () => clearInterval(id);
  }, [isOnline, pendingSyncCount, runSync]);

  // Offline from a hung request while the device is online: no `online`
  // event will come, so ask the server now and then (A4). An answer sets
  // the state back (networkState), which runs the waiting changes.
  useEffect(() => {
    if (isOnline) return;
    const id = setInterval(() => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void probeServer();
    }, SERVER_PROBE_MS);
    // In front again, or lost just then (a request hung while the app was away): at once, and once more before it is
    // said (onlineToSay.ts): the first may go before the phone's own network is up.
    let again: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      if (document.visibilityState !== 'hidden' && navigator.onLine !== false) void probeServer();
    };
    const seen = () => {
      clearTimeout(again);
      ask();
      if (document.visibilityState !== 'hidden') again = setTimeout(ask, 4_000);
    };
    if (justBack()) seen();
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearInterval(id);
      clearTimeout(again);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [isOnline]);

  return {
    isOnline,
    wasOffline,
    pendingSyncCount,
    retryLaterCount,
    triggerSync,
  };
};
