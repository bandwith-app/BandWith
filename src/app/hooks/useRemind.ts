import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWaiting, sendReminder, type RemindKind, type Waiting } from '@/lib/services/remind';

export interface Remind {
  /** Null: not known, so nothing is offered. */
  waiting: Waiting[] | null;
  sending: boolean;
  failed: boolean;
  send: () => Promise<void>;
}

/** Who hasn't answered, for the admins (350). `key` changes when an answer came in: read again. */
export function useRemind(kind: RemindKind, id: string | null | undefined, enabled: boolean, key = ''): Remind {
  const [read, setRead] = useState<{ id: string; waiting: Waiting[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const on = enabled && !!id;
  const turn = useRef(0);
  const load = useCallback(async () => {
    if (!on || !id) return;
    const mine = ++turn.current;
    const waiting = await fetchWaiting(kind, id);
    if (waiting && mine === turn.current) setRead({ id, waiting });
  }, [on, kind, id]);
  useEffect(() => {
    setFailed(false);
    void load();
    const again = () => { if (document.visibilityState === 'visible') void load(); };
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', again);
    return () => {
      turn.current++;
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', again);
    };
  }, [load, key]);
  const send = useCallback(async () => {
    if (!on || !id) return;
    setSending(true);
    setFailed(false);
    const res = await sendReminder(kind, id);
    setFailed(!res);
    // Another leader may have been first: what the server says now is what is shown.
    await load();
    setSending(false);
  }, [on, kind, id, load]);
  return { waiting: on && read?.id === id ? read.waiting : null, sending, failed, send };
}
