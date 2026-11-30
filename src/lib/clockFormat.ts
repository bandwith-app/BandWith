/** No app imports: the public pages (/quote.html) use it with their own language. */

/** src/lib/clock.ts's clockLabel for a page with its own language (the client's /quote.html): `english` picks the 12-hour clock. */
export function formatClock(raw: string | null | undefined, english: boolean): string {
  if (!raw) return '';
  const m = String(raw).trim().match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([AaPp][Mm])?$/);
  if (!m || (m[2] === undefined && !m[3])) return '';
  let h = parseInt(m[1], 10);
  const min = m[2] ?? '00';
  const ampm = m[3]?.toUpperCase();
  if (ampm === 'PM' && h < 12) h += 12;
  if (ampm === 'AM' && h === 12) h = 0;
  if (h > 23 || Number(min) > 59) return '';
  if (!english) return `${String(h).padStart(2, '0')}:${min}`;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return min === '00' ? `${h12} ${suffix}` : `${h12}:${min} ${suffix}`;
}
