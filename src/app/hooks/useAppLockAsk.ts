import { useCallback, useEffect, useState } from 'react';
import { appLockAskDue, getDeviceAuthInfo, setAppLockEnabled, useAppLockEnabled, type DeviceAuthKind } from '@/lib/appLock';

export interface AppLockAsk {
  /** The question is due: native, never answered here, and the phone can check its owner. */
  due: boolean;
  /** What the phone asks for (Face ID, a fingerprint…), for the sheet's words. */
  kind: DeviceAuthKind;
  asking: boolean;
  show: () => void;
  answer: (on: boolean) => void;
  dismiss: () => void;
}

/**
 * UX audit 12-15, E-12: the app lock is a yes the user gives, once, after the
 * first sign-in on a phone. "Not now" stores off (Settings can turn it on);
 * closing the sheet asks again on the next launch.
 */
export function useAppLockAsk(): AppLockAsk {
  const enabled = useAppLockEnabled();
  const [kind, setKind] = useState<DeviceAuthKind>('none');
  const [canCheck, setCanCheck] = useState(false);
  const [asking, setAsking] = useState(false);
  const [closed, setClosed] = useState(false);
  const pending = appLockAskDue();
  useEffect(() => {
    if (!pending) return;
    let live = true;
    void getDeviceAuthInfo()
      .then((info) => {
        if (!live) return;
        setKind(info.kind);
        setCanCheck(info.canCheck);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [pending]);
  // `enabled` re-reads the stored answer when Settings changes it meanwhile.
  const due = !closed && pending && canCheck && !enabled;
  const show = useCallback(() => setAsking(true), []);
  const answer = useCallback((on: boolean) => {
    setAsking(false);
    setClosed(true);
    setAppLockEnabled(on);
  }, []);
  const dismiss = useCallback(() => {
    setAsking(false);
    setClosed(true);
  }, []);
  return { due, kind, asking, show, answer, dismiss };
}

/** Open 1.5 s after nothing blocks it (the analytics question goes first), hidden while something does. */
export function useAppLockAskOpen(ask: AppLockAsk, blocked: boolean): boolean {
  const { due, show } = ask;
  useEffect(() => {
    if (blocked || !due) return;
    const timer = window.setTimeout(show, 1500);
    return () => window.clearTimeout(timer);
  }, [blocked, due, show]);
  return ask.asking && ask.due && !blocked;
}
