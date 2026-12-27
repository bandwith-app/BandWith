/**
 * The days of the examples. Two kinds: the rehearsal poll's, always next
 * week's, and the demo gig's (DEMO, below), a few months after the build.
 *
 * The rehearsal poll's days (its hero, its demo, its og card). The poll is
 * open, so its days are always to come: next week's Tuesday, Wednesday and
 * Thursday in New York, vote by the Monday before. Worked out when the site
 * is built (heroUi.ts, so the HTML and the og card have them) and again in
 * the browser (ui/pollDays.ts, ui/demos/rehearsals-polls.ts), so a page built
 * weeks ago still shows days to come. Italian and Spanish format them
 * (i18n/dates.ts), no dictionary key names a day.
 */
import { monthName } from '../i18n/dates';
export { dayLabel, longDay, monthDay, monthName, weekdayOf } from '../i18n/dates';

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

/* ── the demo gig: Hudson Valley Wedding ── */

declare const __BW_BUILD_DAY__: string | undefined;
/**
 * The day the site was built. The pages are static: their HTML and their scripts have to say the same days, so the
 * build works the day out once and writes it into the scripts (vite.config.ts, `define`). BW_BUILD_DAY=2027-06-10
 * builds the site as on that day, to look at other months.
 */
export const BUILD_DAY: string = (() => {
  if (typeof __BW_BUILD_DAY__ === 'string') return __BW_BUILD_DAY__;
  const asked = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.BW_BUILD_DAY;
  if (asked && !(/^\d{4}-\d{2}-\d{2}$/.test(asked) && isoPlusSafe(asked) === asked)) throw new Error(`BW_BUILD_DAY is not a day: ${asked}`);
  return asked || nyToday();
})();
function isoPlusSafe(iso: string) { const t = Date.parse(`${iso}T12:00:00Z`); return Number.isNaN(t) ? '' : new Date(t).toISOString().slice(0, 10); }

/**
 * Every day the demos, the templates and the makers' hints name: one wedding and what goes on around it. The gig is
 * the second Saturday of the third month after the build, so its whole week and the days before it are in one month,
 * and a page built in January still looks ahead in March. The others are counted from it, so the weekdays are always
 * the same and always true.
 */
export function demoScene(build: string = BUILD_DAY) {
  const [y, m] = build.split('-').map(Number);
  const first = new Date(Date.UTC(y, m + 2, 1, 12));
  const gig = isoPlus(first.toISOString().slice(0, 10), ((6 - first.getUTCDay()) % 7) + 7);
  const on = (days: number) => isoPlus(gig, days);
  const quoteSent = on(-40), invoiced = on(2);
  return {
    gig, on,
    /** The Sunday before: Rooftop session. */ roof: on(-6),
    /** Tuesday: the rehearsal for it, and the day the rider goes to the venue. */ rehearsal: on(-4), riderSent: on(-4),
    /** Wednesday: Leo teaches. */ teaching: on(-3),
    /** The Thursday after: a quote still waiting for an answer. */ northwind: on(5),
    /** The day after: the fees are sent. */ paidOut: on(1),
    /** The day the app's pictures are taken on (academy/scripts/capture.mjs --day): in the app's demo the wedding is five days ahead, so they show the same Saturday. */
    picturesOn: on(-5),
    quoteSent, /** Three weeks before the gig. */ quoteUntil: on(-21), quoteRef: `Q-${quoteSent.slice(0, 4)}-0014`,
    invoiced, invoiceDue: on(16), invoiceNumber: `${invoiced.slice(0, 4)}-001`,
  };
}
export type DemoScene = ReturnType<typeof demoScene>;
export const DEMO = demoScene();

/** The month of an ISO day as a calendar draws it, Monday first, six weeks: its name, its days, and the ones around it. */
export function monthOf(iso: string) {
  const [y, m] = iso.split('-').map(Number);
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate(), before = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  return {
    name: monthName(iso), length, before, after: 42 - before - length,
    /** The last month's length: what its days at the top are counted back from. */ last: new Date(Date.UTC(y, m - 1, 0)).getUTCDate(),
    /** The month's day `d`; past its end it goes on into the next. */ day: (d: number) => isoPlus(`${iso.slice(0, 7)}-01`, d - 1),
  };
}
