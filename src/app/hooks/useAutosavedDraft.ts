import { useEffect, useRef, type RefObject } from 'react';

/**
 * New gig and New rehearsal keep themselves while they are typed (Dec 20 feedback 24): a moment after each change,
 * and at once when the page is hidden or reloaded, so a reload or the phone closing the app finds the draft on Home.
 */
export function useAutosavedDraft({ on, typed, persist }: {
  /** Something is typed, and it is a form that has drafts. */
  on: boolean;
  /** What is typed: another value, another save. */
  typed: string;
  persist: () => unknown;
}): {
  /** Set it once created, saved as a draft or discarded: nothing more is kept. */
  doneRef: RefObject<boolean>;
  /** It was kept at least once. */
  autosavedRef: RefObject<boolean>;
} {
  const doneRef = useRef(false);
  const autosavedRef = useRef(false);
  const keep = () => {
    if (doneRef.current) return;
    persist();
    autosavedRef.current = true;
  };
  const keepRef = useRef(keep);
  keepRef.current = keep;
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => keepRef.current(), 800);
    return () => clearTimeout(timer);
  }, [on, typed]);
  useEffect(() => {
    if (!on) return;
    const flush = () => keepRef.current();
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    // The browser asks before a reload or closing the tab (and the draft is kept).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      flush();
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [on]);
  return { doneRef, autosavedRef };
}
