import React, { useEffect, useRef, useState } from 'react';
import { WifiOff } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOfflineMark } from '@/lib/offlineMark';
import { useT } from '@/lib/i18n';

/** The marks now on the page, each on its button. */
const marks = new Map<HTMLElement, () => void>();
const lookAgain = () => marks.forEach((look) => look());

/** For the last button of the top bar: the bar ends at its side and would cut a mark that goes past it. */
export const MARK_AT_THE_EDGE = 'right-0 -bottom-1';

/** Is this mark's button what the user sees there (not under a page, not scrolled off)? */
function seen(mark: HTMLElement): boolean {
  const button = mark.parentElement;
  const box = button?.getBoundingClientRect();
  if (!button || !box || box.width === 0 || typeof document.elementFromPoint !== 'function') return false;
  const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  return !!top && button.contains(top);
}

/** Is there a mark in front of the user now? Then nothing else has to cover the page to say it. */
export const offlineMarkSeen = (): boolean => [...marks.keys()].some(seen);

/**
 * The mark itself, on the lower corner of a button (the bell's number has the upper one).
 * It takes no room. With two pages side by side only the first one shows it: said once is enough.
 */
export const OfflineDot: React.FC<{ className?: string }> = ({ className }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const [second, setSecond] = useState(false);
  useEffect(() => {
    const me = ref.current;
    if (!me) return;
    marks.set(me, () =>
      setSecond([...marks.keys()].some((m) => m !== me && !!(m.compareDocumentPosition(me) & Node.DOCUMENT_POSITION_FOLLOWING) && seen(m))),
    );
    lookAgain();
    // A page that slides in or out: once more when it has stopped.
    const settled = window.setTimeout(lookAgain, 600);
    window.addEventListener('resize', lookAgain);
    return () => {
      window.clearTimeout(settled);
      window.removeEventListener('resize', lookAgain);
      marks.delete(me);
      lookAgain();
      window.setTimeout(lookAgain, 600);
    };
  }, []);
  return (
    <span
      ref={ref}
      aria-hidden
      data-testid="offline-mark"
      className={cn(
        'absolute -bottom-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center bg-foreground text-background pointer-events-none',
        second && 'invisible',
        className,
      )}
    >
      {/* Its own size: a button sizes the icons inside it. */}
      <WifiOff className="!w-3 !h-3" />
    </span>
  );
};

/** For the button that carries it: its name says it too ("Back, offline"). */
export function useOfflineNamed(name: string, carries = true): { name: string; off: boolean } {
  const t = useT();
  const off = useOfflineMark() && carries;
  return { name: off ? t('{name}, offline', { name }) : name, off };
}
