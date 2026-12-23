import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countInStyle', () => ({
  getCountInStyle: vi.fn(async () => 'down'),
  setCountInStyle: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountInStyles } from '../StageCountIn';
import { countInPlan, type CountInState } from '@/lib/countIn';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';
import { SYNC_PRESS_MS } from '../StageFollow';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  __resetCountInStyles();
});

// Owner, Dec 22: in a rehearsal, pause and go on from there. 4/4 at 120: a bar is 2 s.
const one = (c: string) => ({ chords: [c] });
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Canal Street',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: ['C', 'F', 'G', 'C'].map(one) },
    { label: 'Chorus', bars: ['F', 'G', 'F', 'G'].map(one) },
  ],
};
const lyrics = '# Verse\n[C]Walking down to [F]Canal Street\n[G]The train is running [C]late\n# Chorus\n[F]Hold on\n[G]Hold on tight';
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics, chart, audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', title: 'Low Tide', key: 'D', bpm: 90, lyrics: 'Low tide' },
];
const playing = (ms: number): PlayheadState => startPlayhead({ from: 'me', songId: 'r1', bpm: 120, startAt: nowMs() - ms });
/** The Chorus, bar 2, its third beat. */
const IN_CHORUS_2 = 5 * 2_000 + 1_100;

const sent: PlayheadState[] = [];
const counts: CountInState[] = [];
beforeEach(() => {
  sent.length = 0;
  counts.length = 0;
});
const last = () => sent[sent.length - 1];

function Live({ start, kind = 'rehearsal', leader = true, regia, session, v2 = true }: { start: PlayheadState | null; kind?: 'gig' | 'rehearsal'; leader?: boolean; regia?: StageRegia; session?: RehearsalSessionControls; v2?: boolean }) {
  const [head, setHead] = useState<PlayheadState | null>(start);
  const [count, setCount] = useState<CountInState | null>(null);
  const live: StageLiveControls = {
    v2,
    index: 0,
    select: vi.fn(),
    go: vi.fn(),
    following: true,
    followMode: leader ? undefined : 'following',
    setFollowing: vi.fn(),
    leaderSeen: true,
    leaderHere: true,
    connected: true,
    isLeader: leader,
    canReorder: leader,
    move: vi.fn(),
    saveState: 'idle',
    skipped: new Set(),
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn: {
      state: count,
      mine: leader,
      offset: 0,
      set: (s) => {
        counts.push(s);
        setCount(s);
      },
    },
    playhead: {
      state: head,
      mine: leader,
      offset: 0,
      clientId: 'me',
      set: (s) => {
        sent.push(s);
        setHead(s);
      },
    },
  };
  return <StageMode title="Tuesday practice" dateLabel="Tue Dec 22" kind={kind} steps={[]} songs={songs} bandId="b1" live={live} regia={regia} session={session} onClose={vi.fn()} />;
}
const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};
const show = (p: React.ComponentProps<typeof Live>) => {
  render(<Live {...p} />);
  openSong();
};
const big = () => document.querySelector('[data-v2-transport] [data-state]') as HTMLElement;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const pause = () => {
  fireEvent.click(big());
  wait(700);
};

describe('a rehearsal: pause, and go on from there', () => {
  it('playing: Pause; the song stops in that bar for everyone', () => {
    show({ start: playing(IN_CHORUS_2) });
    expect(big()).toHaveTextContent('Pause');
    expect(big()).toHaveAccessibleName('Pause the song for everyone');
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: false, paused: true, bar: 5, songId: 'r1' });
  });

  it('paused: Resume says from where, From the top beside it, the line stays lit', () => {
    show({ start: playing(IN_CHORUS_2) });
    const lit = () => document.querySelector('[data-line][data-follow-now]')?.getAttribute('data-line');
    pause();
    expect(big()).toHaveTextContent('Resume');
    expect(big()).toHaveTextContent('Chorus · Bar 2');
    expect(screen.getByRole('button', { name: 'From the top' })).toBeInTheDocument();
    const line = lit();
    expect(line).toBe('1:0');
    wait(60_000);
    expect(lit()).toBe(line);
  });

  it('Resume: the count-in, then the start of that bar', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    fireEvent.click(big());
    const count = counts[counts.length - 1];
    expect(count).toMatchObject({ on: true, songId: 'r1', bpm: 120 });
    expect(last()).toMatchObject({ on: true, bar: 5, startAt: count.startAt + countInPlan(count).endAt });
    expect(last()).not.toHaveProperty('paused');
    expect(big()).toHaveTextContent('Stop');
    wait(7_000);
    expect(big()).toHaveTextContent('Pause');
  });

  it('From the top: the count-in, then bar 1', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    fireEvent.click(screen.getByRole('button', { name: 'From the top' }));
    expect(counts[counts.length - 1].on).toBe(true);
    expect(last()).toMatchObject({ on: true, bar: 0 });
  });

  it('two quick taps pause: they don’t resume; nor does a double tap on Resume stop it', () => {
    show({ start: playing(IN_CHORUS_2) });
    fireEvent.click(big());
    wait(150);
    fireEvent.click(big());
    expect(last()).toMatchObject({ paused: true });
    wait(700);
    fireEvent.click(big());
    wait(150);
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 5 });
  });

  it('Stop in the first count-in: back to Play', () => {
    show({ start: null });
    fireEvent.click(big());
    wait(1_000);
    expect(big()).toHaveTextContent('Stop');
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
    expect(big()).toHaveTextContent('Play');
  });

  it('Stop in Resume’s count-in: paused again at the same place', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    fireEvent.click(big());
    wait(1_000);
    fireEvent.click(big());
    expect(counts[counts.length - 1].on).toBe(false);
    expect(last()).toMatchObject({ on: false, paused: true, bar: 5 });
    expect(big()).toHaveTextContent('Chorus · Bar 2');
  });

  it('while paused, a held line becomes the place to resume from', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    const line = document.querySelector('[data-line="0:1"]')!;
    fireEvent.pointerDown(line, { clientX: 100, clientY: 100, button: 0, isPrimary: true });
    wait(SYNC_PRESS_MS + 20);
    fireEvent.pointerUp(line);
    const ask = screen.getByRole('alertdialog', { name: 'Resume from here?' });
    expect(ask).toHaveTextContent('Verse · Bar 3');
    fireEvent.click(within(ask).getByRole('button', { name: 'Yes, from here' }));
    expect(last()).toMatchObject({ on: false, paused: true, bar: 2 });
    expect(big()).toHaveTextContent('Verse · Bar 3');
  });

  it('on Hold: still repeating through the pause, said, and Let go works meanwhile', () => {
    show({ start: { ...playing(IN_CHORUS_2), hold: [4, 7] } });
    pause();
    expect(last()).toMatchObject({ paused: true, bar: 5, hold: [4, 7] });
    expect(document.body).toHaveTextContent('Paused · Repeating Chorus');
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 5, hold: [4, 7] });
    wait(1_000);
    fireEvent.click(big());
    expect(last()).toMatchObject({ paused: true, bar: 5, hold: [4, 7] });
    fireEvent.click(screen.getByRole('button', { name: 'Let go' }));
    expect(last()).toMatchObject({ on: false, paused: true, bar: 5, hold: null });
    expect(document.body).not.toHaveTextContent('Repeating');
    wait(700);
    fireEvent.click(screen.getByRole('button', { name: 'From the top' }));
    expect(last()).toMatchObject({ on: true, bar: 0, hold: null });
  });

  it('two quick taps, the second on the button that came under the thumb: it does nothing', () => {
    show({ start: playing(IN_CHORUS_2) });
    fireEvent.click(big());
    wait(150);
    fireEvent.click(screen.getByRole('button', { name: 'From the top' }));
    expect(last()).toMatchObject({ on: false, paused: true, bar: 5 });
    wait(700);
    fireEvent.click(screen.getByRole('button', { name: 'From the top' }));
    wait(150);
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 0 });
  });

  it('Resume’s count-in: “First chord” is the one it comes back on', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    fireEvent.click(big());
    wait(500);
    expect(document.querySelector('.bw-countin')!.textContent).toMatch(/First chord:?\s*G/i);
  });

  it('Resume in a solo: the song’s first line is not lit', () => {
    localStorage.setItem('bw-song-view', 'lyrics');
    const was = { ...songs[0] };
    Object.assign(songs[0], {
      lyrics: '# Verse\nWalking down to Canal Street\nThe train is running late\n# Solo',
      chart: { ...chart, sections: [chart.sections[0], { label: 'Solo', bars: ['F', 'G', 'F', 'G'].map(one) }] },
    });
    try {
      show({ start: playing(IN_CHORUS_2) });
      pause();
      fireEvent.click(big());
      wait(500);
      expect(document.querySelector('.bw-countin')).not.toBeNull();
      expect(document.querySelector('[data-count-first]')).toBeNull();
    } finally {
      Object.assign(songs[0], was);
    }
  });

  it('on the setlist (a phone): Pause and Resume are there too, never a Play from bar 1', () => {
    const size = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth: 390, innerHeight: 844 });
    window.dispatchEvent(new Event('resize'));
    try {
      show({ start: playing(IN_CHORUS_2) });
      fireEvent.click(screen.getByRole('button', { name: /Open the setlist/ }));
      expect(screen.queryByRole('button', { name: /^Play: count in/ })).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Pause the song for everyone' }));
      expect(last()).toMatchObject({ on: false, paused: true, bar: 5 });
      wait(700);
      fireEvent.click(screen.getByRole('button', { name: 'Resume from Chorus · Bar 2, counted in' }));
      expect(last()).toMatchObject({ on: true, bar: 5 });
    } finally {
      Object.assign(window, { innerWidth: size[0], innerHeight: size[1] });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('over: at the end of the song the button is Stop, as today', () => {
    show({ start: playing(30_000) });
    expect(big()).toHaveTextContent('Stop');
  });

  it('a member reads one word, and has nothing to tap for it', () => {
    show({ start: { ...playing(IN_CHORUS_2), on: false, paused: true, bar: 5 }, leader: false });
    expect(big()).toHaveAttribute('data-state', 'following');
    expect(big()).toHaveTextContent('Paused');
    expect(screen.queryByRole('button', { name: 'From the top' })).toBeNull();
    expect(document.querySelector('[data-line="1:0"]')?.hasAttribute('data-follow-now')).toBe(true);
  });

  it('the rehearsal is over: the pause is forgotten', () => {
    const session = { enabled: true, ready: true, status: 'ended', state: null, canControl: true, justEnded: false } as unknown as RehearsalSessionControls;
    show({ start: { ...playing(IN_CHORUS_2), on: false, paused: true, bar: 5 }, session });
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
  });
});

describe('the rehearsal clock has a Pause of its own', () => {
  const session = (status: string) => ({ enabled: true, ready: true, status, state: { v: 1, startedAt: 0, spans: [], songs: [] }, canControl: true, pause: vi.fn(), resume: vi.fn(), end: vi.fn() }) as unknown as RehearsalSessionControls;
  it('it says what it pauses: never two Pause buttons', () => {
    render(<Live start={playing(IN_CHORUS_2)} session={session('live')} />);
    expect(screen.getByRole('button', { name: 'Pause timer' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
  });
  it('paused: Resume timer, Timer paused', () => {
    render(<Live start={null} session={session('paused')} />);
    expect(screen.getByRole('button', { name: 'Resume timer' })).toBeInTheDocument();
    expect(screen.getByText('Timer paused')).toBeInTheDocument();
  });
});

describe('a gig is unchanged', () => {
  it('Sync here during the count-in, then Stop: stopped, never paused', () => {
    show({ start: null, kind: 'gig' });
    fireEvent.click(big());
    wait(1_000);
    const line = document.querySelector('[data-line="1:0"]')!;
    fireEvent.pointerDown(line, { clientX: 100, clientY: 100, button: 0, isPrimary: true });
    wait(SYNC_PRESS_MS + 20);
    fireEvent.pointerUp(line);
    fireEvent.click(screen.getByRole('button', { name: 'Sync the band here' }));
    expect(last().bar).toBeGreaterThan(0);
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
  });

  it('Stop, then Play from bar 1', () => {
    show({ start: playing(IN_CHORUS_2), kind: 'gig' });
    expect(big()).toHaveTextContent('Stop');
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
    expect(big()).toHaveTextContent('Play');
    expect(screen.queryByRole('button', { name: 'From the top' })).toBeNull();
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 0 });
  });
});

describe('the stage manager’s full screen in a rehearsal', () => {
  const regia = (over: Partial<StageRegia> = {}): StageRegia =>
    ({
      available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
      readiness: { withAudio: 1, ready: 1, missing: 0, noAudio: 1 }, downloading: null, cached: new Set(), audio: {}, failed: [], retry: vi.fn(),
      nextPlayable: 1, checking: false, error: null, dismissError: vi.fn(), output: null, outputWarning: null, status: 'playing', positionMs: 0,
      durationMs: null, loadedId: 'r1', nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null, ...over,
    }) as StageRegia;
  const layer = () => within(screen.getByRole('dialog', { name: 'Stage manager' }));
  it('Pause, then Resume from that bar or From the top', () => {
    const r = regia();
    render(<Live start={playing(IN_CHORUS_2)} regia={r} />);
    fireEvent.click(layer().getByRole('button', { name: 'Pause' }));
    expect(last()).toMatchObject({ paused: true, bar: 5 });
    expect(r.toggle).not.toHaveBeenCalled();
    wait(700);
    const resume = layer().getByRole('button', { name: /^Resume/ });
    expect(resume).toHaveTextContent('Chorus · Bar 2');
    expect(layer().getByRole('button', { name: 'From the top' })).toBeInTheDocument();
    fireEvent.click(resume);
    expect(last()).toMatchObject({ on: true, bar: 5 });
    expect(r.play).not.toHaveBeenCalled();
  });
  it('its small bar, while the band plays a song with no file: Pause, not Play', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    render(<Live start={playing(IN_CHORUS_2)} regia={regia({ status: 'idle', loadedId: null })} />);
    expect(screen.queryByRole('button', { name: 'Play' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Pause' })[0]);
    expect(last()).toMatchObject({ paused: true, bar: 5 });
  });
  it('on a gig: Stop, as today', () => {
    render(<Live start={playing(IN_CHORUS_2)} regia={regia()} kind="gig" />);
    fireEvent.click(layer().getAllByRole('button', { name: 'Stop' })[0]);
    expect(last().paused).toBeUndefined();
  });
});
