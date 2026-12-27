import { useEffect, useRef } from 'react';
import type { StageRegia } from './useStageRegia';

/** Play from outside undoes a Pause from outside no older than this. */
export const UNDO_MS = 120_000;

interface Band {
  paused?: boolean;
  press: () => void;
}
const clock = () => performance.timeOrigin + performance.now();
const isPaused = (regia?: StageRegia | null, band?: Band) => (band ? !!band.paused : regia?.status === 'paused');

/**
 * Pause and play from outside the app while this device plays for the stage: the lock screen, a headset, the
 * computer's keys. `band`: rehearsals, where the file and the band pause and resume together.
 *
 * A key isn't always a person. A cable pulled out or a speaker gone may send a pause: then this device goes silent
 * and the band goes on. A car or a speaker may send a play when it connects: play only undoes a pause that came from
 * outside, of the same song, to the same output (known), within UNDO_MS. Anything else starts nothing.
 */
export function useRegiaMediaKeys(regia: StageRegia | null | undefined, band?: Band) {
  const now = useRef({ regia, band });
  now.current = { regia, band };
  /** The pause that came from outside, until something else happens. */
  const undo = useRef<{ song: string | null; output: string; at: number; seen: boolean } | null>(null);
  const paused = isPaused(regia, band);
  useEffect(() => {
    if (!undo.current) return;
    if (paused) undo.current.seen = true;
    else if (undo.current.seen) undo.current = null;
  }, [paused]);
  const on = !!regia?.on && regia.loadedId != null;
  useEffect(() => {
    const media = typeof navigator === 'undefined' ? undefined : navigator.mediaSession;
    if (!on || !media) return;
    let live = true;
    // One after the other, each looked at first.
    let last: Promise<unknown> = Promise.resolve();
    const set = (action: 'play' | 'pause', handler: (() => Promise<void>) | null) => {
      try {
        media.setActionHandler(action, handler && (() => void (last = last.then(handler).catch(() => undefined))));
      } catch {
        /* an action this browser doesn't know */
      }
    };
    set('pause', async () => {
      const { regia: was, band: bandWas } = now.current;
      if (!live || !was || was.status !== 'playing' || isPaused(was, bandWas)) return;
      const { steady, output } = await was.lookAtOutput();
      const { regia: r, band: b } = now.current;
      if (!live || !r || r.loadedId !== was.loadedId || r.status !== 'playing' || isPaused(r, b)) return;
      if (!steady) {
        r.goSilent();
        return;
      }
      undo.current = output == null ? null : { song: r.loadedId, output, at: clock(), seen: false };
      if (b) b.press();
      else r.pause();
    });
    set('play', async () => {
      const u = undo.current;
      const { regia: was } = now.current;
      if (!live || !u || !was || clock() - u.at > UNDO_MS) return;
      const { steady, output } = await was.lookAtOutput();
      const { regia: r, band: b } = now.current;
      if (!live || undo.current !== u || !steady || output !== u.output || !r || r.loadedId !== u.song || !isPaused(r, b)) return;
      undo.current = null;
      if (b) b.press();
      else void r.toggle();
    });
    return () => {
      live = false;
      undo.current = null;
      set('pause', null);
      set('play', null);
    };
  }, [on]);
}
