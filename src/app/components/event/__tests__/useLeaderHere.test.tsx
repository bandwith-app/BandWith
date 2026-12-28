/**
 * R1 (the walk of Dec 28): the gig page said "In sync with the leader" with nobody in Live. Now it hears who leads,
 * on the channel Live uses; and the channel, which Realtime frees only when the server answers, never stops Live
 * (nor the page, back from Live) from joining it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

type Handler = { event: string; cb: (msg: unknown) => void };
type Ch = { topic: string; state: 'closed' | 'joined' | 'leaving'; handlers: Handler[]; status?: (s: string) => void; tracked: unknown[] };
const net = vi.hoisted(() => ({ channels: [] as unknown[], freed: [] as Array<() => void> }));
// As supabase-js: one channel per topic; asked for while the old one is leaving, that one comes back, and never joins.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    getChannels: () => net.channels,
    channel: (name: string) => {
      const topic = `realtime:${name}`;
      const all = net.channels as (Ch & Record<string, unknown>)[];
      const have = all.find((c) => c.topic === topic);
      if (have) return have;
      const ch = {
        topic, state: 'closed', handlers: [], tracked: [],
        on: (type: string, f: { event: string }, cb: Handler['cb']) => (type === 'presence' && ch.handlers.push({ event: f.event, cb }), ch),
        subscribe: (cb: (s: string) => void) => {
          if (ch.state !== 'closed') return ch;
          ch.state = 'joined';
          ch.status = cb;
          cb('SUBSCRIBED');
          return ch;
        },
        send: async () => 'ok',
        track: async (meta: unknown) => void ch.tracked.push(meta),
      } as Ch & Record<string, unknown>;
      all.push(ch);
      return ch;
    },
    removeChannel: (ch: Ch) => {
      ch.state = 'leaving';
      return new Promise((done) => net.freed.push(() => {
        net.channels.splice(net.channels.indexOf(ch), 1);
        done('ok');
      }));
    },
  },
}));
vi.mock('../useStageBle', () => {
  const stub = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
  return { useStageBle: () => stub };
});

import { useLeaderHere } from '../useLeaderHere';
import { useStageLive } from '../useStageLive';

const TOPIC = 'realtime:stage:event:gig-1';
const stage = () => (net.channels as Ch[]).find((c) => c.topic === TOPIC);
const say = (event: 'join' | 'leave', msg: object) => act(() => stage()!.handlers.filter((h) => h.event === event).forEach((h) => h.cb(msg)));
const answer = async () => act(async () => { net.freed.splice(0).forEach((f) => f()); });

beforeEach(() => {
  localStorage.clear();
  net.channels.length = 0;
  net.freed.length = 0;
});
afterEach(async () => {
  cleanup();
  await answer();
});

describe('who leads, heard from the gig page', () => {
  it('nobody, a member in Live, the leader, the leader gone', () => {
    const { result } = renderHook(() => useLeaderHere('gig-1', true));
    expect(result.current).toEqual({ here: false, name: null });
    say('join', { key: 'm', newPresences: [{ lead: false, name: 'Sam' }] });
    expect(result.current.here).toBe(false);
    say('join', { key: 'l', newPresences: [{ lead: true, name: 'Leo Marsh' }] });
    expect(result.current).toEqual({ here: true, name: 'Leo' });
    say('leave', { key: 'l', currentPresences: [{ lead: true }] }); // a reconnect: still here
    expect(result.current.here).toBe(true);
    say('leave', { key: 'l', currentPresences: [] });
    expect(result.current).toEqual({ here: false, name: null });
  });

  it('only listens: nobody in Live sees this phone', () => {
    renderHook(() => useLeaderHere('gig-1', true));
    expect(stage()!.tracked).toEqual([]);
  });

  it('gives up the lead (standby), or the signal goes: nobody', () => {
    const { result } = renderHook(() => useLeaderHere('gig-1', true));
    const lead = () => say('join', { key: 'l', newPresences: [{ lead: true, name: 'Leo' }] });
    lead();
    say('join', { key: 'l', newPresences: [{ lead: false, name: 'Leo' }] });
    expect(result.current.here).toBe(false);
    lead();
    act(() => stage()!.status!('CHANNEL_ERROR'));
    expect(result.current.here).toBe(false);
  });

  it('off: no channel', () => {
    renderHook(() => useLeaderHere('gig-1', false));
    expect(net.channels).toHaveLength(0);
  });
});

describe('the page and Live take turns on the channel', () => {
  const page = () =>
    renderHook(({ open }) => {
      const live = useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: [{ id: 'r1', title: 'Superstition' }], open, isLeader: false, v2: true });
      return { live, leader: useLeaderHere('gig-1', !open) };
    }, { initialProps: { open: false } });

  it('Live joins once the page has left it, and the page again after Live', async () => {
    const { result, rerender } = page();
    expect(stage()!.state).toBe('joined');
    rerender({ open: true });
    await answer();
    expect(result.current.live.connected).toBe(true);
    expect(stage()!.tracked).toHaveLength(1);
    rerender({ open: false });
    await answer();
    expect(stage()!.state).toBe('joined');
    say('join', { key: 'l', newPresences: [{ lead: true, name: 'Leo' }] });
    expect(result.current.leader).toEqual({ here: true, name: 'Leo' });
  });
});
