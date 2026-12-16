import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/**
 * A tiny stand-in for the Supabase stage channel: every hook instance is a
 * phone; a broadcast reaches the others (self: false), presence joins are
 * announced.
 */
type Handler = { type: string; event: string; cb: (msg: unknown) => void };
// One entry per channel: the stage topic and, since #283, the clock topic (members' pings) of the same phone.
/** Presence that never announces (it lags, or the channel doesn't relay it): only states and beats arrive. */
let quietPresence = false;
const phones: { key: string; topic: string; handlers: Handler[]; lead?: boolean }[] = [];
/** The phone whose stage channel was made last: its clock channel (no presence key) comes right after. */
let lastKey = '';
/** Clock skew of a phone's pongs (its clock minus the others'). */
const skew: Record<string, number> = {};
const bus = {
  send(from: string, topic: string, event: string, payload: unknown) {
    // Answers to pings: the old event, and the one for members' pings on the clock topic (#283).
    if (event.includes('pong') && skew[from]) payload = { ...(payload as object), t1: (payload as { t1: number }).t1 + skew[from] };
    for (const p of phones)
      if (p.key !== from && p.topic === topic) p.handlers.filter((h) => h.type === 'broadcast' && h.event === event).forEach((h) => h.cb({ payload }));
  },
};
vi.mock('@/lib/supabase', () => ({
  supabase: {
    channel: (topic: string, opts: { config: { presence?: { key: string } } }) => {
      const stage = !!opts.config.presence;
      if (opts.config.presence) lastKey = opts.config.presence.key;
      const phone = { key: lastKey, topic, handlers: [] as Handler[] };
      phones.push(phone);
      const ch = {
        on(type: string, filter: { event: string }, cb: (msg: unknown) => void) {
          phone.handlers.push({ type, event: filter.event, cb });
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          (phone as { status?: (s: string) => void }).status = cb;
          cb('SUBSCRIBED');
          return ch;
        },
        // Like Supabase presence: the others hear who joined (a leader says so), and the one
        // joining hears who is already there (Stage tells "no leader here" from it).
        track: async (meta?: { lead?: boolean }) => {
          if (!stage || quietPresence) return;
          (phone as { lead?: boolean }).lead = meta?.lead === true;
          const tell = (to: typeof phone, from: typeof phone) =>
            to.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: from.key, newPresences: [{ lead: (from as { lead?: boolean }).lead }] }));
          for (const p of phones) {
            if (p.key === phone.key || !p.handlers.some((h) => h.type === 'presence')) continue;
            tell(p, phone);
            tell(phone, p);
          }
        },
        send: async (m: { event: string; payload: unknown }) => bus.send(phone.key, topic, m.event, m.payload),
        __phone: phone,
      };
      return ch;
    },
    removeChannel: async (ch: { __phone: { key: string; topic: string } }) => {
      const i = phones.findIndex((p) => p === ch.__phone);
      if (i >= 0) phones.splice(i, 1);
    },
  },
}));
// Stable functions, like the real hook's.
const bleStub = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
// The options each phone gave Bluetooth: a test plays what its link hears (onLive).
const bleOpts: Array<{ onLive: (event: string, payload: unknown, signed?: boolean) => void }> = [];
vi.mock('../useStageBle', () => ({
  useStageBle: (o: (typeof bleOpts)[number]) => {
    bleOpts.push(o);
    return bleStub;
  },
}));

import { useStageLive } from '../useStageLive';
import { PLAYHEAD_EVENT, startPlayhead, stopPlayhead } from '@/lib/playhead';

/**
 * 12-14 store capture (two phones on a Brooklyn rooftop set): a follower's lit
 * line and chords stayed dark until the leader pressed Stop and Play again.
 * - After a peek, the follower said "Following" but stayed on the song it
 *   looked at, while the leader's playhead ran on another: nothing to light.
 * - With no leader on the channel or linked (offline), "Following" stayed and
 *   Next opened a peek that came back to nothing.
 */
const SONGS = [
  { id: 'row-1', songId: 'song-1' },
  { id: 'row-2', songId: 'song-2' },
  { id: 'row-3', songId: 'song-3' },
];
const phone = (isLeader: boolean, v2 = true) =>
  renderHook(() => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader, v2 }));


/** The leader's phone drops off the channel (Wi-Fi gone) or comes back: presence as Supabase tells it. */
const leaderPresence = (event: 'join' | 'leave', stillThere = false) => {
  const leader = phones.find((p) => p.lead)!;
  for (const p of phones) {
    if (p.key === leader.key || !p.handlers.some((h) => h.type === 'presence')) continue;
    const hear = (to: typeof p, msg: unknown) => to.handlers.filter((h) => h.type === 'presence' && h.event === event).forEach((h) => h.cb(msg));
    // A reconnect: the old presence leaves after the new one joined, under the same key.
    const left = { key: leader.key, leftPresences: [{ lead: true }], currentPresences: stillThere ? [{ lead: true }] : [] };
    hear(p, event === 'join' ? { key: leader.key, newPresences: [{ lead: true }] } : left);
    // Back on the channel, the leader hears the member too (and sends its last state again, same seq).
    if (event === 'join') hear(leader, { key: p.key, newPresences: [{ lead: false }] });
  }
};

/** This phone's own channels drop (its internet gone): no presence leave reaches it. */
const offline = (key: string) => {
  for (const p of phones.filter((q) => q.key === key)) (p as { status?: (s: string) => void }).status?.('CHANNEL_ERROR');
};

beforeEach(() => {
  phones.length = 0;
  for (const k of Object.keys(skew)) delete skew[k];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  quietPresence = false;
});

describe('useStageLive v2: the follower lands back on the playing song', () => {
  it("back from a peek, it is on the song the leader's playhead plays, even if the leader never changed song", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-1', bpm: 100, startAt: Date.now() })));
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => vi.advanceTimersByTime(8_100));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-1');
    expect(member.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-1' });
  });

  it('back from a peek with nothing playing and no move from the leader: on the song it was on before', () => {
    phone(true);
    const member = phone(false);
    act(() => member.result.current.go(2));
    expect(member.result.current.currentId).toBe('row-3');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-1');
  });

  it("back from a peek: the leader's newer move wins over a playhead whose stop never came", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-1', bpm: 100, startAt: Date.now() })));
    act(() => member.result.current.go(1));
    // The stop is lost on the way; the move to row-3 arrives.
    const send = bus.send;
    bus.send = (from, topic, event, payload) => (event.includes('playhead') ? undefined : send(from, topic, event, payload));
    act(() => leader.result.current.playhead.set(stopPlayhead(leader.result.current.playhead.state!)));
    act(() => leader.result.current.select(2));
    bus.send = send;
    act(() => vi.advanceTimersByTime(8_100));
    expect(member.result.current.followMode).toBe('following');
    expect(member.result.current.currentId).toBe('row-3');
  });

  it("while peeking, the leader's playhead doesn't pull the follower away from the song it looks at", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => member.result.current.go(1));
    act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-3', bpm: 100, startAt: Date.now() })));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.followMode).toBe('peeking');
  });
});

describe('useStageLive v2: no leader connected', () => {
  it('Next moves this phone on its own, like "Stay here": no peek, no "Following"', () => {
    const member = phone(false);
    expect(member.result.current.leaderHere).toBe(false);
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.followMode).toBe('own');
    expect(member.result.current.peekUntil).toBeNull();
    act(() => vi.advanceTimersByTime(10_000));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-3');
  });

  it('a leader here: the follower follows it, and a step is a peek again', () => {
    const member = phone(false);
    const leader = phone(true);
    expect(member.result.current.leaderHere).toBe(true);
    act(() => leader.result.current.select(2));
    expect(member.result.current.currentId).toBe('row-3');
    act(() => member.result.current.go(-1));
    expect(member.result.current.followMode).toBe('peeking');
  });

  it('the leader back after a solo step: this phone stays where it went until Follow, then lands on the leader\'s song', () => {
    const member = phone(false);
    const leader = phone(true);
    act(() => leader.result.current.select(0));
    act(() => leaderPresence('leave'));
    expect(member.result.current.leaderHere).toBe(false);
    act(() => member.result.current.go(1));
    act(() => leaderPresence('join'));
    expect(member.result.current.leaderHere).toBe(true);
    // Not pulled away by itself (and not "Following" on the wrong song): Follow is one tap.
    expect(member.result.current.followMode).toBe('own');
    expect(member.result.current.currentId).toBe('row-2');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-1');
  });

  it("this phone's internet gone, no leave heard: the leader isn't here any more, a step is solo", () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(0));
    expect(member.result.current.leaderHere).toBe(true);
    const key = phones[phones.length - 1].key;
    act(() => offline(key));
    expect(member.result.current.leaderHere).toBe(false);
    act(() => member.result.current.go(1));
    expect(member.result.current.followMode).toBe('own');
    act(() => vi.advanceTimersByTime(10_000));
    expect(member.result.current.currentId).toBe('row-2');
  });
});

describe('useStageLive v2: Follow again, the edge cases', () => {
  it('a phone with an older setlist (Bluetooth "outdated") is not moved by the playhead it hears', () => {
    bleStub.status = 'outdated';
    try {
      const member = phone(false);
      // The playhead alone, from the live channel: since 12-14 a leader's Play also sends its song as a
      // state, which moves an outdated phone like any leader's step; the playhead by itself must not.
      const stage = phones.find((p) => p.handlers.some((h) => h.type === 'presence'))!;
      act(() => bus.send('leader-phone', stage.topic, PLAYHEAD_EVENT, startPlayhead({ from: 'leader-phone', songId: 'row-1', bpm: 100, startAt: Date.now() })));
      expect(member.result.current.playhead.state).toMatchObject({ on: true, songId: 'row-1' });
      act(() => member.result.current.setFollowing(false));
      act(() => member.result.current.go(1));
      act(() => member.result.current.setFollowing(true));
      expect(member.result.current.currentId).toBe('row-2');
    } finally {
      bleStub.status = 'off';
    }
  });

  it('a peek left open when Live closed is forgotten: Follow next time does not jump to its song', () => {
    const leader = phone(true);
    const member = renderHook((p: { open: boolean }) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: p.open, isLeader: false, v2: true }), { initialProps: { open: true } });
    act(() => leader.result.current.select(2));
    act(() => member.result.current.go(-2));
    expect(member.result.current.followMode).toBe('peeking');
    member.rerender({ open: false });
    leader.unmount();
    member.rerender({ open: true });
    act(() => member.result.current.setFollowing(false));
    act(() => member.result.current.go(1));
    expect(member.result.current.currentId).toBe('row-2');
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-2');
  });
  it('the leader gone during a peek: the next step is on its own too, no jump back to where the peek began', () => {
    const leader = phone(true);
    const member = phone(false);
    act(() => member.result.current.go(1));
    expect(member.result.current.followMode).toBe('peeking');
    act(() => leaderPresence('leave'));
    act(() => member.result.current.go(1));
    expect(member.result.current.followMode).toBe('own');
    act(() => vi.advanceTimersByTime(10_000));
    expect(member.result.current.currentId).toBe('row-3');
    expect(leader.result.current.isLeader).toBe(true);
  });

  it("a leader's old presence leaving after its new one joined (a reconnect): the leader is still here", () => {
    phone(true);
    const member = phone(false);
    act(() => leaderPresence('leave', true));
    expect(member.result.current.leaderHere).toBe(true);
  });

  it('Follow never takes its song from a playhead heard only over Bluetooth (its songs not checked)', () => {
    const member = phone(false);
    const ble = bleOpts[bleOpts.length - 1];
    act(() => ble.onLive(PLAYHEAD_EVENT, startPlayhead({ from: 'ble-leader', songId: 'row-1', bpm: 100, startAt: Date.now() }), true));
    expect(member.result.current.playhead.state).toMatchObject({ on: true });
    act(() => member.result.current.setFollowing(false));
    act(() => member.result.current.go(1));
    act(() => member.result.current.setFollowing(true));
    expect(member.result.current.currentId).toBe('row-2');
  });

  it('a member made stage manager while peeking: the old peek does not take this phone back', () => {
    phone(true);
    const me = renderHook((p: { isLeader: boolean }) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs: SONGS, open: true, isLeader: p.isLeader, v2: true }), { initialProps: { isLeader: false } });
    act(() => me.result.current.go(1));
    expect(me.result.current.followMode).toBe('peeking');
    me.rerender({ isLeader: true });
    act(() => me.result.current.select(2));
    act(() => vi.advanceTimersByTime(8_100));
    expect(me.result.current.currentId).toBe('row-3');
  });
});

describe('useStageLive v2: a leader that only pressed Play (follow-up 12-14)', () => {
  it("Play sends the leader's song as a state too: a follower without the channel finds it over Bluetooth", () => {
    const sent: unknown[] = [];
    const publish = bleStub.publish;
    bleStub.publish = ((state: unknown) => void sent.push(state)) as unknown as typeof bleStub.publish;
    try {
      const leader = phone(true);
      const member = phone(false);
      // A long drop: the member's internet is gone before the leader plays; nothing reaches it
      // over Realtime any more (its channels leave the bus), only Bluetooth links them.
      const memberKey = phones[phones.length - 1].key;
      act(() => offline(memberKey));
      for (const p of phones) if (p.key === memberKey) p.topic = 'dropped';
      // The leader never moved: it opened Live on song 1 and pressed Play on song 2's row.
      act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-2', bpm: 100, startAt: Date.now() })));
      expect(sent).toContainEqual(expect.objectContaining({ songId: 'row-2' }));
      expect(member.result.current.currentId).toBe('row-1');
      // On its own it went to song 3, and stays there past any return-from-peek timer.
      act(() => member.result.current.go(2));
      act(() => vi.advanceTimersByTime(12_000));
      expect(member.result.current.currentId).toBe('row-3');
      // Bluetooth still links them: the leader's state arrives, signed, as on the device.
      const ble = bleOpts[bleOpts.length - 1] as unknown as { onState: (s: unknown, signed?: boolean) => void };
      act(() => ble.onState(sent[sent.length - 1], true));
      act(() => member.result.current.setFollowing(true));
      expect(member.result.current.currentId).toBe('row-2');
    } finally {
      bleStub.publish = publish;
    }
  });

  it('Play, then a re-align on the same song: one state, not one per call (Codex on #586)', () => {
    const sent: unknown[] = [];
    const publish = bleStub.publish;
    bleStub.publish = ((state: unknown) => void sent.push(state)) as unknown as typeof bleStub.publish;
    try {
      const leader = phone(true);
      act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-2', bpm: 100, startAt: Date.now() })));
      act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-2', bpm: 100, startAt: Date.now() + 500 })));
      act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-2', bpm: 104, startAt: Date.now() + 900 })));
      expect(sent.filter((x) => (x as { songId?: string }).songId === 'row-2')).toHaveLength(1);
    } finally {
      bleStub.publish = publish;
    }
  });

  it('Play again on the same song does not send another state', () => {
    const sent: unknown[] = [];
    const publish = bleStub.publish;
    bleStub.publish = ((state: unknown) => void sent.push(state)) as unknown as typeof bleStub.publish;
    try {
      const leader = phone(true);
      act(() => leader.result.current.select(1));
      const before = sent.length;
      act(() => leader.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-2', bpm: 100, startAt: Date.now() })));
      expect(sent.length).toBe(before);
    } finally {
      bleStub.publish = publish;
    }
  });

  it("Play on the song another leader already sent: no new state, the lead does not change hands (review on #586)", () => {
    // The hook takes Bluetooth's publish when it renders: record from the start.
    const sent: unknown[] = [];
    const publish = bleStub.publish;
    bleStub.publish = ((state: unknown) => void sent.push(state)) as unknown as typeof bleStub.publish;
    try {
      const a = phone(true);
      const b = phone(true);
      act(() => b.result.current.select(2));
      expect(a.result.current.currentId).toBe('row-3');
      const before = sent.length;
      act(() => a.result.current.playhead.set(startPlayhead({ from: 'x', songId: 'row-3', bpm: 100, startAt: Date.now() })));
      expect(sent.length).toBe(before);
    } finally {
      bleStub.publish = publish;
    }
  });
});

describe("useStageLive: the leader's presence lags its states", () => {
  it('a member hearing the leader\'s moves counts it here (no "left Live"), until the moves stop', () => {
    quietPresence = true;
    const leader = phone(true);
    const member = phone(false);
    act(() => leader.result.current.select(1));
    act(() => vi.advanceTimersByTime(1_100));
    expect(member.result.current.currentId).toBe('row-2');
    expect(member.result.current.leaderHere).toBe(true);
    // The leader goes quiet (no state, no beat for long): no longer here.
    leader.unmount();
    act(() => vi.advanceTimersByTime(12_000));
    expect(member.result.current.leaderHere).toBe(false);
  });
});

