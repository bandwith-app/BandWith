import React from 'react';
import { showAppToast } from '@/lib/appToast';
import { deviceAccount } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { queueLiveOp } from '@/lib/liveOutbox';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { sendKeys } from '@/lib/services/liveOutboxApi';
import { SET_KEY_EVENT, type SetKeyOp } from '@/lib/songPage/setKeyOutbox';

/** A semitone after the other is one change: sent once the finger has stopped, or at once on Done. */
export const KEY_REST_MS = 600;

export type SetKeyRow = Pick<SetKeyOp, 'rowId' | 'bandId' | 'title' | 'set' | 'own'>;

/**
 * A key for one setlist: on screen and on this device at once, sent a moment later. Closed before the
 * server has it, it goes when the app opens again (useLiveOutboxFlush); not taken, `show` puts back the
 * one it has now, and the app says so. `sendNow`: the sheet closes.
 */
export function useSetKeySaver(show: (rowId: string, key: string | null) => void) {
  const now = React.useRef(show);
  now.current = show;
  const timer = React.useRef<number | undefined>(undefined);
  const sendNow = React.useCallback(() => {
    window.clearTimeout(timer.current);
    void sendKeys();
  }, []);

  React.useEffect(() => {
    const answered = (e: Event) => {
      const { rowId, key } = (e as CustomEvent<{ rowId: string; key: string | null }>).detail;
      now.current(rowId, key);
    };
    const hidden = () => document.visibilityState === 'hidden' && sendNow();
    window.addEventListener(SET_KEY_EVENT, answered);
    window.addEventListener('pagehide', sendNow);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener(SET_KEY_EVENT, answered);
      window.removeEventListener('pagehide', sendNow);
      document.removeEventListener('visibilitychange', hidden);
      sendNow();
    };
  }, [sendNow]);

  const change = React.useCallback(
    (row: SetKeyRow, was: string | null, key: string | null) => {
      if (!getIsNetworkOnline()) {
        showAppToast(t('You’re offline. The key of a setlist is changed for the whole band: try again with a connection.'), 'info');
        return;
      }
      const me = deviceAccount();
      // Not kept on the device (it is full): not made, so nothing is shown that could be lost.
      if (!me || !queueLiveOp(me, { kind: 'setKey', ...row, was, key })) {
        showAppToast(t('Could not change the key in this setlist. Try again.'), 'error');
        return;
      }
      now.current(row.rowId, key);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(sendNow, KEY_REST_MS);
    },
    [sendNow],
  );
  return { change, sendNow };
}
