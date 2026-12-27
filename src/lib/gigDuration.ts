/**
 * A gig's performance duration (events.performance_minutes, 247).
 *
 * Until the user sets it by hand, the duration is the time from start to end
 * (a show that ends after midnight counts the night), and it follows the times
 * when they change. Set by hand, it stays; the wizard then saves it.
 */

const toMinutes = (hhmm: string | null | undefined): number | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
};

/** Minutes from start to end, across midnight; null when either is missing or they are equal. */
export function windowMinutes(start: string | null | undefined, end: string | null | undefined): number | null {
  const s = toMinutes(start);
  const e = toMinutes(end);
  if (s == null || e == null) return null;
  let d = e - s;
  if (d < 0) d += 24 * 60;
  return d === 0 ? null : d;
}

/** The duration shown: the one set by hand, else the start-to-end time, else the fallback. */
export function performanceMinutes(
  manual: number | null | undefined,
  start: string | null | undefined,
  end: string | null | undefined,
  fallback = 120,
): number {
  if (manual != null && manual >= 0) return manual;
  return windowMinutes(start, end) ?? fallback;
}

/** The duration set by hand is longer than the time from start to end. */
export function longerThanWindow(minutes: number, start: string | null | undefined, end: string | null | undefined): boolean {
  const w = windowMinutes(start, end);
  return w != null && minutes > w;
}

/** "3 h 30 min", "45 min", "2 h": how hours are written, everywhere in the app. */
export function durationLabel(minutes: number, t: (s: string, v?: Record<string, string | number>) => string): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return t('{m} min', { m });
  if (m === 0) return t('{h} h', { h });
  return t('{h} h {m} min', { h, m });
}
