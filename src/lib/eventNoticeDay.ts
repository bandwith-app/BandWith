/**
 * The day a notice names (341's bw_event_notice_day, for what the app writes itself): a rehearsal that
 * repeats is one row dated on its first night, so a notice with that date could name a night of last year.
 * The next night from `today` (tonight's still counts), without the ones taken out; none left, the last
 * it had. What doesn't repeat: its own date.
 */
import { daysOf, occurrenceOn, skippedDates } from './recurrenceSkips';

export interface NoticeEvent {
  event_date?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
}

const before = (day: string): string => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
};

/** Null: it has no day yet. */
export function eventNoticeDay(e: NoticeEvent, today: string): string | null {
  const first = e.event_date ? String(e.event_date).slice(0, 10) : null;
  if (!first || !e.is_recurring || !e.recurrence_rule) return first;
  const series = { date: first, is_recurring: true, recurrence_rule: e.recurrence_rule };
  const next = occurrenceOn(series, null, today)?.date;
  if (next) return next;
  const until = before(today);
  const played = daysOf(series, first, until).slice(-1)[0];
  // Every night was taken out: the last of those.
  return played ?? [...skippedDates(e.recurrence_rule)].filter((d) => d >= first && d <= until).sort().slice(-1)[0] ?? first;
}
