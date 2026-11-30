import { getLocale } from '@/lib/i18n';

/**
 * A wall-clock time on screen, one clock per language (Part U · U1.8):
 * English "9 PM" / "9:30 PM", every other language "21:00".
 * Accepts "21:00", "21:00:00", "9 PM", "9:30pm". '' when it isn't a time.
 * Keep the stored "HH:MM" for comparing and saving; format only what is shown.
 */
export function clockLabel(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m || (m[2] === undefined && !m[3])) return '';
  let h = parseInt(m[1], 10);
  const min = m[2] ?? '00';
  const ampm = m[3]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h > 23 || Number(min) > 59) return '';
  if (getLocale() !== 'en') return `${String(h).padStart(2, '0')}:${min}`;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return min === '00' ? `${h12} ${suffix}` : `${h12}:${min} ${suffix}`;
}

/** "7 PM–10 PM" / "19:00–22:00", the start alone without an end, '' without a start. */
export function clockRange(start?: string | null, end?: string | null): string {
  const a = clockLabel(start);
  const b = clockLabel(end);
  if (!a) return '';
  return b && b !== a ? `${a}–${b}` : a;
}
