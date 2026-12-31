import { useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import type { AcademyTarget } from '@/lib/academy';
import type { LegalDoc } from '@/app/components/legal/LegalSheet';

/**
 * The guide or a legal text a notification closed, asked again by Back. The page that had opened it (a help button,
 * Options) may be gone or drawn anew by then, so it is shown by itself (ReadAgain.tsx).
 */
export type Reading = { guide: AcademyTarget } | { legal: LegalDoc } | null;

let reading: Reading = null;
const watching = new Set<() => void>();
export const readAgain = (next: Reading): void => {
  reading = next;
  watching.forEach((f) => f());
};
onDeviceAccountLeaves(() => readAgain(null));
const watch = (f: () => void) => {
  watching.add(f);
  return () => {
    watching.delete(f);
  };
};
export const useReading = (): Reading => useSyncExternalStore(watch, () => reading, () => null);
