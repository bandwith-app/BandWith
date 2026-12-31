import { useEffect, useRef } from 'react';
import { App } from '@capacitor/app';
import { runBack, runLockBack, type BackMode } from '@/lib/backStack';
import { onWebBack } from '@/lib/webBack';

/**
 * The system's Back, handed to `back`: Android's button or gesture in the app, the browser's Back on the web. By
 * itself it closes what is on the back stack; with nothing to close, the screen does what it did without this.
 */
export function useBackWiring(isNative: boolean, back: (mode: BackMode) => boolean = runBack) {
  const latest = useRef(back);
  latest.current = back;

  useEffect(() => {
    if (!isNative) return;
    // Listening at all takes over Android's own Back: with nothing to close, it goes back in the web view as before.
    const handlerPromise = App.addListener('backButton', (e) => {
      // A key of the device's, which no page hears: somebody is here (nav/leftOpen.ts).
      window.dispatchEvent(new Event('bw-device-back'));
      if (!runLockBack() && !latest.current('native') && e?.canGoBack) window.history.back();
    });
    return () => {
      handlerPromise.then((h) => h.remove());
    };
  }, [isNative]);

  // Web build: the history entries webBack.ts keeps on top; with nothing left to close it leaves as usual.
  useEffect(() => {
    if (isNative) return;
    return onWebBack(() => runLockBack() || latest.current('web'));
  }, [isNative]);
}
