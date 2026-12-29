/**
 * "Leave by 2:45 PM", told by this phone 15 minutes before (review of 2.0, points 1 to 3).
 *
 * Off until it is turned on in Getting there; then for every gig this person said yes to.
 * The phone writes it to itself: where they start from never leaves it. What it knows is what
 * the app read last: a time changed since is told once the app has read it, so the notice says
 * the time it counted from.
 *
 * Quiet Live (liveMode.ts): the phone rings by itself, so what is due soon is taken off it
 * while Live is open or a song sounds, and written again afterwards. See `put`.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { clockLabel } from '@/lib/clock';
import { deviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';
import { durationLabel } from '@/lib/gigDuration';
import { daySteps } from '@/lib/gigDaySteps';
import { dateName, t, useLocale } from '@/lib/i18n';
import { onAwakeChange } from '@/lib/keepAwake';
import { leaveFor, type Leave } from '@/lib/leaveBy';
import { onQuietChange, QUIET_CHANNEL, quietNow } from '@/lib/liveMode';
import { getEventStage } from '@/lib/services/eventStage';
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

const android = () => Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

/**
 * Android only keeps to the minute who is allowed “Alarms & reminders”; without
 * it a notice can come an hour late, so none is promised.
 */
async function exactAllowed(): Promise<boolean> {
  if (!android()) return true;
  const said = await LocalNotifications.checkExactNotificationSetting().catch(() => null);
  return said?.exact_alarm === 'granted';
}

/** The system's own screen for it. */
export const openExactSetting = (): void => void LocalNotifications.changeExactNotificationSetting().catch(() => {});

/** Turned on while not allowed: on by itself once it is. */
const WANTED = 'bw-leave-notice-wanted:';
export function leaveNoticeWanted(userId: string | null | undefined = deviceAccount()): boolean {
  try {
    return !!userId && localStorage.getItem(WANTED + userId) === '1';
  } catch {
    return false;
  }
}
const want = (wanted: boolean, userId: string | null | undefined) => {
  if (!userId) return;
  try {
    if (wanted) localStorage.setItem(WANTED + userId, '1');
    else localStorage.removeItem(WANTED + userId);
  } catch {
    /* storage blocked */
  }
  window.dispatchEvent(new Event(CHANGED));
};
export const useLeaveNoticeWanted = (): boolean => useSyncExternalStore(subscribe, () => leaveNoticeWanted(), () => false);

/** Allowed to be on time? null while being asked. Looked at again on the way back from Settings. */
export function useExactAlarms(): boolean | null {
  const [allowed, setAllowed] = useState<boolean | null>(() => (android() ? null : true));
  useEffect(() => {
    if (!android()) return;
    let alive = true;
    const look = () => void exactAllowed().then((yes) => alive && setAllowed(yes));
    look();
    document.addEventListener('visibilitychange', look);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', look);
    };
  }, []);
  return allowed;
}

/** On asks the phone first; false: the phone says no, only its Settings can change that. */
export async function setLeaveNotice(on: boolean): Promise<boolean> {
  const userId = deviceAccount();
  if (on && Capacitor.isNativePlatform()) {
    const said = await LocalNotifications.requestPermissions().catch(() => null);
    if (said?.display !== 'granted') return false;
    if (!(await exactAllowed())) {
      keep(false, userId);
      want(true, userId);
      return false;
    }
  }
  want(false, userId);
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
  return leave.step.key === 'loadIn' ? t('Load-in {time}', { time }) : leave.step.key === 'soundcheck' ? t('Soundcheck {time}', { time }) : leave.step.key === 'doors' ? t('Doors {time}', { time }) : t('Show {time}', { time });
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

/**
 * What this phone should have waiting, kept on it: what Quiet Live takes off is written again
 * from here, also by an app that was closed meanwhile and has not read the events yet.
 */
const LIST = 'bw-leave-notices:';
function listed(userId: string): Notice[] | null {
  try {
    const saved = JSON.parse(localStorage.getItem(LIST + userId) ?? 'null') as (Omit<Notice, 'at'> & { at: string })[] | null;
    return saved && saved.map((n) => ({ ...n, at: new Date(n.at) }));
  } catch {
    return null;
  }
}
const list = (userId: string, notices: Notice[]) => {
  try {
    localStorage.setItem(LIST + userId, JSON.stringify(notices));
  } catch {
    /* storage blocked: what Quiet Live takes off comes back with the next reading */
  }
};

/** Due this soon, it could ring before Live or the song is over. */
const HELD_AHEAD = 6 * 3_600_000;

const isLeave = (n: { extra?: unknown }) => (n.extra as { type?: string } | undefined)?.type === LEAVE_NOTICE;

/**
 * The phone's notices made the list's, as quiet as it must be now:
 * - Live open or a song sounding: what is due within HELD_AHEAD is taken off. Later ones stay
 *   with the phone, so an app closed during Live loses none of them.
 * - a song being read: the same ones are there, without a sound.
 * - a moment that passed meanwhile is never told late: the gig page says it.
 * An app closed during Live puts back what is still ahead the next time it is opened; a notice
 * whose moment falls in between is not told.
 * `unread`: gigs whose way couldn't be read now, what the phone has of theirs stays.
 */
async function put(userId: string, unread: ReadonlySet<number> = new Set()): Promise<void> {
  if (!Capacitor.isNativePlatform() || deviceAccount() !== userId) return;
  const quiet = quietNow();
  const saved = listed(userId);
  // Nothing read yet on this phone: what it has stays, unless it could ring now.
  if (!saved && quiet !== 'silent') return;
  const now = Date.now();
  const near = (n: Notice) => n.at.getTime() - now < HELD_AHEAD;
  const set = (leaveNoticeOn(userId) ? (saved ?? []) : []).filter((n) => n.at.getTime() > now && (quiet !== 'silent' || !near(n)));
  const { notifications } = await LocalNotifications.getPending();
  if (deviceAccount() !== userId) return;
  const wanted = new Set(set.map((n) => n.id));
  const gone = notifications.filter((n) => isLeave(n) && !wanted.has(n.id) && (quiet === 'silent' || !unread.has(n.id)));
  if (gone.length) await LocalNotifications.cancel({ notifications: gone.map((n) => ({ id: n.id })) });
  if (!set.length) return;
  await LocalNotifications.schedule({
    notifications: set.map((n) => {
      const muted = quiet === 'muted' && near(n);
      return {
        id: n.id,
        title: n.title,
        body: n.body,
        largeBody: n.body,
        schedule: { at: n.at, allowWhileIdle: true },
        ...(muted ? {} : { sound: 'default' }),
        channelId: muted ? QUIET_CHANNEL : 'bandwith_events',
        smallIcon: 'ic_stat_notification',
        iconColor: '#050505',
        extra: { type: LEAVE_NOTICE, event_id: n.gig, ...(n.night && { occurrence_date: n.night }) },
      };
    }),
  });
}

/** One at a time: two writers would undo each other. */
let turn: Promise<void> = Promise.resolve();
const inTurn = (userId: string, unread?: ReadonlySet<number>): Promise<void> => (turn = turn.then(() => put(userId, unread)).catch(() => {}));

/** Follows Live and sound for as long as the app runs. */
function useQuietNotices(userId: string | null | undefined): void {
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !userId) return;
    let was = quietNow();
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const look = () => {
      const is = quietNow();
      // While quiet, later ones come within reach: look again each time.
      if (is === was && is !== 'silent') return;
      was = is;
      void inTurn(userId);
    };
    // Live closing is said while its page is still there: looked at once it is gone, and once more.
    const changed = () => [0, 800].forEach((ms) => timers.add(setTimeout(look, ms)));
    const offs = [onQuietChange(changed), onAwakeChange(changed)];
    const PLAYS = ['play', 'pause', 'ended'];
    PLAYS.forEach((e) => document.addEventListener(e, changed, true));
    document.addEventListener('visibilitychange', changed);
    const each = setInterval(look, 60_000);
    // What an app closed during Live left off the phone goes back on.
    void inTurn(userId);
    return () => {
      offs.forEach((off) => off());
      PLAYS.forEach((e) => document.removeEventListener(e, changed, true));
      document.removeEventListener('visibilitychange', changed);
      clearInterval(each);
      timers.forEach(clearTimeout);
    };
  }, [userId]);
}

/** Signed out for good: nothing is told on this phone about their gigs any more. */
export function forgetLeaveNotice(userId: string | null | undefined): void {
  keep(false, userId);
  if (userId) {
    try {
      localStorage.removeItem(LIST + userId);
    } catch {
      /* storage blocked */
    }
  }
  if (!Capacitor.isNativePlatform()) return;
  void (async () => {
    const gone = (await LocalNotifications.getPending()).notifications.filter(isLeave);
    if (gone.length) await LocalNotifications.cancel({ notifications: gone.map((n) => ({ id: n.id })) });
  })().catch(() => {});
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
  /** A gig played for another band. */
  subOf?: unknown;
}

/** The gigs I play (mine, or as a sub), by when each begins. */
function iPlay(events: ListedGig[], now: Date) {
  // A gig that repeats is in the list once, on its first night: its next one is the one to leave for.
  return upcomingOccurrences(events, now)
    .filter((e) => e.eventId && !e.cancelled && (e.myAnswer === 'in' || !!e.subOf) && e.status !== 'REHEARSAL' && e.status !== 'QUOTE' && e.eventType !== 'rehearsal')
    .flatMap((e) => {
      const steps = daySteps(e.date?.slice(0, 10), { loadIn: e.loadInTime, soundcheck: e.soundcheckTime, show: e.time, end: e.endTime });
      const first = steps.find((s) => s.key !== 'end');
      const to = placeToReach({ venue: e.venueName, address: e.venueAddress, city: e.venueCity });
      return first ? [{ id: e.eventId!, title: e.title, day: e.date.slice(0, 10), sub: !!e.subOf, steps, to, first: first.at.getTime(), ...(e.is_recurring && { night: e.date.slice(0, 10) }) }] : [];
    })
    .sort((a, b) => a.first - b.first);
}

/** Another gig of mine begins earlier that day: this one isn't left for from home. */
export function playsEarlier(events: ListedGig[], eventId: string | undefined, date: string | undefined, first: Date | undefined, now: Date): boolean {
  if (!date || !first) return false;
  const day = date.slice(0, 10);
  return iPlay(events, now).some((g) => g.id !== eventId && g.day === day && g.first < first.getTime());
}

/** The gigs a notice can be about: of a band, mine, in the days ahead, with an hour and a place to reach. */
export function gigsToLeaveFor(events: ListedGig[], now: Date) {
  const until = now.getTime() + DAYS_AHEAD * 86_400_000;
  const mine = iPlay(events, now);
  // Two gigs on one day: the second is left for from the first, not from home. Only the first is told.
  return mine
    .filter((g, i) => mine.findIndex((other) => other.day === g.day) === i)
    .flatMap(({ day: _day, sub, to, ...g }) => (!sub && to && g.first > now.getTime() && g.first < until ? [{ ...g, to }] : []))
    .slice(0, AT_MOST);
}

/** Keeps the phone's notices as the gigs are. `ready`: the events have been read. */
export function useLeaveNotices(events: ListedGig[], userId: string | null | undefined, ready: boolean): void {
  const on = useLeaveNotice();
  const { start } = useTravelStart();
  const spare = useTravelSpare();
  const locale = useLocale();
  const exact = useExactAlarms();
  const wanted = useLeaveNoticeWanted();
  useQuietNotices(userId);
  // Allowed in Settings since it was asked for: it is on.
  useEffect(() => {
    if (!exact || !wanted || !userId || deviceAccount() !== userId) return;
    want(false, userId);
    keep(true, userId);
  }, [exact, wanted, userId]);
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !userId || exact === null || (on && exact && !ready)) return;
    let alive = true;
    const still = () => alive && deviceAccount() === userId && leaveNoticeOn(userId) === on;
    void (async () => {
      const notices: Notice[] = [];
      const unread = new Set<number>();
      // Not allowed to be on time: the ones waiting go.
      if (on && exact && start) {
        for (const g of gigsToLeaveFor(events, new Date())) {
          const travel = await travelTo(g.to, userId);
          if (!still() || travelStart(userId)?.label !== start.label) return;
          if (!travel) unread.add(noticeId(g.id));
          // Neither load-in nor soundcheck: the doors, where written, are what to be there for.
          const bare = !g.steps.some((s) => s.key === 'loadIn' || s.key === 'soundcheck');
          const stage = bare && travel?.minutes ? await getEventStage(g.id).catch(() => null) : undefined;
          if (!still()) return;
          // Not read now: the doors may be there. The notice waiting stays, never one from the show time instead.
          if (stage === null || stage?.error) {
            unread.add(noticeId(g.id));
            continue;
          }
          const doors = stage?.data?.data.showInfo?.doors;
          const leave = leaveFor(g.steps, travel?.minutes, spare, doors);
          const notice = leave && travel?.minutes ? noticeFor({ id: g.id, title: g.title, leave, drive: travel.minutes, night: g.night }, new Date()) : null;
          if (notice) notices.push(notice);
        }
      }
      if (!still()) return;
      // A way that couldn't be read now: what was listed of that gig stays.
      list(userId, [...notices, ...(on && exact ? (listed(userId) ?? []).filter((n) => unread.has(n.id)) : [])]);
      await inTurn(userId, unread);
    })().catch(() => {});
    return () => {
      alive = false;
    };
    // The words are in the language they are written in.
  }, [events, userId, ready, on, exact, start, spare, locale]);
}
