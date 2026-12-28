import { getLocale } from '@/lib/i18n';
import { formatClock } from '@/lib/clockFormat';

export { formatClock };

/**
 * AM and PM, or 24 hours: English, and another language on a device whose region writes it with AM and PM
 * (Spanish on a US phone). One answer for every time on screen and for the wheel that picks one (B9).
 */
export function twelveHourClock(): boolean {
  const lang = getLocale();
  if (lang === 'en') return true;
  if (typeof navigator === 'undefined') return false;
  const device = (navigator.languages ?? [navigator.language]).find((l) => l?.toLowerCase().split('-')[0] === lang);
  if (!device) return false;
  let twelve = regions.get(device);
  if (twelve === undefined) {
    try {
      twelve = !!new Intl.DateTimeFormat(device, { hour: 'numeric' }).resolvedOptions().hour12;
    } catch {
      twelve = false;
    }
    regions.set(device, twelve);
  }
  return twelve;
}
const regions = new Map<string, boolean>();

/**
 * A wall-clock time on screen, one clock per language (Part U · U1.8):
 * "9 PM" / "9:30 PM" on the 12-hour clock, else "21:00".
 * Accepts "21:00", "21:00:00", "9 PM", "9:30pm". '' when it isn't a time.
 * Keep the stored "HH:MM" for comparing and saving; format only what is shown.
 */
export function clockLabel(raw?: string | null): string {
  return formatClock(raw, twelveHourClock());
}


/** "7 PM–10 PM" / "19:00–22:00", the start alone without an end, '' without a start. */
export function clockRange(start?: string | null, end?: string | null): string {
  const a = clockLabel(start);
  const b = clockLabel(end);
  if (!a) return '';
  return b && b !== a ? `${a}–${b}` : a;
}
