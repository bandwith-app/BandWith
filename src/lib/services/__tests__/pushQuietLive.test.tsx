import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, render } from '@testing-library/react';

// Quiet Live (owner, Dec 26): a push during Live makes no banner and no sound; after Live it does.
const h = vi.hoisted(() => ({ listeners: {} as Record<string, (n: unknown) => unknown>, scheduled: [] as { notifications: { sound?: string; channelId?: string }[] }[], platform: 'ios' }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => h.platform, isPluginAvailable: () => false },
  registerPlugin: () => ({ set: async () => undefined }),
}));
vi.mock('@capacitor/push-notifications', () => ({
  PushNotifications: {
    addListener: (name: string, fn: (n: unknown) => unknown) => {
      h.listeners[name] = fn;
      return Promise.resolve({ remove: async () => undefined });
    },
  },
}));
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    requestPermissions: async () => ({}),
    schedule: async (o: never) => void h.scheduled.push(o),
    addListener: () => Promise.resolve({ remove: async () => undefined }),
  },
}));
vi.mock('../../supabase', () => ({ supabase: {} }));

import { setupNativePushListeners } from '../pushNotifications';
import { useBeOnStage } from '@/lib/onStage';
import { holdKeepAwake } from '@/lib/keepAwake';
import { holdSound, quietNow } from '@/lib/liveMode';
import { takeArrived } from '@/lib/quietLive';
import { watchChatRead } from '@/lib/chatRead';
import { noteTouch } from '@/lib/someoneHere';

/** Live, whoever has it open: the leader, a member who follows, the stage manager (all three are Stage mode). */
const Live = () => {
  useBeOnStage();
  return null;
};
const push = (data: Record<string, unknown> = {}, id = 'p1') => h.listeners.pushNotificationReceived({ id, title: 'Jonah R.', body: 'Where are you?', data });
const onNotification = vi.fn();

describe.each(['ios', 'android'])('Quiet Live: BandWith’s own notifications (%s)', (platform) => {
  let off = () => {};
  beforeEach(() => {
    h.platform = platform;
    h.scheduled.length = 0;
    onNotification.mockClear();
    takeArrived();
    off = setupNativePushListeners(onNotification, vi.fn());
  });
  afterEach(() => {
    off();
    cleanup();
  });

  it('during Live: no banner, no sound; it is counted, and the app hears of it', async () => {
    render(<Live />);
    expect(quietNow()).toBe('silent');
    await push({ message_id: 'm1', chat_id: 'c1' });
    await push({ type: 'event_invite', notification_id: 'n1' });
    expect(h.scheduled).toHaveLength(0);
    expect(onNotification).toHaveBeenCalledTimes(2);
    // The same message again, from the inbox's own channel: once.
    await push({ message_id: 'm1', chat_id: 'c1' }, 'p2');
    expect(takeArrived()).toEqual({ count: 2, chats: false });
  });

  it('the banner the app posts itself is known by what it tells about, so it leaves the phone once that is read', async () => {
    const inFront = vi.fn();
    window.addEventListener('bw:push-in-front', inFront);
    localStorage.removeItem('bw.postedNotices');
    await push({ type: 'event_update', notification_id: 'n9' });
    window.removeEventListener('bw:push-in-front', inFront);
    const id = (h.scheduled[0].notifications[0] as { id?: number }).id;
    expect(JSON.parse(localStorage.getItem('bw.postedNotices')!)[String(id)]).toMatchObject({ notice: 'n9' });
    expect(inFront).toHaveBeenCalledTimes(1);
  });

  it('the chat open: no banner while somebody reads it; left alone for 2 minutes, a banner as for any chat', async () => {
    vi.useFakeTimers();
    noteTouch();
    const chat = watchChatRead('c1', () => true, vi.fn());
    try {
      await push({ message_id: 'm5', chat_id: 'c1' }, 'p5');
      expect(h.scheduled).toHaveLength(0);
      vi.advanceTimersByTime(3 * 60_000);
      await push({ message_id: 'm6', chat_id: 'c1' }, 'p6');
      expect(h.scheduled).toHaveLength(1);
    } finally {
      chat.stop();
      vi.useRealTimers();
    }
  });

  it('after Live: the banner and its sound are back', async () => {
    const live = render(<Live />);
    live.unmount();
    expect(quietNow()).toBe('normal');
    await push();
    expect(h.scheduled).toHaveLength(1);
    expect(h.scheduled[0].notifications[0].sound).toBe('default');
    expect(h.scheduled[0].notifications[0].channelId).toBe('bandwith_messages');
  });

  it('at home, while a song, a click or a count sounds: nothing; when it stops: shown without sound while the song is read', async () => {
    const awake = holdKeepAwake();
    const stop = holdSound();
    await push();
    expect(h.scheduled).toHaveLength(0);
    stop();
    expect(quietNow()).toBe('muted');
    await push();
    expect(h.scheduled).toHaveLength(1);
    expect(h.scheduled[0].notifications[0].sound).toBeUndefined();
    expect(h.scheduled[0].notifications[0].channelId).toBe('bandwith_quiet');
    awake();
    expect(quietNow()).toBe('normal');
  });

  it('a recording playing in the page is sound too', async () => {
    const a = document.createElement('audio');
    Object.defineProperty(a, 'paused', { value: false });
    document.body.append(a);
    await push();
    expect(h.scheduled).toHaveLength(0);
    a.remove();
    await push();
    expect(h.scheduled).toHaveLength(1);
  });

  it('what Live itself needs still comes: the live pack’s refresh', async () => {
    render(<Live />);
    const seen = vi.fn();
    const { LIVE_PACK_REFRESH_EVENT } = await import('@/lib/livePack');
    window.addEventListener(LIVE_PACK_REFRESH_EVENT, seen);
    await push({ type: 'live_pack_refresh', event_id: 'e1' });
    window.removeEventListener(LIVE_PACK_REFRESH_EVENT, seen);
    expect(seen).toHaveBeenCalled();
    expect(takeArrived().count).toBe(0);
  });
});
