/**
 * English text of notices the app writes (case 309: one time format).
 *
 * The app stores a notice's English text; the database writes it again in
 * the reader's language (090 / 273) from the HH:MM kept in its data. So the
 * English text uses the English clock ("8 PM"), like every English screen,
 * never "20:00".
 */
import { formatClock } from './clockFormat';
import { parseLocalDate } from './dates';

/** "Sun, Dec 13" (English), or the text as given when it isn't a date. */
export function englishDay(date: string): string {
  const day = parseLocalDate(String(date).slice(0, 10));
  return isNaN(day.getTime()) ? date : day.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

/** "8 PM", "8:30 PM"; '' without a time. */
export const englishClock = (time: string | null | undefined): string => formatClock(time, true);

/** "Sun, Dec 13 at 8 PM", the day alone without a time. */
export function englishWhen(date: string, time: string | null | undefined): string {
  const clock = englishClock(time);
  return clock ? `${englishDay(date)} at ${clock}` : englishDay(date);
}

/** The schedule-conflict notice to a band's admins. */
export function conflictNoticeBody(who: string, ev: { date: string; time?: string | null; title?: string | null } | null): string {
  if (!ev) return `${who} is booked elsewhere.`;
  return `${who} is booked elsewhere on ${englishWhen(ev.date, ev.time)}${ev.title ? ` (${ev.title})` : ''}.`;
}

/**
 * A notice written before (its English text says "at 20:00"): the same in the
 * English clock ("at 8 PM"). Only "at HH:MM", and the server's "Sat 26 Dec" and
 * "· 22:00–01:00" (before 323) and "Tue, Sep 01" (before 341), so nothing else is touched.
 */
export function englishClockInText(text: string): string {
  return text
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) 0?(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, '$1, $3 $2')
    .replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) 0(\d)\b/g, '$1, $2 $3')
    .replace(/\bat (\d{1,2}:\d{2})(?::\d{2})?(?![\d:]|\s*[AP]M)/g, (all, hhmm: string) => {
      const clock = englishClock(hhmm);
      return clock ? `at ${clock}` : all;
    })
    .replace(/· (\d{2}:\d{2})(?:–(\d{2}:\d{2}))?(?![\d:]| [AP]M)/g, (all, from: string, to?: string) => {
      const [a, b] = [englishClock(from), englishClock(to)];
      return a && (!to || b) ? `· ${a}${b ? `–${b}` : ''}` : all;
    });
}
