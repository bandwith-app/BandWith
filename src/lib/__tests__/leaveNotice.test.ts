import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  native: true, display: 'granted', platform: 'ios', exact: 'granted',
  change: vi.fn(async () => ({})),
  pending: [] as { id: number; extra?: unknown }[],
  schedule: vi.fn(async () => ({})), cancel: vi.fn(async () => {}), calc: vi.fn(),
}));
vi.mock('@capacitor/core', async (real) => ({ ...(await real<object>()), Capacitor: { isNativePlatform: () => h.native, getPlatform: () => h.platform, isPluginAvailable: () => false } }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: { getPending: async () => ({ notifications: h.pending }), schedule: h.schedule, cancel: h.cancel, requestPermissions: async () => ({ display: h.display }), checkPermissions: async () => ({ display: h.display }), checkExactNotificationSetting: async () => ({ exact_alarm: h.exact }), changeExactNotificationSetting: h.change } }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: h.calc }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { setTravelStart } from '@/lib/travel';
import { forgetLeaveNotice, gigsToLeaveFor, LEAVE_NOTICE, playsEarlier, leaveNoticeOn, noticeId, setLeaveNotice, useLeaveNotices, useNoticesRefused, type ListedGig } from '@/lib/leaveNotice';
import { notificationTarget } from '@/lib/notificationRouting';

const NOW = new Date(2026, 10, 16, 10);
const gig = (over: Partial<ListedGig> = {}): ListedGig => ({
  eventId: 'g1', title: 'Harbor Lights', date: '2026-11-21', loadInTime: '15:00', time: '20:30', endTime: '23:30',
  venueName: 'Harbor Bar', venueAddress: '12 Dock St', venueCity: 'Hoboken', status: 'CONFIRMED', eventType: 'gig', myAnswer: 'in', ...over,
});
const sent = () => (h.schedule.mock.calls as unknown as [{ notifications: { id: number; title: string; body: string; schedule: { at: Date }; extra: object }[] }][]).slice(-1)[0]?.[0].notifications;

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setDeviceAccount('me');
  Object.assign(h, { native: true, display: 'granted', platform: 'ios', exact: 'granted', pending: [] });
  h.schedule.mockClear();
  h.cancel.mockClear();
  h.calc.mockReset().mockResolvedValue({ distanceKm: 40, durationMinutes: 45, provider: 'google' });
  setTravelStart({ label: '9 Elm St, Newark' });
});
afterEach(() => vi.useRealTimers());

describe('the gigs somebody is told to leave for', () => {
  it('are theirs, ahead, with an hour and a place', () => {
    const none: Partial<ListedGig>[] = [{ myAnswer: 'ask' }, { myAnswer: 'out' }, { cancelled: true }, { eventType: 'rehearsal' }, { status: 'QUOTE' }, { date: '2026-11-10' }, { date: '2027-03-01' }, { venueAddress: undefined, venueCity: undefined }, { loadInTime: undefined, time: undefined, endTime: undefined }];
    expect(gigsToLeaveFor([gig(), ...none.map((x) => gig(x))], NOW)).toHaveLength(1);
  });

  // The second is left for from the first, not from home: a notice from home would be wrong.
  it('two gigs on one day: only the first of them, also once it has begun or has no address', () => {
    const late = gig({ eventId: 'g2', loadInTime: '21:00', time: '22:00', endTime: '23:30' });
    const early = gig({ loadInTime: '12:00', time: '13:00', endTime: '14:00' });
    expect(gigsToLeaveFor([late, early], NOW).map((g) => g.id)).toEqual(['g1']);
    expect(gigsToLeaveFor([late, early], new Date(2026, 10, 21, 12, 30))).toEqual([]);
    expect(gigsToLeaveFor([late, { ...early, venueAddress: undefined, venueCity: undefined }], NOW)).toEqual([]);
    expect(gigsToLeaveFor([late, { ...early, cancelled: true }], NOW).map((g) => g.id)).toEqual(['g2']);
  });
});

describe('the notice', () => {
  it('is written 15 minutes before, says the hour it counts from and never the address, and opens the gig', async () => {
    expect(await setLeaveNotice(true)).toBe(true);
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await waitFor(() => expect(h.schedule).toHaveBeenCalled());
    const [n] = sent()!;
    // Load-in 3 PM, 45 minutes and 15 to spare: leave by 2 PM.
    expect(n.schedule.at).toEqual(new Date(2026, 10, 21, 13, 45));
    expect(n.title).toBe('Leave by 2 PM');
    expect(n.body).toBe('Harbor Lights · Load-in 3 PM · 45 min by car, without traffic');
    expect(JSON.stringify(n)).not.toContain('Elm');
    expect(notificationTarget(LEAVE_NOTICE, n.extra as Record<string, unknown>)).toMatchObject({ screen: 'event', eventId: 'g1' });
  });

  it('off: none is written, and the ones waiting go; the others on the phone stay', async () => {
    h.pending = [{ id: noticeId('g1'), extra: { type: LEAVE_NOTICE } }, { id: 5, extra: { type: 'chat_message' } }];
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await waitFor(() => expect(h.cancel).toHaveBeenCalledWith({ notifications: [{ id: noticeId('g1') }] }));
    expect(h.schedule).not.toHaveBeenCalled();
    expect(h.calc).not.toHaveBeenCalled();
  });

  it('a gig not there any more is not told; one whose way can’t be read now keeps its own', async () => {
    await setLeaveNotice(true);
    h.calc.mockResolvedValue(null);
    h.pending = ['g1', 'gone'].map((id) => ({ id: noticeId(id), extra: { type: LEAVE_NOTICE } }));
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await waitFor(() => expect(h.cancel).toHaveBeenCalledWith({ notifications: [{ id: noticeId('gone') }] }));
  });

  it('nothing is touched until the events have been read', async () => {
    await setLeaveNotice(true);
    h.pending = [{ id: noticeId('g1'), extra: { type: LEAVE_NOTICE } }];
    renderHook(() => useLeaveNotices([], 'me', false));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it('stays off when the phone says no, and goes with who signs out', async () => {
    h.display = 'denied';
    expect(await setLeaveNotice(true)).toBe(false);
    expect(leaveNoticeOn('me')).toBe(false);
    h.display = 'granted';
    await setLeaveNotice(true);
    h.pending = [{ id: noticeId('g1'), extra: { type: LEAVE_NOTICE } }];
    forgetLeaveNotice('me');
    expect(leaveNoticeOn('me')).toBe(false);
    await waitFor(() => expect(h.cancel).toHaveBeenCalled());
  });
});

describe('a gig that repeats', () => {
  // The app's list has it once, on its first night.
  const weekly = gig({ eventId: 'r1', date: '2026-10-03', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } } as Partial<ListedGig>);
  it('is told for its next night, and the tap opens that date', async () => {
    expect(await setLeaveNotice(true)).toBe(true);
    const list = [weekly];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await waitFor(() => expect(h.schedule).toHaveBeenCalled());
    const [n] = sent()!;
    expect(n.schedule.at).toEqual(new Date(2026, 10, 21, 13, 45));
    expect(notificationTarget(LEAVE_NOTICE, n.extra as Record<string, unknown>)).toMatchObject({ screen: 'event', eventId: 'r1', date: '2026-11-21' });
  });
});

describe('notifications turned off in the phone’s Settings, the switch still on', () => {
  it('is said: nothing would arrive', async () => {
    h.display = 'denied';
    const { result } = renderHook(() => useNoticesRefused(true));
    await waitFor(() => expect(result.current).toBe(true));
    expect(renderHook(() => useNoticesRefused(false)).result.current).toBe(false);
  });
});

describe('on Android only an exact notice is promised', () => {
  const back = () => document.dispatchEvent(new Event('visibilitychange'));
  beforeEach(() => Object.assign(h, { platform: 'android', exact: 'denied' }));

  it('without “Alarms & reminders” the switch stays off and nothing is written', async () => {
    expect(await setLeaveNotice(true)).toBe(false);
    expect(leaveNoticeOn()).toBe(false);
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await new Promise((r) => setTimeout(r, 20));
    expect(h.schedule).not.toHaveBeenCalled();
  });

  it('allowed in Settings: back in the app it is on and the notices are written', async () => {
    await setLeaveNotice(true);
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    h.exact = 'granted';
    back();
    await waitFor(() => expect(h.schedule).toHaveBeenCalled());
    expect(leaveNoticeOn()).toBe(true);
  });

  it('taken away later: the ones waiting go, and none is written', async () => {
    h.exact = 'granted';
    expect(await setLeaveNotice(true)).toBe(true);
    h.exact = 'denied';
    h.pending = [{ id: noticeId('g1'), extra: { type: LEAVE_NOTICE } }];
    const list = [gig()];
    renderHook(() => useLeaveNotices(list, 'me', true));
    await waitFor(() => expect(h.cancel).toHaveBeenCalled());
    expect(h.schedule).not.toHaveBeenCalled();
  });

  it('an iPhone is not asked about it', async () => {
    h.platform = 'ios';
    expect(await setLeaveNotice(true)).toBe(true);
  });
});

describe('another gig first that day', () => {
  const early = gig({ eventId: 'g0', loadInTime: '12:00', time: '13:00', endTime: '14:00' });
  const at = new Date(2026, 10, 21, 15);

  it('one of mine, also played as a sub, also once it is over', () => {
    expect(playsEarlier([early, gig()], 'g1', '2026-11-21', at, NOW)).toBe(true);
    expect(playsEarlier([{ ...early, myAnswer: undefined, subOf: {} }, gig()], 'g1', '2026-11-21', at, NOW)).toBe(true);
    expect(playsEarlier([early, gig()], 'g1', '2026-11-21', at, new Date(2026, 10, 21, 14, 30))).toBe(true);
  });

  it('not one I said no to, a cancelled one, a later one or another day', () => {
    for (const other of [{ ...early, myAnswer: 'out' }, { ...early, cancelled: true }, { ...early, date: '2026-11-20' }, { ...early, loadInTime: '22:00', time: '23:00', endTime: undefined }]) {
      expect(playsEarlier([other, gig()], 'g1', '2026-11-21', at, NOW)).toBe(false);
    }
  });

  it('a sub gig first: no notice for mine', () => {
    expect(gigsToLeaveFor([{ ...early, myAnswer: undefined, subOf: {} }, gig()], NOW)).toEqual([]);
  });
});
