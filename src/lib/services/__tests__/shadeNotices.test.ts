import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  platform: 'android',
  opened: 1000,
  list: [] as unknown[],
  removed: vi.fn(async () => {}),
  iphone: { list: vi.fn(async () => ({ notifications: [] as unknown[] })), remove: vi.fn(async () => {}) },
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => h.platform }, registerPlugin: () => h.iphone }));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: { getDeliveredNotifications: async () => ({ notifications: h.list }), removeDeliveredNotifications: h.removed },
}));
vi.mock('@/lib/appResume', () => ({ openedAt: () => h.opened }));

const load = () => import('../shadeNotices');
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ now: 5000 });
  localStorage.clear();
  h.platform = 'android';
  h.opened = 1000;
  h.list = [];
  h.removed.mockClear();
  return () => vi.useRealTimers();
});

describe('Android', () => {
  it('reads the ids the service put on them, without the heading of a pile', async () => {
    h.list = [
      { id: 0, tag: 'g', groupSummary: true, data: {} },
      { id: 0, tag: 'bw:1', groupSummary: false, data: { bw_notification_id: 'n1' } },
      { id: 0, tag: 'bw:2', groupSummary: false, data: { bw_chat_id: 'c1', bw_message_id: 'm1' } },
    ];
    const { shadeNotices, takeDown } = await load();
    const found = await shadeNotices();
    expect(found).toEqual([
      { id: 0, tag: 'bw:1', notice: 'n1', chat: undefined, since: 1000 },
      { id: 0, tag: 'bw:2', notice: undefined, chat: 'c1', since: 1000 },
    ]);
    await takeDown([found[1]]);
    expect(h.removed).toHaveBeenCalledWith({ notifications: [{ id: 0, tag: 'bw:2' }] });
    await takeDown([]);
    expect(h.removed).toHaveBeenCalledTimes(1);
  });

  it('found on opening: here since before it; found later: since now; and that never changes', async () => {
    const { shadeNotices } = await load();
    h.list = [{ id: 0, tag: 'a' }];
    await shadeNotices();
    vi.setSystemTime(9000);
    h.list = [{ id: 0, tag: 'a' }, { id: 0, tag: 'b' }];
    expect((await shadeNotices()).map((n) => n.since)).toEqual([1000, 9000]);
    // Away and back: what came meanwhile was here before this opening.
    h.opened = 20_000;
    vi.setSystemTime(20_050);
    h.list.push({ id: 0, tag: 'c' });
    expect((await shadeNotices()).map((n) => n.since)).toEqual([1000, 9000, 20_000]);
  });

  it('one the app posted itself keeps its ids, also after a restart, until it is off the phone', async () => {
    const first = await load();
    first.notePosted(77, { notification_id: 'n7' });
    first.notePosted(78, { chatId: 'c8' });
    vi.setSystemTime(60_000);
    vi.resetModules();
    const { shadeNotices } = await load();
    h.list = [{ id: 77, data: {} }, { id: 78, data: {} }];
    expect(await shadeNotices()).toEqual([
      { id: 77, tag: undefined, notice: 'n7', chat: undefined, since: 5000 },
      { id: 78, tag: undefined, notice: undefined, chat: 'c8', since: 5000 },
    ]);
    h.list = [];
    await shadeNotices();
    expect(localStorage.getItem('bw.postedNotices')).toBeNull();
  });
});

it('iPhone: through BwNotices, which answers with no signal too', async () => {
  h.platform = 'ios';
  h.iphone.list.mockResolvedValueOnce({ notifications: [{ id: 'AB-1', data: { notification_id: 'n1' } }] });
  const { shadeNotices, takeDown } = await load();
  const found = await shadeNotices();
  expect(found[0]).toMatchObject({ id: 'AB-1', notice: 'n1' });
  await takeDown(found);
  expect(h.iphone.remove).toHaveBeenCalledWith({ ids: ['AB-1'] });
  expect(h.removed).not.toHaveBeenCalled();
});
