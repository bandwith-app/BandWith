import { builtinText } from '@/lib/i18n/builtins';

/**
 * A venue still to be decided: empty, or the placeholder "TBD" (as older
 * quotes saved it, or in the app's language). Saved empty; shown as the
 * translated "TBD" on the client's page and PDF.
 */
export const isTbdVenue = (v?: string | null): boolean => {
  const s = (v || '').trim();
  return !s || s.toUpperCase() === 'TBD' || s === builtinText('TBD');
};
