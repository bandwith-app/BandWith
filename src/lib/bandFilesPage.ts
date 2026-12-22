/**
 * The band's files page (audit 12-15 D-20). Mounted once (AuthenticatedApp),
 * opened with openBandFiles() from the band's places and the Academy.
 */
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';

interface PageState {
  /** The band whose files to list; else the selected band. */
  bandId?: string | null;
}

let state: PageState | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const openBandFiles = (bandId?: string | null) => {
  state = { bandId };
  emit();
};
export const closeBandFiles = () => {
  state = null;
  emit();
};
// Its account left: the next one never finds it open.
onDeviceAccountLeaves(closeBandFiles);
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useBandFilesPage = () => useSyncExternalStore(subscribe, () => state, () => state);
