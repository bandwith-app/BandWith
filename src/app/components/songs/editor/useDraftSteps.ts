import React from 'react';
import type { SongDraft } from '@/lib/songDraft';
import { withoutStep, type DraftStep } from '../useSongEdit';

/** Keys this close together are one step. */
const TYPING_MS = 900;
const MAX_STEPS = 50;

/**
 * Undo in the editor's Lyrics & chords and Chart: each change is a step, words
 * typed in one go are one, the last 50 are kept. Another tab starts over (the
 * changes stay). A step whose field was changed since by something else (a
 * bandmate's version taken, Discard) can't be undone over it.
 */
export function useDraftSteps(draft: SongDraft, setDraft: React.Dispatch<React.SetStateAction<SongDraft>>) {
  const [steps, setSteps] = React.useState<DraftStep[]>([]);
  const typedAt = React.useRef(0);
  /** `typing`: letters go with the ones just typed; 'first': the first ones somewhere else. */
  const change = (to: Partial<SongDraft>, typing: boolean | 'first' = false) => {
    const keys = Object.keys(to) as (keyof SongDraft)[];
    if (!keys.some((k) => to[k] !== draft[k])) return;
    const now = Date.now();
    const last = steps[steps.length - 1];
    const goesOn = typing === true && !!last && now - typedAt.current < TYPING_MS && keys.every((k) => k in last.to && last.to[k] === draft[k]) && Object.keys(last.to).length === keys.length;
    typedAt.current = typing ? now : 0;
    if (goesOn) setSteps([...steps.slice(0, -1), { from: last.from, to }]);
    else setSteps([...steps.slice(1 - MAX_STEPS), { from: Object.fromEntries(keys.map((k) => [k, draft[k]])) as Partial<SongDraft>, to }]);
    setDraft((d) => ({ ...d, ...to }));
  };
  const last = steps[steps.length - 1];
  const canUndo = !!last && (Object.keys(last.to) as (keyof SongDraft)[]).some((k) => JSON.stringify(last.to[k]) === JSON.stringify(draft[k]));
  return {
    change,
    canUndo,
    undo: () => {
      if (!last || !canUndo) return;
      typedAt.current = 0;
      setDraft((d) => withoutStep(d, last));
      setSteps(steps.slice(0, -1));
    },
    /** Starts over; `with_`: from this one step (an import that opened the tab). */
    reset: React.useCallback((first?: DraftStep) => {
      typedAt.current = 0;
      setSteps(first ? [first] : []);
    }, []),
  };
}
export type DraftSteps = ReturnType<typeof useDraftSteps>;
