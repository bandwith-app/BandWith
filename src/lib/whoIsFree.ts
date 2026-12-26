/**
 * "Who is free when" (owner L3, Dec 15): band members × days.
 *
 * Per person it shows only what the band already shares: the days a member
 * marked busy themselves (member_busy_days, 248) and the band's own dates
 * they are on. Other bands' events and personal calendars never show per
 * person: they stay inside the free counts (bw_band_free_slots), as before,
 * and freeTotals() takes the totals from there.
 */
import { placeTaken, type CoverableMember } from './covers';
import type { BusyDay } from '@/lib/services/busyDays';

export type FreeCell = 'free' | 'busy' | 'gig' | 'rehearsal';

export interface GridEvent {
  band_id?: string | null;
  date: string;
  status?: string;
  eventType?: string;
  memberUserIds?: string[];
}

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Monday to Sunday of the week holding `day` (YYYY-MM-DD). */
export function weekDays(day: string): string[] {
  const d = new Date(`${day.slice(0, 10)}T12:00:00`);
  const back = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - back);
  return Array.from({ length: 7 }, (_, i) => {
    const x = new Date(d);
    x.setDate(d.getDate() + i);
    return ymd(x);
  });
}

/** The same day a week later (or earlier, with -1). */
export function shiftWeek(day: string, weeks: number): string {
  const d = new Date(`${day.slice(0, 10)}T12:00:00`);
  d.setDate(d.getDate() + weeks * 7);
  return ymd(d);
}

const NOT_BOOKING = new Set(['CANCELLED', 'CANCELED', 'DRAFT', 'DECLINED', 'QUOTE']);

/**
 * Who a band date books (final audit #15): its lineup without those who said they can't make it.
 * A member who declined is free that day, here and in the server's count.
 */
export function bookedUserIds(members: readonly { userId: string; status?: string | null }[]): string[] {
  return members.filter((m) => String(m.status || '').toLowerCase() !== 'declined').map((m) => m.userId);
}

/** Who said yes, and who has a sub in their place: the number an event's page and its card both show ("2/5"). */
export const goingCount = (members: readonly CoverableMember[]): number => members.filter(placeTaken).length;

const kindOf = (e: GridEvent): 'gig' | 'rehearsal' | null => {
  const status = String(e.status || '').toUpperCase();
  if (NOT_BOOKING.has(status)) return null;
  return status === 'REHEARSAL' || String(e.eventType || '').toLowerCase() === 'rehearsal' ? 'rehearsal' : 'gig';
};

export function whoIsFreeGrid(input: {
  bandId: string;
  memberIds: string[];
  days: string[];
  busy: BusyDay[];
  events: GridEvent[];
}): { rows: { userId: string; cells: FreeCell[] }[]; free: number[] } {
  const busy = new Set(input.busy.map((b) => `${b.userId}|${b.day}`));
  const booked = new Map<string, 'gig' | 'rehearsal'>();
  for (const e of input.events) {
    if (e.band_id !== input.bandId) continue;
    const kind = kindOf(e);
    if (!kind) continue;
    const day = String(e.date).slice(0, 10);
    for (const id of e.memberUserIds || []) {
      const key = `${id}|${day}`;
      if (booked.get(key) !== 'gig') booked.set(key, kind);
    }
  }
  const rows = input.memberIds.map((userId) => ({
    userId,
    cells: input.days.map((day): FreeCell => {
      const key = `${userId}|${day}`;
      if (busy.has(key)) return 'busy';
      return booked.get(key) || 'free';
    }),
  }));
  const free = input.days.map((_, i) => rows.filter((r) => r.cells[i] === 'free').length);
  return { rows, free };
}

/**
 * The free total per day. The server's count (bw_band_free_slots) knows every
 * calendar, so it wins; the grid only sees busy days and the band's own dates
 * and is the fallback while the counts load, offline, or for a day the server
 * did not return. Never more free than the grid shows.
 */
export function freeTotals(
  days: string[],
  gridFree: number[],
  members: number,
  server: ReadonlyMap<string, { free: number; total: number }> | null,
): { free: number; total: number }[] {
  return days.map((day, i) => {
    const s = server?.get(day);
    if (!s) return { free: gridFree[i] ?? 0, total: members };
    return { free: Math.min(s.free, gridFree[i] ?? s.free), total: s.total };
  });
}
