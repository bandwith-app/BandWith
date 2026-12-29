/**
 * Asked again because the gig moved (258, 298): what it was and what it is now,
 * to read before answering. Only the server's own question says it, and it goes
 * to who had said yes or maybe: never to somebody who was never in.
 */
import type { GigChange } from '@/lib/gigSeen';

export interface AskNotice {
  type?: string;
  created_at?: string;
  data?: Record<string, unknown> | null;
}

const day = (v: unknown) => (typeof v === 'string' ? v.slice(0, 10) : '');
const clock = (v: unknown) => (typeof v === 'string' ? v.slice(0, 5) : '');

/** The values before every move since their answer (298), else before the last one (258). */
export const reaskWas = (data: Record<string, unknown> | null | undefined) => ({
  day: day(data?.reask_day_was ?? data?.old_date),
  time: clock(data?.reask_time_was ?? data?.old_time),
});

export function askedAgainChanges(
  notices: readonly AskNotice[] | undefined,
  event: { eventId?: string; date?: string; time?: string; is_recurring?: boolean | null },
): GigChange[] {
  const last = (notices ?? [])
    .filter((n) => n.type === 'event_invite' && String(n.data?.reask) === 'true' && !!event.eventId && n.data?.event_id === event.eventId)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  if (!last) return [];
  const was = reaskWas(last.data);
  const now = { day: day(event.date), time: clock(event.time) };
  const changes: GigChange[] = [];
  // A gig that repeats has many days: only its time can be compared.
  if (!event.is_recurring && was.day && now.day && was.day !== now.day) changes.push({ key: 'date', before: was.day, now: now.day });
  if (was.time && now.time && was.time !== now.time) changes.push({ key: 'show', before: was.time, now: now.time });
  return changes;
}
