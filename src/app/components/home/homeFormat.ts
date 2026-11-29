import { getLocale } from '@/lib/i18n';

/**
 * One clock per locale on Home (U1.8): "9 PM" / "9:30 PM" in English,
 * "21:00" elsewhere. Accepts "21:00", "21:00:00", "9 PM", "9:30pm".
 */
export function clockLabel(raw?: string | null): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m) return '';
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
