/** 2.0: what I drew on a song with my pencil is on it in Live too, for my eyes only, and never moves a line while the band plays. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/lib/sessionUser', async (orig) => ({ ...(await orig<object>()), sessionUserId: async () => 'me' }));
// Every word 50 px wide, each line 60 px under the one before: there is no layout here.
vi.mock('@/lib/songPage/drawnWords', async (orig) => {
  const real = await orig<typeof import('@/lib/songPage/drawnWords')>();
  return {
    ...real,
    spotsOf: (root: Element, lyrics: string) => real.spotsOf(root, lyrics).map(({ a }) => ({ a, r: new DOMRect(Number(a.slice(a.lastIndexOf('|') + 1)) * 50, 0, 44, 24) })),
  };
});

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { __resetMyMarks, writeMarks } from '@/lib/songPage/myMarks';
import { wallNow } from '@/lib/liveAudio';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', key: 'G', bpm: 120, lyrics: '# Verse\n[G]Harbor lights are low\n[D]Every boat is home', chart: { v: 1, source: 'manual', title: 'Harbor Lights', key: 'G', time: '4/4', sections: [{ name: 'Verse', bars: [{ chords: ['G'] }, { chords: ['D'] }] }] } as unknown as StageSong['chart'] },
  { id: 'r2', songId: 's2', title: 'Canal Street', key: 'C', lyrics: '[C]Walking down' },
];
const live = (isLeader: boolean, state: PlayheadState | null = null): StageLiveControls => ({
  v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, followMode: 'following', setFollowing: vi.fn(), stayHere: vi.fn(), leaderSeen: true, leaderHere: true, connected: true,
  isLeader, canReorder: isLeader, canStrike: isLeader, toggleSkip: vi.fn(), move: vi.fn(), saveState: 'idle', skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: isLeader, offset: 0, set: vi.fn(), clientId: isLeader ? 'lead' : 'member' },
});
const Live = ({ leader = false, state = null as PlayheadState | null }) => (
  <StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} bandId="band-1" live={live(leader, state)} onClose={vi.fn()} />
);
const MARK = { k: 'marker', a: 'harbor lights are low|0|0', t: 'y' } as const;
const drawn = () => document.querySelectorAll('[data-my-marks] [data-mark]').length;
const playing = () => startPlayhead({ from: 'lead', songId: 'r1', bpm: 120, startAt: wallNow() - 500 });

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
  __resetMyMarks();
  setDeviceAccount('me');
});
afterEach(() => {
  cleanup();
  __resetMyMarks();
  __resetDeviceAccount?.();
});

describe('my pencil marks in Live', () => {
  it.each([['the leader', true], ['a member', false]])('%s sees their own on the words, from this device', (_, leader) => {
    writeMarks('s1', [MARK]);
    render(<Live leader={leader} />);
    expect(drawn()).toBe(1);
    // To be read, not written: no hand over the song, whose taps are Live's.
    expect(document.querySelector('[data-pencil-hand]')).toBeNull();
  });

  it('and on the chart, bar by bar', () => {
    localStorage.setItem('bw-song-view', 'structure');
    writeMarks('s1', [{ k: 'circle', a: 'c|0:1' }]);
    render(<Live />);
    expect(drawn()).toBe(1);
  });

  it('My notes switched off hides them, as on the song page', () => {
    writeMarks('s1', [MARK]);
    localStorage.setItem('bw-my-notes', '0');
    render(<Live />);
    expect(drawn()).toBe(0);
  });

  it('while the band plays the page stays as it is: a mark that comes in from my other device waits for the end', () => {
    writeMarks('s1', [MARK]);
    const { rerender } = render(<Live state={playing()} />);
    expect(drawn()).toBe(1);
    act(() => void writeMarks('s1', [MARK, { ...MARK, a: 'every boat is home|0|1' }]));
    expect(drawn()).toBe(1);
    rerender(<Live />);
    expect(drawn()).toBe(2);
  });

  it('nor does the first mark of a song come in while it plays', () => {
    const { rerender } = render(<Live state={playing()} />);
    act(() => void writeMarks('s1', [MARK]));
    expect(drawn()).toBe(0);
    rerender(<Live />);
    expect(drawn()).toBe(1);
  });
});
