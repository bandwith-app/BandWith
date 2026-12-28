import { useCallback, useEffect, useRef, useState } from 'react';
import { offlineMarkSeen } from '@/app/components/bw/OfflineDot';
import type { SaveToast } from './useSaveToast';

/** The mark is on the page, and the page has stopped moving (OfflineDot looks again at 600 ms). */
const MARK_IS_THERE_MS = 700;
const SAID_FOR_MS = 6000;

/**
 * The offline bar's words while it waits for the next page (OfflineBanner). A message at the
 * bottom of Home lay over Live and Open, which is what someone with no signal at a gig wants to
 * press. So where the page has its mark ("Back, offline") the mark says it, and the words are
 * only read aloud; where no mark is in sight they are the small message. Back online: the same
 * way it was said that the signal went.
 *
 * `quiet`: the words for screen readers now (a status region that is always there), or ''.
 */
export function useSayOverPage(isOnline: boolean, setToast: React.Dispatch<React.SetStateAction<SaveToast | null>>): { say: (words: string | null) => void; quiet: string } {
  const [quiet, setQuiet] = useState('');
  const online = useRef(isOnline);
  online.current = isOnline;
  const toast = useRef<string | null>(null);
  /** How the lost signal was said: not yet, by the mark, or by the message. */
  const lost = useRef<'waiting' | 'mark' | 'message' | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const say = useCallback((words: string | null) => {
    window.clearTimeout(timer.current);
    const last = toast.current;
    const message = (text: string) => {
      setQuiet('');
      toast.current = text;
      const ours: SaveToast = { message: text, type: 'info', minimal: true, duration: SAID_FOR_MS };
      // The signal's words are the least there is to say: never over an error or something to tap (a clash
      // must not pass in silence), and once back, over no other message at all. The bar still says them.
      const back = online.current;
      setToast((now) => (now && now.message !== last && (back || now.type === 'error' || now.action) ? now : ours));
    };
    const aloud = (text: string) => {
      setQuiet(text);
      timer.current = window.setTimeout(() => setQuiet(''), SAID_FOR_MS);
    };
    if (!words) {
      // The bar says it now, or Live does.
      toast.current = null;
      lost.current = null;
      setQuiet('');
      setToast((now) => (now && now.message === last ? null : now));
    } else if (!online.current) {
      lost.current = 'waiting';
      timer.current = window.setTimeout(() => {
        const marked = offlineMarkSeen();
        lost.current = marked ? 'mark' : 'message';
        if (marked) aloud(words);
        else message(words);
      }, MARK_IS_THERE_MS);
    } else {
      const how = lost.current;
      lost.current = null;
      if (how === 'mark') aloud(words);
      // Gone and back in less than a second: nothing was said, nothing is.
      else if (how !== 'waiting') message(words);
    }
  }, [setToast]);
  return { say, quiet };
}
