/**
 * Who is not free on one day, by name.
 *
 * Only what the band already shares per person (as in lib/whoIsFree): the days a member
 * marked busy and the band's own dates they are on. A date in another calendar stays a
 * number in the server's count, never a name: `others` says how many those are.
 */
import { useEffect, useState } from 'react';
import { freeSlotsFromRows, type FreeCount, type MemberCommitment } from '@/lib/freeSlots';
import { listBusyDays, type BusyDay } from '@/lib/services/busyDays';

export interface BandDate {
  eventId?: string;
  band_id?: string | null;
  date: string;
  time?: string | null;
  endTime?: string | null;
  status?: string;
  cancelled?: boolean;
  bookedUserIds?: string[];
  draftOf?: string;
}

const NOT_BOOKING = new Set(['QUOTE', 'QUOTED', 'DRAFT', 'CANCELLED', 'CANCELED', 'DECLINED']);

export function whoIsBusy(input: {
  bandId: string;
  members: { userId: string; name: string }[];
  date: string;
  start?: string | null;
  end?: string | null;
  busyDays: BusyDay[];
  events: BandDate[];
  /** The server's count: it knows every calendar. */
  count: FreeCount | null | undefined;
}): { names: string[]; others: number } {
  const missing = input.count ? Math.max(0, input.count.total - input.count.free) : 0;
  if (!missing) return { names: [], others: 0 };
  const rows: MemberCommitment[] = [
    ...input.busyDays.map((b) => ({ user_id: b.userId, event_date: b.day, start_time: null, end_time: null, busy_day: true })),
    ...input.events
      .filter((e) => e.band_id === input.bandId && !e.draftOf && !e.cancelled && !NOT_BOOKING.has(String(e.status || '').toUpperCase()))
      .flatMap((e) => (e.bookedUserIds ?? []).map((id) => ({ user_id: id, event_date: String(e.date).slice(0, 10), start_time: e.time || null, end_time: e.endTime || null }))),
  ];
  const names = input.members
    .filter((m) => freeSlotsFromRows([m.userId], rows, { from: input.date, to: input.date, start: input.start, end: input.end })[0]?.free === 0)
    .map((m) => m.name)
    // Never more names than the count says are missing.
    .slice(0, missing);
  return { names, others: missing - names.length };
}

/** The busy days of `date` and the day after (a night that runs past midnight). Empty until read, or offline. */
export function useBusyDaysOn(date: string | undefined, enabled: boolean): BusyDay[] {
  const [rows, setRows] = useState<{ date: string; days: BusyDay[] } | null>(null);
  useEffect(() => {
    if (!enabled || !date) return;
    let live = true;
    const next = new Date(`${date}T12:00:00`);
    next.setDate(next.getDate() + 1);
    const to = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
    Promise.resolve()
      .then(() => listBusyDays(date, to))
      .then((days) => live && setRows({ date, days }))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [date, enabled]);
  return rows && rows.date === date ? rows.days : [];
}
