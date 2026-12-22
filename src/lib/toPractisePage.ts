/**
 * The To practice page (plan live v2 Q4): every song with open rehearsal
 * notes for me, the ones on my Home and the ones I hid. Mounted once
 * (AuthenticatedApp), opened from Home "See all", the Repertoire and the
 * song page.
 */
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';

export type PractiseFilter = 'home' | 'hidden';
interface PageState {
  filter: PractiseFilter;
  /** The band whose notes to list (Home's band); else the selected band. */
  bandId?: string | null;
}

let state: PageState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const openToPractise = (filter: PractiseFilter = 'home', bandId?: string | null) => {
  state = { filter, bandId };
  emit();
};
/** On Home or Hidden, chosen on the page: come back to it later, it is the one shown. */
export const showToPractise = (filter: PractiseFilter) => {
  if (state && state.filter !== filter) openToPractise(filter, state.bandId);
};
export const closeToPractise = () => {
  state = null;
  emit();
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(closeToPractise);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useToPractisePage = () => useSyncExternalStore(subscribe, () => state, () => state);
