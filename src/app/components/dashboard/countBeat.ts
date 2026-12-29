import { useSyncExternalStore } from 'react';

/**
 * The count of the count-in now: worked out in one place (StageCountIn, on
 * the shared clock), read by the bar at the bottom of Live (StageV2).
 */
export interface CountBeat {
  /** "1", "2"…; '' before the first, or not shown on this device. */
  label: string;
  /** Two bars: "Bar 1 of 2". */
  note: string;
  /** The last bar before the band comes in. */
  last: boolean;
  /** When this beat falls, on this phone's clock. */
  at: number;
}

export type BarBeat = Pick<CountBeat, 'label' | 'note' | 'at'> & {
  /** The song's first chord, on the bar that leads to it. */
  first: string | null;
};

let beat: BarBeat | null = null;
const listeners = new Set<() => void>();

/** Null: nothing counts. */
export function setCountBeat(next: BarBeat | null) {
  if (next === beat) return;
  if (next && beat && next.label === beat.label && next.note === beat.note && next.first === beat.first && next.at === beat.at) return;
  beat = next;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const useCountBeat = () => useSyncExternalStore(subscribe, () => beat, () => null);

/** A bar that says the count is on screen, nothing over it (StageV2Transport, `data-count-bar`). */
export const barOnScreen = (): boolean =>
  Array.from(document.querySelectorAll('[data-count-bar]')).some((b) => {
    const r = b.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const at = document.elementFromPoint?.(r.left + r.width / 2, r.top + r.height / 2);
    return !!at && b.contains(at);
  });
