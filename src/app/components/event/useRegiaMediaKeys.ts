import { useEffect, useRef } from 'react';
import type { StageRegia } from './useStageRegia';

/**
 * Pause and play from outside the app while this device plays for the stage: the lock screen, a headset, the
 * computer's keys. They do what the card's button does, so a pause pressed there is one somebody asked for and
 * is never taken for a call. `band`: rehearsals, where the file and the band pause and resume together.
 */
export function useRegiaMediaKeys(regia: StageRegia | null | undefined, band?: { paused?: boolean; press: () => void }) {
  const now = useRef({ regia, band });
  now.current = { regia, band };
  const on = !!regia?.on && regia.loadedId != null;
  useEffect(() => {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaSession;
    if (!on || !media) return;
    const set = (action: 'play' | 'pause', handler: (() => void) | null) => {
      try {
        media.setActionHandler(action, handler);
      } catch {
        /* an action this browser doesn't know */
      }
    };
    set('pause', () => {
      const { regia: r, band: b } = now.current;
      if (b && !b.paused) b.press();
      else if (r?.status === 'playing') r.pause();
    });
    set('play', () => {
      const { regia: r, band: b } = now.current;
      if (r?.silenced) void r.toggle();
      else if (b?.paused) b.press();
      else if (r?.status === 'paused') void r.toggle();
    });
    return () => {
      set('pause', null);
      set('play', null);
    };
  }, [on]);
}
