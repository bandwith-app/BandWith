/**
 * "Leave by 2:45 PM", told by this phone 15 minutes before (review of 2.0, points 1 to 3).
 *
 * Off until it is turned on in Getting there; then for every gig this person said yes to.
 * The phone writes it to itself: where they start from never leaves it. What it knows is what
 * the app read last: a time changed since is told once the app has read it, so the notice says
 * the time it counted from.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { clockLabel } from '@/lib/clock';
import { deviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';
import { durationLabel } from '@/lib/gigDuration';
import { daySteps } from '@/lib/gigDaySteps';
import { dateName, t, useLocale } from '@/lib/i18n';
import { leaveFor, type Leave } from '@/lib/leaveBy';
import { upcomingOccurrences } from '@/lib/livePack';
import { placeToReach } from '@/lib/placeToReach';
import { isDemoMode } from '@/lib/supabase';
import { travelStart, travelTo, useTravelSpare, useTravelStart } from '@/lib/travel';

const ON = 'bw-leave-notice:';
const CHANGED = 'bw:leave-notice';
const MINUTE = 60_000;
/** Said this long before: time to finish getting ready. */
export const NOTICE_BEFORE = 15;
/** Opens its gig, as any `gig_` notice (notificationRouting.ts). */
export const LEAVE_NOTICE = 'gig_leave_by';
/** Looked at this far ahead, and this many: a phone keeps only so many notices waiting. */
const DAYS_AHEAD = 30;
const AT_MOST = 20;

/** Only the app on a phone can tell something while it is closed (the demo shows the switch). */
export const canTellWhenToLeave = (): boolean => isDemoMode || Capacitor.isNativePlatform();

export function leaveNoticeOn(userId: string | null | undefined = deviceAccount()): boolean {
  try {
    return !!userId && localStorage.getItem(ON + userId) === '1';
  } catch {
    return false;
  }
}
const keep = (on: boolean, userId: string | null | undefined) => {
  if (!userId) return;
  try {
    if (on) localStorage.setItem(ON + userId, '1');
    else localStorage.removeItem(ON + userId);
  } catch {
    /* storage blocked: it stays off */
  }
  window.dispatchEvent(new Event(CHANGED));
};
const subscribe = (l: () => void) => {
  window.addEventListener(CHANGED, l);
  const off = onDeviceAccountChange(l);
  return () => {
    window.removeEventListener(CHANGED, l);
    off();
  };
};
export const useLeaveNotice = (): boolean => useSyncExternalStore(subscribe, () => leaveNoticeOn(), () => false);

/** On asks the phone first; false: the phone says no, only its Settings can change that. */
export async function setLeaveNotice(on: boolean): Promise<boolean> {
  const userId = deviceAccount();
  if (on && Capacitor.isNativePlatform()) {
    const said = await LocalNotifications.requestPermissions().catch(() => null);
    if (said?.display !== 'granted') return false;
  }
  keep(on, userId);
  return true;
}

/** On, and notifications turned off in the phone's Settings since: nothing would arrive. */
export function useNoticesRefused(on: boolean): boolean {
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (!on || !Capacitor.isNativePlatform()) return setRefused(false);
    let alive = true;
    const look = () =>
      void LocalNotifications.checkPermissions()
        .then((said) => alive && setRefused(said.display === 'denied'))
        .catch(() => {});
    look();
    // Back from the phone's Settings it looks again.
    document.addEventListener('visibilitychange', look);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', look);
    };
  }, [on]);
  return refused;
}

/* ─── What to tell, and when ─── */

export interface NoticeGig {
  id: string;
  title: string;
  leave: Leave;
  drive: number;
  /** Of a gig that repeats: the tap opens that night. */
  night?: string;
}
export interface Notice {
  id: number;
  title: string;
  body: string;
  at: Date;
  gig: string;
  night?: string;
}

/** The same number for the same gig: a new time takes the place of the old one. */
export function noticeId(gig: string): number {
  let n = 17;
  for (let i = 0; i < gig.length; i++) n = (n * 31 + gig.charCodeAt(i)) % 2147483629;
  return n + 1;
}

const hhmm = (d: Date) => clockLabel(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
export const noticeAt = (leave: Leave): Date => new Date(leave.at.getTime() - NOTICE_BEFORE * MINUTE);
/** The hour; with its day when it isn't the gig's ("Thu 10 PM"). */
export const leaveClock = (leave: Leave): string =>
  leave.at.toDateString() === leave.step.at.toDateString() ? hhmm(leave.at) : `${dateName(leave.at, { weekday: 'short' })} ${hhmm(leave.at)}`;

const from = (leave: Leave) => {
  const time = clockLabel(leave.step.time);
  return leave.step.key === 'loadIn' ? t('Load-in {time}', { time }) : leave.step.key === 'soundcheck' ? t('Soundcheck {time}', { time }) : t('Show {time}', { time });
};

export function noticeFor({ id, title, leave, drive, night }: NoticeGig, now: Date): Notice | null {
  const at = noticeAt(leave);
  if (at <= now) return null;
  return {
    id: noticeId(id),
    title: t('Leave by {time}', { time: leaveClock(leave) }),
    body: [title, from(leave), t('{time} by car, without traffic', { time: durationLabel(drive, t) })].join(' · '),
    at,
    gig: id,
    ...(night && { night }),
  };
}

/* ─── On the phone ─── */

/** The notices waiting are these; `unread`: gigs whose way couldn't be read now, theirs stay as they are. */
async function keepWaiting(notices: Notice[], unread: ReadonlySet<number>, still: () => boolean): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const { notifications } = await LocalNotifications.getPending();
  if (!still()) return;
  const wanted = new Set(notices.map((n) => n.id));
  const gone = notifications.filter((n) => (n.extra as { type?: string } | undefined)?.type === LEAVE_NOTICE && !wanted.has(n.id) && !unread.has(n.id));
  if (gone.length) await LocalNotifications.cancel({ notifications: gone.map((n) => ({ id: n.id })) });
  if (!notices.length || !still()) return;
  await LocalNotifications.schedule({
    notifications: notices.map((n) => ({
      id: n.id,
      title: n.title,
      body: n.body,
      largeBody: n.body,
      schedule: { at: n.at, allowWhileIdle: true },
      sound: 'default',
      channelId: 'bandwith_events',
      smallIcon: 'ic_stat_notification',
      iconColor: '#050505',
      extra: { type: LEAVE_NOTICE, event_id: n.gig, ...(n.night && { occurrence_date: n.night }) },
    })),
  });
}

/** Signed out for good: nothing is told on this phone about their gigs any more. */
export function forgetLeaveNotice(userId: string | null | undefined): void {
  keep(false, userId);
  void keepWaiting([], new Set(), () => true).catch(() => {});
}

/** An event as the app's list has it. */
export interface ListedGig {
  eventId?: string;
  title: string;
  date: string;
  time?: string;
  loadInTime?: string;
  soundcheckTime?: string;
  endTime?: string;
  venueName?: string;
  venueAddress?: string;
  venueCity?: string;
  status?: string;
  eventType?: string;
  cancelled?: boolean;
  myAnswer?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
}

/** The gigs a notice can be about: of a band, mine, in the days ahead, with an hour and a place to reach. */
export function gigsToLeaveFor(events: ListedGig[], now: Date) {
  const until = now.getTime() + DAYS_AHEAD * 86_400_000;
  // A gig that repeats is in the list once, on its first night: its next one is the one to leave for.
  const mine = upcomingOccurrences(events, now)
    .filter((e) => e.eventId && !e.cancelled && e.myAnswer === 'in' && e.status !== 'REHEARSAL' && e.status !== 'QUOTE' && e.eventType !== 'rehearsal')
    .flatMap((e) => {
      const steps = daySteps(e.date?.slice(0, 10), { loadIn: e.loadInTime, soundcheck: e.soundcheckTime, show: e.time, end: e.endTime });
      const first = steps.find((s) => s.key !== 'end');
      const to = placeToReach({ venue: e.venueName, address: e.venueAddress, city: e.venueCity });
      return first ? [{ id: e.eventId!, title: e.title, day: e.date.slice(0, 10), steps, to, first: first.at.getTime(), ...(e.is_recurring && { night: e.date.slice(0, 10) }) }] : [];
    })
    .sort((a, b) => a.first - b.first);
  // Two gigs on one day: the second is left for from the first, not from home. Only the first is told.
  return mine
    .filter((g, i) => mine.findIndex((other) => other.day === g.day) === i)
    .flatMap(({ day: _day, to, ...g }) => (to && g.first > now.getTime() && g.first < until ? [{ ...g, to }] : []))
    .slice(0, AT_MOST);
}

/** Keeps the phone's notices as the gigs are. `ready`: the events have been read. */
export function useLeaveNotices(events: ListedGig[], userId: string | null | undefined, ready: boolean): void {
  const on = useLeaveNotice();
  const { start } = useTravelStart();
  const spare = useTravelSpare();
  const locale = useLocale();
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !userId || (on && !ready)) return;
    let alive = true;
    const still = () => alive && deviceAccount() === userId && leaveNoticeOn(userId) === on;
    void (async () => {
      const notices: Notice[] = [];
      const unread = new Set<number>();
      if (on && start) {
        for (const g of gigsToLeaveFor(events, new Date())) {
          const travel = await travelTo(g.to, userId);
          if (!still() || travelStart(userId)?.label !== start.label) return;
          if (!travel) unread.add(noticeId(g.id));
          const leave = leaveFor(g.steps, travel?.minutes, spare);
          const notice = leave && travel?.minutes ? noticeFor({ id: g.id, title: g.title, leave, drive: travel.minutes, night: g.night }, new Date()) : null;
          if (notice) notices.push(notice);
        }
      }
      await keepWaiting(notices, unread, still);
    })().catch(() => {});
    return () => {
      alive = false;
    };
    // The words are in the language they are written in.
  }, [events, userId, ready, on, start, spare, locale]);
}
