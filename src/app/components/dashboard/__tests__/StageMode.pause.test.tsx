import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';
import { __setAppFlagsForTest } from '@/lib/appFlags';
import { meterOf } from '@/lib/meter';
import { countInPlan, startCountIn, type CountInState } from '@/lib/countIn';
import { nowMs } from '@/lib/stageClick';
import { buildTimeline, movePause, pausePlayhead, startPlayhead, type PlayheadState } from '@/lib/playhead';
import { MAX_OVERLAP_BARS } from '@/lib/lineOverlap';
import { lyricsHash } from '@/lib/lineTiming';
import { quietNow } from '@/lib/liveMode';
import { __resetQuietLive, startQuietLive } from '@/lib/quietLive';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';
import { SYNC_CONFIRM_MS, SYNC_PRESS_MS } from '../StageFollow';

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
  __resetCountsIn();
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
/** The song the leader takes everyone to. */
const selected = vi.fn();
beforeEach(() => {
  sent.length = 0;
  counts.length = 0;
  selected.mockClear();
});
const last = () => sent[sent.length - 1];

/** What the leader's phone sends, on a member's: one message at a time. */
const wire: { head: (s: PlayheadState | null) => void; count: (s: CountInState | null) => void } = { head: () => {}, count: () => {} };

function Live({ start, kind = 'rehearsal', leader = true, regia, session, v2 = true, list = songs }: { list?: StageSong[]; start: PlayheadState | null; kind?: 'gig' | 'rehearsal'; leader?: boolean; regia?: StageRegia; session?: RehearsalSessionControls; v2?: boolean }) {
  const [head, setHead] = useState<PlayheadState | null>(start);
  const [count, setCount] = useState<CountInState | null>(null);
  wire.head = setHead;
  wire.count = setCount;
  const live: StageLiveControls = {
    v2,
    index: 0,
    select: selected,
    go: selected,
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
  return <StageMode title="Tuesday practice" dateLabel="Tue Dec 22" kind={kind} steps={[]} songs={list} bandId="b1" live={live} regia={regia} session={session} onClose={vi.fn()} />;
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
/** Stop, beside the main button: in the count-in a tap is enough, then it is held. */
const stopCount = () => fireEvent.click(within(document.querySelector('[data-v2-transport]') as HTMLElement).getByRole('button', { name: 'Stop the count-in' }), { detail: 1 });
const holdStop = () => {
  const stop = screen.getAllByRole('button', { name: 'Stop · Hold to stop' })[0];
  fireEvent.pointerDown(stop);
  wait(800);
  fireEvent.pointerUp(stop);
};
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
    expect(big()).toHaveTextContent('Count-in');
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
    expect(big()).toHaveTextContent('Count-in');
    stopCount();
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
    expect(big()).toHaveTextContent('Play');
  });

  it('Stop in Resume’s count-in: paused again at the same place', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    fireEvent.click(big());
    wait(1_000);
    stopCount();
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

  // Dec 23: gone by itself after 8 s, a tap just after landed on From the top, right under it.
  const RESUME_ASK = { name: 'Resume from here?' };
  const holdLine = (key: string) => {
    const line = document.querySelector(`[data-line="${key}"]`)!;
    fireEvent.pointerDown(line, { clientX: 100, clientY: 100, button: 0, isPrimary: true });
    wait(SYNC_PRESS_MS + 20);
    fireEvent.pointerUp(line);
  };

  it('paused: “Resume from here?” waits for an answer, however long; Cancel closes it', () => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    holdLine('0:1');
    wait(SYNC_CONFIRM_MS + 1_000);
    fireEvent.click(within(screen.getByRole('alertdialog', RESUME_ASK)).getByRole('button', { name: 'Yes, from here' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(last()).toMatchObject({ on: false, paused: true, bar: 2 });
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 2 });
    wait(1_000);
    stopCount();
    wait(700);
    holdLine('1:0');
    wait(60_000);
    fireEvent.click(within(screen.getByRole('alertdialog', RESUME_ASK)).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(last()).toMatchObject({ on: false, paused: true, bar: 2 });
  });

  it.each<[string, () => PlayheadState | null]>([
    ['resumed by someone else', () => startPlayhead({ from: 'other', songId: 'r1', bpm: 120, startAt: nowMs() + 3_000, bar: 5 })],
    ['from the top, by someone else', () => startPlayhead({ from: 'other', songId: 'r1', bpm: 120, startAt: nowMs() + 3_000 })],
    ['stopped', () => null],
    ['another song', () => startPlayhead({ from: 'other', songId: 'r2', bpm: 90, startAt: nowMs() + 3_000 })],
  ])('the pause ends (%s): the question goes with it', (_, next) => {
    show({ start: playing(IN_CHORUS_2) });
    pause();
    holdLine('0:1');
    expect(screen.getByRole('alertdialog', RESUME_ASK)).toBeInTheDocument();
    act(() => wire.head(next()));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('the lead passes over: the question goes too', () => {
    const start = playing(IN_CHORUS_2);
    const { rerender } = render(<Live start={start} />);
    openSong();
    pause();
    holdLine('0:1');
    expect(screen.getByRole('alertdialog', RESUME_ASK)).toBeInTheDocument();
    rerender(<Live start={start} leader={false} />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('on Hold: still repeating through the pause, said, and Let go works meanwhile', () => {
    show({ start: { ...playing(IN_CHORUS_2), hold: [4, 7] } });
    pause();
    expect(last()).toMatchObject({ paused: true, bar: 5, hold: [4, 7] });
    expect(document.body).toHaveTextContent('Paused · Repeating Chorus');
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 5, hold: [4, 7] });
    wait(1_000);
    stopCount();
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

  it('on Hold in bar 1: Stop in Resume’s count-in is paused too, still on Hold', () => {
    show({ start: { ...playing(500), hold: [0, 3] } });
    pause();
    expect(last()).toMatchObject({ paused: true, bar: 0 });
    fireEvent.click(big());
    wait(1_000);
    stopCount();
    expect(last()).toMatchObject({ on: false, paused: true, bar: 0, hold: [0, 3] });
  });

  it('over: at the end of the song no Pause, it says so, Play from the top, and Stop is a plain tap', () => {
    show({ start: playing(30_000) });
    expect(big()).toHaveAttribute('data-state', 'play');
    expect(big()).toHaveTextContent('From the top');
    // Once on the screen: beside the song here (a phone says it under From the top).
    expect(screen.getAllByText('End of the song')).toHaveLength(1);
    expect(big()).not.toHaveTextContent('Playing');
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(last()).toMatchObject({ on: false });
  });

  it('over: whoever follows reads that it has ended', () => {
    show({ start: playing(30_000), leader: false });
    expect(screen.getAllByText('End of the song')).toHaveLength(1);
  });

  it('over: after it, one press of a pedal goes on', () => {
    show({ start: playing(30_000), list: [songs[0], songs[1]] });
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(selected).toHaveBeenCalled();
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

const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true, on: true, turnOn: vi.fn(), turnOff: vi.fn(), heldBy: null, lostTo: null, dismissLost: vi.fn(),
    readiness: { withAudio: 1, ready: 1, missing: 0, noAudio: 1 }, downloading: null, cached: new Set(), audio: {}, failed: [], retry: vi.fn(),
    nextPlayable: 1, checking: false, error: null, output: null, outputWarning: null, status: 'playing', positionMs: 0,
    durationMs: null, loadedId: 'r1', nextIndex: 1, play: vi.fn(), toggle: vi.fn(), stop: vi.fn(), playExtra: vi.fn(), nowPlaying: null, ...over,
  }) as StageRegia;
const layer = () => within(screen.getByRole('dialog', { name: 'Playback' }));

// Two phones on the real server, Dec 26: Stop did nothing in a song with a tempo and no words, chart or score.
// Every control that needs a place in the song: it works, or it isn't there.
describe('a song with a tempo and nothing to read', () => {
  const bare: StageSong = { ...songs[0], lyrics: undefined, chart: undefined };
  const list = [bare, songs[1]];
  const stops = () => screen.getAllByRole('button', { name: /^Stop/ });
  const options = () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
    return within(screen.getByRole('dialog', { name: 'Options' }));
  };
  afterEach(() => act(() => __setAppFlagsForTest({ follow_tempo: true })));

  it.each([
    ['gig', 'in a setlist with words', list],
    ['rehearsal', 'in a setlist with words', list],
    ['gig', 'in a setlist with none', [bare]],
    ['rehearsal', 'in a setlist with none', [bare]],
  ] as ['gig' | 'rehearsal', string, StageSong[]][])('%s, %s: Stop stops it', (kind, _where, l) => {
    show({ start: playing(IN_CHORUS_2), kind, list: l });
    // Held, wherever it is: a finger's tap ends nothing.
    fireEvent.click(stops()[0], { detail: 1 });
    expect(last()).toBeUndefined();
    holdStop();
    expect(last()).toMatchObject({ on: false, songId: 'r1' });
    screen.queryAllByRole('button', { name: /^Stop/ }).forEach((b) => expect(b).toBeDisabled());
  });

  it('Stop in the count-in, and Stop from the stage manager’s screen', () => {
    show({ start: null, list });
    fireEvent.click(big());
    wait(600);
    // Nothing sounds yet: a tap is enough.
    fireEvent.click(screen.getAllByRole('button', { name: 'Stop the count-in' })[0], { detail: 1 });
    expect(counts[counts.length - 1].on).toBe(false);
    expect(last().on).toBe(false);
    cleanup();
    render(<Live start={playing(IN_CHORUS_2)} regia={regia()} list={list} />);
    const stop = layer().getByRole('button', { name: 'Stop · Hold to stop' });
    // Held: a stray tap ends nothing.
    fireEvent.pointerDown(stop);
    wait(200);
    fireEvent.pointerUp(stop);
    wait(900);
    // (Nothing to read in it, so no Pause: at a rehearsal too it only says it plays.)
    expect(big()).toHaveAttribute('data-state', 'going');
    fireEvent.pointerDown(stop);
    wait(800);
    expect(last().on).toBe(false);
  });

  it('Follow the tempo switched off for everyone: Stop works on a song with words too', () => {
    act(() => __setAppFlagsForTest({ follow_tempo: false }));
    show({ start: playing(IN_CHORUS_2), kind: 'gig' });
    fireEvent.click(stops()[0]);
    expect(last().on).toBe(false);
  });

  it('a rehearsal: no Pause, there is no bar to go back to', () => {
    show({ start: playing(IN_CHORUS_2), list });
    expect(screen.queryByRole('button', { name: /^Pause/ })).toBeNull();
    expect(big()).toHaveAttribute('data-state', 'going');
    expect(stops()[0]).toBeEnabled();
  });

  it('paused, and its words taken away meanwhile: no Resume; Play starts it from the top', () => {
    show({ start: pausePlayhead(playing(IN_CHORUS_2), nowMs(), buildTimeline({ chart, lyrics, bpm: 120, timeSignature: '4/4' })!), list });
    expect(screen.queryByRole('button', { name: /Resume|From the top/ })).toBeNull();
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 0 });
  });

  it('Options while it plays: no Hold, no Tap tempo, no Moving highlight', () => {
    show({ start: playing(IN_CHORUS_2), list });
    const o = options();
    for (const name of [/^Hold/, /^Let go/, /^Go on/, /^Tap/]) expect(o.queryByRole('button', { name })).toBeNull();
    expect(o.queryByRole('switch', { name: /^Moving highlight/ })).toBeNull();
  });

  it('the pedal: there is no next section, so the next song', () => {
    const before = sent.length;
    show({ start: playing(IN_CHORUS_2), list });
    fireEvent.keyDown(window, { key: 'PageDown' });
    fireEvent.keyUp(window, { key: 'PageDown' });
    wait(1000);
    expect(selected).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'PageDown' });
    wait(700);
    expect(sent.length).toBe(before);
    expect(selected).toHaveBeenCalled();
  });
});

describe('a song with words and no tempo', () => {
  const still: StageSong = { ...songs[0], bpm: undefined, chart: undefined };
  const list = [still, songs[1]];

  it('no Play, Pause, Resume or Stop: the band has nothing to start on', () => {
    show({ start: null, list });
    expect(screen.queryByRole('button', { name: /^(Play|Pause|Resume)/ })).toBeNull();
    // Stop keeps its place, off.
    expect(screen.getByRole('button', { name: /^Stop/ })).toBeDisabled();
    expect(document.querySelector('[data-line]')).toHaveTextContent(/Walking/);
  });

  it('a line held: nobody is asked to sync', () => {
    show({ start: null, list });
    const line = document.querySelector('[data-line]')!;
    fireEvent.pointerDown(line, { clientX: 10, clientY: 10 });
    wait(SYNC_PRESS_MS + 10);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(sent).toHaveLength(0);
  });

  it('Options: no Hold, no Tap tempo, no Moving highlight', () => {
    show({ start: null, list });
    fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
    const o = within(screen.getByRole('dialog', { name: 'Options' }));
    for (const name of [/^Hold/, /^Tap/]) expect(o.queryByRole('button', { name })).toBeNull();
    expect(o.queryByRole('switch', { name: /^Moving highlight/ })).toBeNull();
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
    stopCount();
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
  });

  it('Stop, then Play from bar 1', () => {
    show({ start: playing(IN_CHORUS_2), kind: 'gig' });
    expect(big()).toHaveTextContent('Playing');
    holdStop();
    expect(last()).toMatchObject({ on: false });
    expect(last().paused).toBeUndefined();
    expect(big()).toHaveTextContent('Play');
    expect(screen.queryByRole('button', { name: 'From the top' })).toBeNull();
    fireEvent.click(big());
    expect(last()).toMatchObject({ on: true, bar: 0 });
  });
});

/** Two voices (1.0.37): the first line rings on while the other voice sings the second. */
describe('paused while two lines are lit', () => {
  const words = '# Verse\n{v2}[C]Wait for me by the river{/v2}\n[G]I am on the late train\n# Chorus\n[F]Hold on\n[F]Hold on tight';
  const duet: StageSong[] = [{ ...songs[0], lyrics: words, lineTiming: { v: 1, hash: lyricsHash(words), at: [0, 6, 16, 24], mode: 'tap', over: [[0, MAX_OVERLAP_BARS * 4]] } }, songs[1]];
  /** Verse, bar 3, its second beat: both are lit. */
  const BOTH = 2 * 2_000 + 600;
  const lit = () => [...document.querySelectorAll('[data-line][data-follow-now]')].map((l) => l.getAttribute('data-line'));

  it('the leader: both stay lit while paused, through the count-in, and after Resume', () => {
    show({ start: playing(BOTH), list: duet });
    wait(100);
    expect(lit()).toEqual(['0:0', '0:1']);
    pause();
    expect(last()).toMatchObject({ paused: true, bar: 2 });
    expect(lit()).toEqual(['0:0', '0:1']);
    fireEvent.click(big());
    wait(1_500);
    expect(lit()).toEqual(['0:0', '0:1']);
    wait(last().startAt - nowMs() + 300);
    expect(lit()).toEqual(['0:0', '0:1']);
  });

  it('a member: the same two', () => {
    show({ start: playing(BOTH), leader: false, list: duet });
    const paused = pausePlayhead(playing(BOTH), nowMs(), buildTimeline({ chart, lyrics: words, bpm: 120, timeSignature: '4/4', lineTiming: duet[0].lineTiming })!);
    act(() => wire.head(paused));
    wait(500);
    expect(lit()).toEqual(['0:0', '0:1']);
    act(() => wire.head({ ...paused, paused: undefined, seq: paused.seq + 1, on: true, startAt: nowMs() }));
    wait(300);
    expect(lit()).toEqual(['0:0', '0:1']);
  });

  it('the band had jumped to the second line: only that one, paused, in the count-in and after', () => {
    show({ start: { ...playing(100), bar: 2, start: 2 }, list: duet });
    wait(500);
    expect(lit()).toEqual(['0:1']);
    pause();
    expect(lit()).toEqual(['0:1']);
    fireEvent.click(big());
    wait(1_500);
    expect(lit()).toEqual(['0:1']);
    wait(last().startAt - nowMs() + 300);
    expect(lit()).toEqual(['0:1']);
  });

  it.each([['the leader', true], ['a member', false]])('the second line tapped just after its bar, %s: both stay lit through the count-in too', (_who, leader) => {
    const late: StageSong[] = [{ ...duet[0], lineTiming: { ...duet[0].lineTiming!, at: [0, 8.2, 16, 24] } }, songs[1]];
    const tl = buildTimeline({ chart, lyrics: words, bpm: 120, timeSignature: '4/4', lineTiming: late[0].lineTiming })!;
    show({ start: playing(BOTH), leader, list: late });
    const paused = pausePlayhead(playing(BOTH), nowMs(), tl);
    act(() => wire.head(paused));
    wait(300);
    expect(lit()).toEqual(['0:0', '0:1']);
    const count = startCountIn({ from: 'me', songId: 'r1', bpm: 120, bars: 1, meter: meterOf('4/4'), now: nowMs() });
    const startAt = count.startAt + countInPlan(count).endAt;
    act(() => {
      wire.count(count);
      wire.head({ ...paused, paused: undefined, seq: paused.seq + 1, on: true, startAt });
    });
    for (const before of [1_500, 600, 200, -300]) {
      wait(startAt - before - nowMs());
      expect([before, ...lit()]).toEqual([before, '0:0', '0:1']);
    }
  });

  it('a gig: both lit, and Stop as always', () => {
    show({ start: playing(BOTH), kind: 'gig', list: duet });
    wait(100);
    expect(lit()).toEqual(['0:0', '0:1']);
    expect(big()).toHaveTextContent('Playing');
    holdStop();
    expect(last()).toMatchObject({ on: false, hold: null });
    expect(last()).not.toHaveProperty('paused');
    expect(screen.queryByText(/Resume/)).toBeNull();
  });

  it('another line to resume from: only that one, nobody sang the one before', () => {
    show({ start: playing(12 * 500 + 8_000), list: duet });
    pause();
    const head = last();
    act(() => wire.head(movePause(head, 2, buildTimeline({ chart, lyrics: words, bpm: 120, timeSignature: '4/4', lineTiming: duet[0].lineTiming })!)));
    wait(300);
    expect(lit()).toEqual(['0:1']);
    fireEvent.click(big());
    wait(last().startAt - nowMs() + 300);
    expect(lit()).toEqual(['0:1']);
  });
});

describe('the stage manager’s full screen in a rehearsal', () => {
  it('Pause, then Resume from that bar or From the top', () => {
    const r = regia();
    render(<Live start={playing(IN_CHORUS_2)} regia={r} />);
    fireEvent.click(layer().getByRole('button', { name: 'Pause the song for everyone' }));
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
  /** Paused with the band, the file has stopped: its own time is 0:00. */
  const stopped = () => regia({ status: 'ready', positionMs: 0, durationMs: 90_000 });

  it('paused: the time stays where the file comes back in', () => {
    render(<Live start={playing(IN_CHORUS_2)} regia={stopped()} />);
    fireEvent.click(layer().getByRole('button', { name: 'Pause the song for everyone' }));
    wait(700);
    expect(layer().queryByText('0:00')).toBeNull();
    expect(layer().getByText('0:10')).toBeInTheDocument();
  });

  it('the bar is over the song, and at large text what stands over the words scrolls with them (large-text.css)', () => {
    render(<Live start={playing(IN_CHORUS_2)} />);
    expect(document.querySelector('[data-v2-transport]')!.className).toMatch(/(^| )relative z-10( |$)/);
    expect(document.querySelector('[data-live-words] [data-live-song] [data-stage-song-body]')).not.toBeNull();
  });

  it('the same on its small card', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    render(<Live start={playing(IN_CHORUS_2)} regia={stopped()} />);
    const card = () => document.querySelector('[data-regia-card]') as HTMLElement;
    expect(card()).toHaveTextContent('0:00');
    fireEvent.click(screen.getByRole('button', { name: 'Pause the song for everyone' }));
    wait(700);
    expect(card()).toHaveTextContent('0:10');
  });

  it('the song scrolls its small card away: Turn off is whole at every point, on the card or pinned', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    render(<Live start={playing(IN_CHORUS_2)} regia={stopped()} />);
    const card = document.querySelector('[data-regia-card]') as HTMLElement;
    const pinnedAt = (top: number) => {
      card.getBoundingClientRect = () => ({ top, bottom: top + 200, height: 200, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) });
      act(() => void fireEvent(window, new Event('resize')));
      return !!document.querySelector('[data-regia-pinned]');
    };
    // The card's buttons start 12 px under its top (py-3): cut from there on.
    expect([0, -12, -13, -30, -55, -120, 0].map(pinnedAt)).toEqual([false, false, true, true, true, true, false]);
  });

  it('the same on the other phones', () => {
    const file = { seq: 1, from: 'desk', on: true, name: 'Dana', songId: 'r1', title: 'Late Train', playing: false, positionMs: 0, durationMs: 90_000 };
    const strip = (songId: string) => {
      render(<Live start={playing(IN_CHORUS_2)} leader={false} regia={regia({ on: false, status: 'idle', loadedId: null, nowPlaying: { state: { ...file, songId }, receivedAt: Date.now() } as StageRegia['nowPlaying'] })} />);
      openSong();
      act(() => wire.head({ ...playing(IN_CHORUS_2), seq: 9e9, on: false, paused: true, bar: 5 }));
      wait(300);
    };
    strip('r1');
    expect(screen.getByText(/0:10/)).toBeInTheDocument();
    cleanup();
    // Another song's file: its own time.
    strip('r2');
    expect(screen.queryByText(/0:10/)).toBeNull();
  });

  it('the same when somebody else leads', () => {
    render(<Live start={playing(IN_CHORUS_2)} leader={false} regia={stopped()} />);
    act(() => wire.head({ ...playing(IN_CHORUS_2), seq: 9e9, on: false, paused: true, bar: 5 }));
    wait(300);
    expect(layer().getByText('0:10')).toBeInTheDocument();
  });

  it('Stop in the count-in stops it', () => {
    render(<Live start={null} regia={regia({ status: 'idle', loadedId: null })} />);
    fireEvent.click(layer().getByRole('button', { name: /^Play in sync/ }));
    expect(counts[counts.length - 1].on).toBe(true);
    wait(1_000);
    fireEvent.click(screen.getByRole('dialog', { name: 'Playback' }).querySelector('[data-count-stop]')!);
    expect(counts[counts.length - 1].on).toBe(false);
  });
  it('two quick taps, the second on From the top: still paused', () => {
    const r = regia();
    render(<Live start={playing(IN_CHORUS_2)} regia={r} />);
    fireEvent.click(layer().getByRole('button', { name: 'Pause the song for everyone' }));
    wait(150);
    fireEvent.click(layer().getByRole('button', { name: 'From the top' }));
    expect(last()).toMatchObject({ on: false, paused: true, bar: 5 });
    expect(r.play).not.toHaveBeenCalled();
  });
  it('beside its card, while the band plays a song with no file: Pause, not Play', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    render(<Live start={playing(IN_CHORUS_2)} regia={regia({ status: 'idle', loadedId: null })} />);
    expect(screen.queryByRole('button', { name: /^Play\b/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause the song for everyone' }));
    expect(last()).toMatchObject({ paused: true, bar: 5 });
  });
  it('on a gig: Stop, held', () => {
    render(<Live start={playing(IN_CHORUS_2)} regia={regia()} kind="gig" />);
    fireEvent.pointerDown(layer().getByRole('button', { name: 'Stop · Hold to stop' }));
    wait(800);
    expect(last().on).toBe(false);
    expect(last().paused).toBeUndefined();
  });
});

describe('a member, while the leader counts a paused song in', () => {
// Layout: every line 60 px, the scroller shows 0..600; scrolled so that the Chorus is in view.
  const layout = () => {
    const ls = Array.from(document.querySelectorAll('[data-line]'));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const i = ls.findIndex((l) => l.getAttribute('data-line') === this.getAttribute('data-line'));
      if (this.hasAttribute('data-line') && i >= 0) return new DOMRect(0, 400 * i - 700, 300, 60);
      if (this.classList.contains('bw-countin')) return new DOMRect(0, 0, 300, 90);
      return new DOMRect(0, 0, 300, 600);
    });
  };
  const scrolls = () => {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, ps) => {
      const c = real(el, ps ?? undefined);
      return new Proxy(c, { get: (t, k) => (k === 'overflowY' && /overflow-y-auto|overflow-auto/.test((el as Element).getAttribute('class') ?? '') ? 'auto' : typeof (t as never)[k] === 'function' ? ((t as never)[k] as () => void).bind(t) : (t as never)[k]) }) as CSSStyleDeclaration;
    });
    const out: number[] = [];
    const d = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
    Object.defineProperty(Element.prototype, 'scrollTop', { configurable: true, get: () => 700, set: (v: number) => void out.push(v) });
    return { out, undo: () => Object.defineProperty(Element.prototype, 'scrollTop', d) };
  };
  // The channel brings the count-in and the playhead as two messages, one render each.
  const PAUSED = () => ({ ...playing(IN_CHORUS_2), on: false, paused: true as const, bar: 5 });
  const resumeMsgs = (head: PlayheadState, bar: number) => {
    const count = startCountIn({ from: 'me', songId: 'r1', bpm: 120, meter: meterOf('4/4'), now: nowMs() });
    const { paused: _p, ...rest } = head;
    return { count, head: { ...rest, seq: head.seq + 50, on: true, bar, startAt: count.startAt + countInPlan(count).endAt } as PlayheadState };
  };
  it('the moving highlight hidden: Resume does not go back to the first line', () => {
    localStorage.setItem('bw-hide-highlight', '1');
    const p = PAUSED();
    show({ start: p, leader: false });
    layout();
    const s = scrolls();
    const m = resumeMsgs(p, 5);
    act(() => wire.count(m.count));
    act(() => wire.head(m.head));
    wait(300);
    s.undo();
    vi.restoreAllMocks();
    expect(s.out.filter((v) => v < 100)).toEqual([]);
  });
  it('a solo with no words: Resume does not go back to the first line', () => {
    localStorage.setItem('bw-song-view', 'lyrics');
    const old = { ...songs[0] };
    Object.assign(songs[0], { lyrics: '# Verse\nWalking down to Canal Street\nThe train is running late\n# Solo', chart: { ...chart, sections: [chart.sections[0], { label: 'Solo', bars: ['F', 'G', 'F', 'G'].map(one) }] } });
    try {
      const p = PAUSED();
      show({ start: p, leader: false });
      layout();
      const s = scrolls();
      const m = resumeMsgs(p, 5);
      act(() => wire.count(m.count));
      act(() => wire.head(m.head));
      wait(300);
      s.undo();
      vi.restoreAllMocks();
      expect(s.out.filter((v) => v < 100)).toEqual([]);
    } finally {
      Object.assign(songs[0], old);
    }
  });
  it('a gig, played again from the middle of the song: the first line, as before', () => {
    localStorage.setItem('bw-hide-highlight', '1');
    const p = { ...playing(1_000), bar: 5 };
    show({ start: p, leader: false, kind: 'gig' });
    layout();
    const s = scrolls();
    const m = resumeMsgs(p, 0);
    act(() => wire.count(m.count));
    act(() => wire.head(m.head));
    wait(300);
    s.undo();
    vi.restoreAllMocks();
    expect(s.out.some((v) => v < 100)).toBe(true);
  });
  it('From the top after a pause: the first line', () => {
    localStorage.setItem('bw-hide-highlight', '1');
    const p = PAUSED();
    show({ start: p, leader: false });
    layout();
    const s = scrolls();
    const m = resumeMsgs(p, 0);
    act(() => wire.count(m.count));
    act(() => wire.head(m.head));
    wait(300);
    s.undo();
    vi.restoreAllMocks();
    expect(s.out.some((v) => v < 100)).toBe(true);
  });
});

describe('a member’s phone left on Live for hours, on the song the leader then plays', () => {
  const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  /** The clock alone moves: hours of a song's frames would take minutes here. */
  const threeHours = async () => {
    const now = performance.now.bind(performance);
    vi.spyOn(performance, 'now').mockImplementation(() => now() + 3.1 * 3_600_000);
    await pass(61_000);
    expect(quietNow()).toBe('normal');
  };
  const song = () => startPlayhead({ from: 'x', songId: 'r1', bpm: 120, startAt: nowMs() });
  let end = () => {};
  beforeEach(() => {
    __resetQuietLive();
    end = startQuietLive();
  });
  afterEach(() => {
    end();
    vi.restoreAllMocks();
  });
  const quietAgain = async (heard: () => void) => {
    act(heard);
    await pass(50);
    expect(quietNow()).toBe('silent');
  };

  it('counted in', async () => {
    render(<Live start={null} kind="gig" leader={false} />);
    expect(quietNow()).toBe('silent');
    await threeHours();
    await quietAgain(() => wire.count(startCountIn({ from: 'x', songId: 'r1', bpm: 120, bars: 1, meter: meterOf('4/4'), now: nowMs() })));
  });

  it('started with no count', async () => {
    render(<Live start={null} kind="gig" leader={false} />);
    await threeHours();
    await quietAgain(() => wire.head(song()));
  });

  it('started again, with nothing else that changes', async () => {
    render(<Live start={song()} kind="gig" leader={false} />);
    await threeHours();
    await quietAgain(() => wire.head(song()));
  });
});
