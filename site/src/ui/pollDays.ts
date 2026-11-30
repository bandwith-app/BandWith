/**
 * The rehearsal poll's hero was drawn with the days of the week the site was
 * built: in the browser it shows this week's next ones (content/demoDates.ts).
 * It writes the English day; on an Italian or Spanish page the runtime
 * translator formats it, as it does every text a script changes.
 */
import { dayLabel, dayOfMonth, pollDays, weekdayOf } from '../content/demoDates';

export function refreshPollDays(root: ParentNode = document, now: Date = new Date()) {
  const { days } = pollDays(now);
  root.querySelectorAll<HTMLElement>('[data-poll-day]').forEach((el) => {
    const iso = days[Number(el.dataset.pollDay)];
    if (!iso || el.dataset.pollIso === iso) return;
    const part = el.dataset.pollPart;
    el.textContent = part === 'wd' ? weekdayOf(iso) : part === 'n' ? String(dayOfMonth(iso)) : dayLabel(iso);
    el.dataset.pollIso = iso;
  });
}
