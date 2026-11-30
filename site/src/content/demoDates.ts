/**
 * The rehearsal poll's days (its hero, its demo, its og card). The poll is
 * open, so its days are always to come: next week's Tuesday, Wednesday and
 * Thursday in New York, vote by the Monday before. Worked out when the site
 * is built (heroUi.ts, so the HTML and the og card have them) and again in
 * the browser (ui/pollDays.ts, ui/demos/rehearsals-polls.ts), so a page built
 * weeks ago still shows days to come. Italian and Spanish format them
 * (i18n/dates.ts), no dictionary key names a day.
 */
export { dayLabel, weekdayOf } from '../i18n/dates';

const DAY = 864e5;
const isoPlus = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/** Today in New York, as an ISO day ("2026-11-30"). */
export const nyToday = (now: Date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export type PollDays = { voteBy: string; days: [string, string, string] };

/** Next week's Monday (vote by), Tuesday, Wednesday and Thursday, from `now` in New York. */
export function pollDays(now: Date = new Date()): PollDays {
  const today = nyToday(now);
  const wd = new Date(`${today}T12:00:00Z`).getUTCDay();
  const voteBy = isoPlus(today, (8 - wd) % 7 || 7);
  return { voteBy, days: [isoPlus(voteBy, 1), isoPlus(voteBy, 2), isoPlus(voteBy, 3)] };
}

/** The day of the month of an ISO day (8). */
export const dayOfMonth = (iso: string) => Number(iso.slice(8, 10));
