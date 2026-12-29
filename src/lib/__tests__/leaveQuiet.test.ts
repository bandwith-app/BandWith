// The notice to leave rang over Live: the phone had it waiting, with sound, whatever was on screen.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

interface Waiting { id: number; title: string; sound?: string; channelId: string; schedule: { at: Date }; extra: { type: string } }
const h = vi.hoisted(() => ({ platform: 'ios', pending: new Map<number, unknown>(), stage: vi.fn() }));
vi.mock('@capacitor/core', async (real) => ({ ...(await real<object>()), Capacitor: { isNativePlatform: () => true, getPlatform: () => h.platform, isPluginAvailable: () => false } }));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    getPending: async () => ({ notifications: [...h.pending.values()] }),
    schedule: async ({ notifications }: { notifications: { id: number }[] }) => notifications.forEach((n) => h.pending.set(n.id, n)),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => notifications.forEach((n) => h.pending.delete(n.id)),
    requestPermissions: async () => ({ display: 'granted' }),
    checkPermissions: async () => ({ display: 'granted' }),
    checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
  },
}));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: async () => ({ distanceKm: 40, durationMinutes: 45, provider: 'google' }) }));
vi.mock('@/lib/services/eventStage', () => ({ getEventStage: h.stage }));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { setTravelStart } from '@/lib/travel';
import { holdKeepAwake } from '@/lib/keepAwake';
import { holdSound } from '@/lib/liveMode';
import { useBeOnStage } from '@/lib/onStage';
import { noticeId, setLeaveNotice, useLeaveNotices, type ListedGig } from '@/lib/leaveNotice';

const NOW = new Date(2026, 10, 16, 10);
const gig = (over: Partial<ListedGig>): ListedGig => ({
  eventId: 'today', title: 'Harbor Lights', date: '2026-11-16', loadInTime: '15:00', time: '20:30',
  venueName: 'Harbor Bar', venueCity: 'Hoboken', status: 'CONFIRMED', eventType: 'gig', myAnswer: 'in', ...over,
});
// One gig today (its notice at 1:45 PM) and one of another band on Saturday.
const LIST = [gig({}), gig({ eventId: 'sat', title: 'Rooftop', date: '2026-11-21' })];
const TODAY = noticeId('today'), SATURDAY = noticeId('sat');
const waiting = (id: number) => h.pending.get(id) as Waiting | undefined;
const app = (ready = true, list = LIST) => renderHook(() => useLeaveNotices(list, 'me', ready));
const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));
const openLive = () => renderHook(() => useBeOnStage());

beforeEach(async () => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  setDeviceAccount('me');
  h.pending.clear();
  h.stage.mockReset().mockResolvedValue({ data: null, error: null });
  h.platform = 'ios';
  setTravelStart({ label: '9 Elm St, Newark' });
  await setLeaveNotice(true);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each(['ios', 'android'])('Quiet Live and the notice to leave (%s)', (platform) => {
  beforeEach(() => void (h.platform = platform));

  it('held while Live is open, back when it closes; a gig days away stays with the phone', async () => {
    app();
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
    const live = openLive();
    await waitFor(() => expect(waiting(TODAY)).toBeUndefined());
    expect(waiting(SATURDAY)).toBeTruthy();
    live.unmount();
    await waitFor(() => expect(waiting(TODAY)?.sound).toBe('default'));
  });

  it('its moment passed during Live: not told late', async () => {
    app();
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
    const live = openLive();
    await waitFor(() => expect(waiting(TODAY)).toBeUndefined());
    vi.setSystemTime(new Date(2026, 10, 16, 13, 50));
    live.unmount();
    await settle();
    expect(waiting(TODAY)).toBeUndefined();
    expect(waiting(SATURDAY)).toBeTruthy();
  });

  it('the app killed during Live: at the next opening it is back, before the events are read', async () => {
    const first = app();
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
    const live = openLive();
    await waitFor(() => expect(waiting(TODAY)).toBeUndefined());
    first.unmount(); // the process goes: nothing runs any more
    live.unmount();
    await settle();
    expect(waiting(TODAY)).toBeUndefined();
    app(false, []);
    await waitFor(() => expect(waiting(TODAY)?.title).toBe('Leave by 2 PM'));
  });

  it('a song sounding holds it too', async () => {
    app();
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
    let end = () => {};
    act(() => void (end = holdSound()));
    await waitFor(() => expect(waiting(TODAY)).toBeUndefined());
    act(() => end());
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
  });

  it('a song only read: it shows, without a sound', async () => {
    app();
    await waitFor(() => expect(waiting(TODAY)).toBeTruthy());
    let end = () => {};
    act(() => void (end = holdKeepAwake()));
    await waitFor(() => expect(waiting(TODAY)?.channelId).toBe('bandwith_quiet'));
    expect(waiting(TODAY)?.sound).toBeUndefined();
    act(() => end());
    await waitFor(() => expect(waiting(TODAY)?.sound).toBe('default'));
  });

  it('read while Live is already open: the one due is not written', async () => {
    openLive();
    app();
    await waitFor(() => expect(waiting(SATURDAY)).toBeTruthy());
    await settle();
    expect(waiting(TODAY)).toBeUndefined();
  });
});

// Screens review, finding 1: a stage that couldn't be read lost the doors, and the notice moved two hours later.
describe('a failed read keeps the waiting notice as it is', () => {
  const doorsGig = () => [gig({ eventId: 'sat', date: '2026-11-21', loadInTime: undefined })];
  const doors = { data: { data: { showInfo: { doors: '18:30' } } }, error: null };
  it.each([
    ['says an error', () => h.stage.mockResolvedValue({ data: null, error: new Error('offline') })],
    ['throws', () => h.stage.mockRejectedValue(new Error('offline'))],
  ])('the read %s', async (_, fail) => {
    h.stage.mockResolvedValue(doors);
    const view = renderHook((l: ListedGig[]) => useLeaveNotices(l, 'me', true), { initialProps: doorsGig() });
    await waitFor(() => expect(waiting(SATURDAY)?.title).toBe('Leave by 5:30 PM'));
    fail();
    view.rerender(doorsGig());
    await waitFor(() => expect(h.stage).toHaveBeenCalledTimes(2));
    await settle();
    expect(waiting(SATURDAY)?.title).toBe('Leave by 5:30 PM');
  });

  it('with none waiting, none is written from the show time', async () => {
    h.stage.mockResolvedValue({ data: null, error: new Error('offline') });
    renderHook(() => useLeaveNotices(LIST_DOORS, 'me', true));
    await waitFor(() => expect(h.stage).toHaveBeenCalled());
    await settle();
    expect(waiting(SATURDAY)).toBeUndefined();
  });
});
const LIST_DOORS = [gig({ eventId: 'sat', date: '2026-11-21', loadInTime: undefined })];
