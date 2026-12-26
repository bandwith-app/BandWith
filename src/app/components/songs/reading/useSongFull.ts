/**
 * Two columns (tablet on its side, computer): the song read beside its list, or the whole window for it
 * (3.35). Play, or a tap on the page, gives it the window; "Back to the list" takes it back. Kept outside
 * the page: in a setlist the next song is another page, and it stays full.
 */
import React from 'react';
import { useFoldPanes, useRailLayout } from '@/lib/deviceRegions';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';

let full = false;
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

/** `can`: there is a list beside this page, and no fold down the middle of the window. */
export function useSongFull(pane: boolean): { can: boolean; full: boolean } {
  const asked = React.useSyncExternalStore(subscribe, () => full, () => false);
  const { twoPane } = useRailLayout();
  const fold = useFoldPanes();
  const laptop = useLaptopPose();
  const can = pane && twoPane && !fold && !laptop;
  return { can, full: can && asked };
}
