/**
 * E1 and E2 (the walk of Dec 27): a move by mistake in the middle of a song. From the side list there was no
 * "Moved the band to … · Undo", from Prev and Next neither, and Undo brought back the song but not the music:
 * everybody's lit line, chords and recording stayed stopped. Here the leader's real screen talks to a member
 * through the real messages.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, renderHook, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

type Handler = { type: string; event: string; cb: (msg: unknown) => void };
type Phone = { key: string; topic: string; handlers: Handler[]; lead?: boolean };
const net = vi.hoisted(() => ({ phones: [] as unknown[], lastKey: '' }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      const q: unknown = new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (r: unknown) => void) => ok({ data: null, error: null }) : () => q) });
      return q;
    },
    channel: (topic: string, opts: { config: { presence?: { key: string } } }) => {
      const stage = !!opts.config.presence;
      if (opts.config.presence) net.lastKey = opts.config.presence.key;
      const phone: Phone = { key: net.lastKey, topic, handlers: [] };
      const all = net.phones as Phone[];
      all.push(phone);
      const ch = {
        on(type: string, filter: { event: string }, cb: (msg: unknown) => void) {
          phone.handlers.push({ type, event: filter.event, cb });
          return ch;
        },
        subscribe(cb: (s: string) => void) {
          cb('SUBSCRIBED');
          return ch;
        },
        track: async (meta?: { lead?: boolean }) => {
          if (!stage) return;
          phone.lead = meta?.lead === true;
          const tell = (to: Phone, from: Phone) =>
            to.handlers.filter((h) => h.type === 'presence' && h.event === 'join').forEach((h) => h.cb({ key: from.key, newPresences: [{ lead: from.lead }] }));
          for (const p of all) {
            if (p.key === phone.key || !p.handlers.some((h) => h.type === 'presence')) continue;
            tell(p, phone);
            tell(phone, p);
          }
        },
        send: async (m: { event: string; payload: unknown }) => {
          for (const p of all) if (p.key !== phone.key && p.topic === topic) p.handlers.filter((h) => h.type === 'broadcast' && h.event === m.event).forEach((h) => h.cb({ payload: m.payload }));
        },
        __phone: phone,
      };
      return ch;
    },
    removeChannel: async (ch: { __phone: Phone }) => {
      const i = (net.phones as Phone[]).indexOf(ch.__phone);
      if (i >= 0) net.phones.splice(i, 1);
      if (ch.__phone.handlers.some((h) => h.type === 'presence')) for (const p of net.phones as Phone[]) p.handlers.filter((h) => h.type === 'presence' && h.event === 'leave').forEach((h) => h.cb({ key: ch.__phone.key }));
    },
  },
}));
vi.mock('@/app/components/event/useStageBle', () => {
  const stub = { status: 'off', publish: () => {}, publishLive: () => {}, burst: () => {}, clock: null };
  return { useStageBle: () => stub };
});

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';
import { useStageLive } from '@/app/components/event/useStageLive';
import { buildTimeline, pausePlayhead, playheadAt, startPlayhead } from '@/lib/playhead';
import { nowMs } from '@/lib/stageClick';
import { startCountIn } from '@/lib/countIn';
import { meterOf } from '@/lib/meter';
import { hasUnsavedChanges } from '@/lib/unsavedGuard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const size = { w: window.innerWidth, h: window.innerHeight };
const setSize = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
};

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'lyrics');
  net.phones.length = 0;
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountsIn();
  setSize(size.w, size.h);
});

// A made-up Brooklyn set: 24 bars of 2 s each.
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late';
const chart = { v: 1 as const, source: 'ireal' as const, title: 'x', time: '4/4', sections: [{ label: 'Verse', bars: Array.from({ length: 24 }, () => ({ chords: ['C'] })) }] };
const songs: StageSong[] = ['Canal Street', 'Superstition', 'Valerie'].map((title, i) => ({ id: `r${i + 1}`, songId: `s${i + 1}`, title, key: 'C', bpm: 120, lyrics, chart }));
const line = buildTimeline({ bpm: 120, lyrics, chart })!;

const useStage = (isLeader: boolean) => useStageLive({ eventId: 'gig-1', setlistId: 'list-1', songs, open: true, isLeader, v2: true });
let leader: ReturnType<typeof useStage>;
const Leader: React.FC<{ kind?: 'gig' | 'rehearsal'; onClose?: () => void }> = ({ kind, onClose = vi.fn() }) => {
  leader = useStage(true);
  return <StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" kind={kind} steps={[]} songs={leader.songs as StageSong[]} bandId="b1" live={leader as unknown as StageLiveControls} onClose={onClose} />;
};
const start = (kind?: 'gig' | 'rehearsal') => {
  render(<Leader kind={kind} />);
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
  const member = renderHook(() => useStage(false)).result;
  return member;
};
const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
/** The song plays, three seconds in. */
const play = () => {
  act(() => leader.playhead.set(startPlayhead({ from: 'x', songId: leader.currentId, bpm: 120, startAt: nowMs() })));
  wait(3_000);
};
const undo = () => screen.queryByRole('button', { name: /^Moved the band to .+ · Undo$/ });
const next = () => fireEvent.click(screen.getByRole('button', { name: 'Next song' }));

const DOORS: [string, () => void][] = [
  ['Next', next],
  // (Held: from a song that runs, one press moves no band.)
  ['a pedal', () => (fireEvent.keyDown(document.body, { key: 'PageDown' }), fireEvent.keyDown(document.body, { key: 'PageDown', repeat: true }), fireEvent.keyUp(document.body, { key: 'PageDown' }))],
];

describe('a move by mistake, mid-song', () => {
  it.each(DOORS)('%s: the band is told where it went, and Undo puts it back, still playing in its place', (_door, move) => {
    const member = start();
    play();
    const before = leader.playhead.state!;
    // (A pedal steps the sections while the song plays: the last one, then the song.)
    move();
    expect(member.current.currentId).toBe('r2');
    expect(member.current.playhead.state?.on).toBe(false);
    expect(undo()).toHaveAccessibleName('Moved the band to Superstition · Undo');
    wait(1_500);
    fireEvent.click(undo()!);
    // Everybody is back on the song, on its clock: 4.5 s in, not from the top.
    for (const phone of [leader, member.current]) {
      expect(phone.currentId).toBe('r1');
      expect(phone.playhead.state).toMatchObject({ on: true, songId: 'r1', startAt: before.startAt, bar: before.bar, bpm: 120 });
      expect(playheadAt(line, phone.playhead.state!, nowMs(), 0).bar).toBe(2);
    }
    expect(undo()).toBeNull();
  });

  it('Previous too', () => {
    const member = start();
    act(() => leader.select(1));
    play();
    fireEvent.click(screen.getByRole('button', { name: 'Previous song' }));
    expect(member.current.currentId).toBe('r1');
    fireEvent.click(undo()!);
    expect(member.current.currentId).toBe('r2');
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r2' });
  });

  it('two taps on Next: Undo goes back to the song that was playing, not to the one in between', () => {
    const member = start();
    play();
    next();
    wait(200);
    next();
    expect(member.current.currentId).toBe('r3');
    fireEvent.click(undo()!);
    expect(member.current.currentId).toBe('r1');
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
  });

  it('nothing was playing: Undo brings the song back and nothing starts', () => {
    const member = start();
    next();
    fireEvent.click(undo()!);
    expect(member.current.currentId).toBe('r1');
    expect(member.current.playhead.state?.on ?? false).toBe(false);
    expect(screen.queryByText(/Press Play/)).toBeNull();
  });

  it('paused at a rehearsal: back paused, in the same place', () => {
    const member = start('rehearsal');
    play();
    act(() => leader.playhead.set(pausePlayhead(leader.playhead.state!, nowMs(), line)));
    next();
    expect(member.current.playhead.state?.paused).toBeUndefined();
    fireEvent.click(undo()!);
    expect(member.current.playhead.state).toMatchObject({ on: false, paused: true, bar: 1, songId: 'r1' });
  });

  it('a count cut short is not started again: the song comes back and it says so', () => {
    const member = start();
    act(() => {
      const count = startCountIn({ from: 'x', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: nowMs() });
      leader.countIn.set(count);
      leader.playhead.set(startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: nowMs() + 6_000 }));
    });
    wait(1_000);
    next();
    expect(member.current.countIn.state?.on ?? false).toBe(false);
    fireEvent.click(undo()!);
    expect(member.current.currentId).toBe('r1');
    expect(member.current.playhead.state?.on).toBe(false);
    expect(member.current.countIn.state?.on ?? false).toBe(false);
    expect(screen.getByText('Canal Street stopped. Press Play to start it again.')).toBeTruthy();
  });

  it('once the band starts the new song there is nothing to undo', () => {
    start();
    play();
    next();
    act(() => leader.playhead.set(startPlayhead({ from: 'x', songId: 'r2', bpm: 120, startAt: nowMs() })));
    expect(undo()).toBeNull();
  });
});

describe('the setlist beside the song (a tablet, a computer)', () => {
  const rail = () => document.querySelector('[data-v2-rail]') as HTMLElement;
  it('a tap on another song moves the band with the same Undo', () => {
    setSize(1024, 768);
    const member = start();
    play();
    fireEvent.click(within(rail()).getByRole('button', { name: /Valerie/ }));
    expect(member.current.currentId).toBe('r3');
    expect(undo()).toHaveAccessibleName('Moved the band to Valerie · Undo');
    fireEvent.click(undo()!);
    expect(member.current.currentId).toBe('r1');
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r1' });
  });

  it('the second tap of a double one never moves the band again', () => {
    setSize(1024, 768);
    const member = start();
    play();
    fireEvent.click(within(rail()).getByRole('button', { name: /Superstition/ }));
    wait(150);
    fireEvent.click(within(rail()).getByRole('button', { name: /Valerie/ }));
    expect(member.current.currentId).toBe('r2');
    wait(600);
    fireEvent.click(within(rail()).getByRole('button', { name: /Valerie/ }));
    expect(member.current.currentId).toBe('r3');
  });

  it('a tablet held upright: the dots over the song too', () => {
    setSize(820, 1180);
    const member = start();
    play();
    const top = document.querySelector('[data-v2-top-deck]') as HTMLElement;
    fireEvent.click(within(top).getByRole('button', { name: /Valerie/ }));
    expect(member.current.currentId).toBe('r3');
    expect(undo()).toHaveAccessibleName('Moved the band to Valerie · Undo');
  });
});

/** The night is over: Exit Live on the end's card asked "Leave Live?" about a song that had already ended. */
describe('the last song has ended', () => {
  /** On the last song, played for `ms`; the member's phone beside it. */
  const last = (ms: number, w = 390, h = 844) => {
    setSize(w, h);
    const onClose = vi.fn();
    const view = render(<Leader onClose={() => { onClose(); view.unmount(); }} />);
    const member = renderHook(() => useStage(false)).result;
    act(() => leader.select(2));
    act(() => leader.playhead.set(startPlayhead({ from: 'x', songId: 'r3', bpm: 120, startAt: nowMs() })));
    wait(ms);
    return { onClose, member };
  };
  const exit = () => fireEvent.click(within(document.querySelector('[data-v2-set-end]') as HTMLElement).getByRole('button', { name: 'Exit Live' }));

  it.each([['a phone', 390, 844], ['a tablet', 1024, 768], ['a tablet held upright', 820, 1180]])('%s: nothing runs, so Exit Live leaves at once, and the band is told as ever', (_, w, h) => {
    const { onClose, member } = last(50_000, w, h);
    expect(member.current.playhead.state).toMatchObject({ on: true, songId: 'r3' });
    expect(member.current.leaderHere).toBe(true);
    expect(hasUnsavedChanges()).toBe(false);
    exit();
    expect(screen.queryByText('Leave Live?')).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
    wait(1_000);
    // Nobody keeps a song on that is over, nor a leader who is gone.
    expect(member.current.playhead.state?.on ?? false).toBe(false);
    expect(member.current.leaderHere).toBe(false);
    expect(member.current.currentId).toBe('r3');
    cleanup();
    // What the member reads then.
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} bandId="b1" live={member.current as unknown as StageLiveControls} onClose={vi.fn()} />);
    expect(document.querySelector('[data-v2-transport]')).toHaveTextContent('Waiting for the leader');
    expect(screen.queryByText(/^Following|leads$/)).toBeNull();
  });

  it('still in the song: it asks, as before', () => {
    const { onClose } = last(20_000);
    expect(hasUnsavedChanges()).toBe(true);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(screen.getByText('Leave Live?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it.each<[string, () => void]>([
    ['the click', () => leader.click.setOn(true)],
    ['a count-in', () => leader.countIn.set(startCountIn({ from: 'x', songId: 'r3', bpm: 120, meter: meterOf('4/4'), now: nowMs() }))],
  ])('ended, but %s still runs: it asks', (_, run) => {
    const { onClose } = last(50_000);
    act(run);
    expect(hasUnsavedChanges()).toBe(true);
    exit();
    expect(screen.getByText('Leave Live?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a song in the middle of the setlist has ended: it asks, as before', () => {
    start();
    play();
    wait(50_000);
    expect(hasUnsavedChanges()).toBe(true);
  });
});
