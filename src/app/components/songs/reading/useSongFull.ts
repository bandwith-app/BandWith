/**
 * Two columns (tablet on its side, computer): the song read beside its list, or the whole window for it
 * (3.35). Play, or a tap on the page, gives it the window; "Back to the list" takes it back. Kept outside
 * the page: in a setlist the next song is another page, and it stays full.
 * A tablet held upright: the song slides over its list; playing, it has the whole window there too, and its
 * arrow is Back: the list is one tap away.
 */
import React from 'react';
import { useFoldPanes, useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';

let full = false;
let behind = false;
const listeners = new Set<() => void>();

export const setSongFull = (on: boolean): void => {
  if (full === on) return;
  full = on;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/**
 * A gig, a chat, a notification's page opened over this one, in the song's own column: the list and what is
 * beside it are both in sight again. Back from it, the song has its whole window as before.
 */
export function useSongBehind(on: boolean): void {
  React.useLayoutEffect(() => {
    if (!on) return;
    const say = (is: boolean) => {
      behind = is;
      listeners.forEach((l) => l());
    };
    say(true);
    return () => say(false);
  }, [on]);
}

/** `can`: there is a list beside this page, and no fold down the middle of the window. */
export function useSongFull(pane: boolean): { can: boolean; full: boolean } {
  const asked = React.useSyncExternalStore(subscribe, () => full && !behind, () => false);
  const { twoPane, wide } = useRailLayout();
  const fold = useFoldPanes();
  const laptop = useLaptopPose();
  const can = pane && !laptop && (twoPane ? !fold : wide);
  return { can, full: can && asked };
}
