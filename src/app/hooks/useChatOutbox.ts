import { useEffect } from 'react';
import { flushChatOutbox, listChatOutbox } from '@/lib/chatOutbox';
import { onAppResume } from '@/lib/appResume';

const RETRY_MS = 30_000;

/**
 * Chat messages written offline go out with the chat closed too: at start,
 * when the signal comes back and when the app comes to the front (main,
 * #291 r4), and every half minute while one waits: a request lost with the
 * phone still online brings no `online` event. Mounted once for the signed-in
 * person; flushChatOutbox also checks the session before each send, so A's messages never go out as B.
 */
export function useChatOutboxFlush(userId?: string | null) {
  useEffect(() => {
    if (!userId) return;
    let going = false;
    const go = async () => {
      if (going) return;
      going = true;
      try {
        await send();
      } finally {
        going = false;
      }
    };
    const send = async () => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if ((await listChatOutbox(userId)).some((x) => x.refused === undefined)) await flushChatOutbox(userId);
    };
    const kick = () => void go();
    kick();
    window.addEventListener('online', kick);
    const offResume = onAppResume(kick);
    const timer = window.setInterval(kick, RETRY_MS);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', kick);
      offResume();
    };
  }, [userId]);
}
