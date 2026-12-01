import { getLocale } from '@/lib/i18n';
import { formatClock } from '@/lib/clockFormat';

export { formatClock };

/**
 * A wall-clock time on screen, one clock per language (Part U · U1.8):
 * English "9 PM" / "9:30 PM", every other language "21:00".
 * Accepts "21:00", "21:00:00", "9 PM", "9:30pm". '' when it isn't a time.
 * Keep the stored "HH:MM" for comparing and saving; format only what is shown.
 */
export function clockLabel(raw?: string | null): string {
  return formatClock(raw, getLocale() === 'en');
}


/** "7 PM–10 PM" / "19:00–22:00", the start alone without an end, '' without a start. */
export function clockRange(start?: string | null, end?: string | null): string {
  const a = clockLabel(start);
  const b = clockLabel(end);
  if (!a) return '';
  return b && b !== a ? `${a}–${b}` : a;
}
