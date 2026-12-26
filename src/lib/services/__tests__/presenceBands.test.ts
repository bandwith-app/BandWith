import { afterEach, describe, it, expect, vi } from 'vitest';

const opened: string[] = [];
const said: string[] = [];
let bands = ['b1'];

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => false } }));
vi.mock('@capacitor/app', () => ({ App: { addListener: async () => ({ remove: () => {} }) } }));
vi.mock('../../supabase', () => {
  const query: any = {
    select: () => query,
    eq: () => query,
    then: (res: (v: unknown) => void) => res({ data: bands.map((band_id) => ({ band_id })), error: null }),
  };
  return {
    supabase: {
      from: () => query,
      channel: (topic: string) => {
        opened.push(topic);
        const ch: any = { on: () => ch, subscribe: (cb: (s: string) => void) => (cb('SUBSCRIBED'), ch), state: 'joined', presenceState: () => ({}), track: async () => void said.push(`+${topic.slice(-2)}`), untrack: async () => void said.push(`-${topic.slice(-2)}`) };
        return ch;
      },
      removeChannel: async () => {},
    },
  };
});

import { cleanupPresence, initPresence, refreshPresenceBands } from '../presence';

const flush = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => vi.useRealTimers());

describe('presence channels', () => {
  it('opens the channel of a band joined mid-session, once', async () => {
    initPresence('me');
    await flush();
    await flush();
    expect(opened).toEqual(['presence:band:b1']);

    bands = ['b1', 'b2'];
    refreshPresenceBands();
    await flush();
    refreshPresenceBands();
    await flush();
    expect(opened).toEqual(['presence:band:b1', 'presence:band:b2']);
  });

  // The screen stays on while the app is in front (owner, Dec 26): in front doesn't mean somebody is there.
  it('"Online" goes after 5 minutes with no touch, and is back at the next one', async () => {
    cleanupPresence();
    bands = ['b1'];
    vi.useFakeTimers();
    const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
    const touch = () => document.dispatchEvent(new Event('pointerdown'));
    touch();
    initPresence('me');
    await pass(10);
    said.length = 0;
    await pass(4 * 60_000);
    touch();
    await pass(4 * 60_000);
    expect(said).toEqual([]);
    await pass(2 * 60_000);
    expect(said).toEqual(['-b1']);
    await pass(60 * 60_000);
    expect(said).toEqual(['-b1']);
    touch();
    touch();
    await pass(10);
    expect(said).toEqual(['-b1', '+b1']);
  });
});
