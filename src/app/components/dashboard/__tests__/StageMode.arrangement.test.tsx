import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const saved = vi.hoisted(() => ({ calls: [] as unknown[] }));
vi.mock('@/lib/services/arrangements', () => ({
  saveArrangement: async (args: unknown) => {
    saved.calls.push(args);
    return { error: null };
  },
}));

const lockNow = vi.hoisted(() => ({ on: false, waiting: null as (() => unknown) | null }));
vi.mock('@/lib/liveLock', async (orig) => ({
  ...(await orig<object>()),
  lockGate: (proceed?: () => unknown) => (lockNow.on && (lockNow.waiting = proceed ?? null), lockNow.on),
}));
import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';
import { nowMs } from '@/lib/stageClick';
import { startPlayhead, type PlayheadState } from '@/lib/playhead';
import { audioKey } from '@/lib/tempoMap';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'chords');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date', 'performance'] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

// Plan S3. 4/4 at 120: a bar is 2 s. Verse (2 bars) · Chorus (2) · Solo (2) · Chorus (2) on the chart.
const chart = {
  v: 1 as const,
  source: 'ireal' as const,
  title: 'Hudson Line',
  time: '4/4',
  sections: [
    { label: 'Verse', bars: [{ chords: ['C'] }, { chords: ['F'] }] },
    { label: 'Chorus', bars: [{ chords: ['G'] }, { chords: ['Am'] }] },
    { label: 'Solo', bars: [{ chords: ['Dm'] }, { chords: ['E'] }] },
    { label: 'Chorus', bars: [{ chords: ['G'] }, { chords: ['C'] }] },
  ],
};
// Tonight: Chorus · Verse · Chorus (the solo left out, opening on the chorus).
const tonight = { v: 1, order: [{ at: 1, label: 'Chorus' }, { at: 0, label: 'Verse' }, { at: 3, label: 'Chorus' }] };
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Hudson Line', key: 'C', bpm: 120, chart, setlistArrangement: tonight } as StageSong,
  { id: 'r2', songId: 's2', title: 'Valerie', key: 'Eb', bpm: 116, lyrics: 'Rain on the rooftop' },
];

const playing = (ms: number): PlayheadState => startPlayhead({ from: 'leader-phone', songId: 'r1', bpm: 120, startAt: nowMs() - ms });

const controls = (state: PlayheadState | null, isLeader: boolean, set: (s: PlayheadState) => void = vi.fn(), go = vi.fn()): StageLiveControls => ({
  v2: true,
  index: 0,
  select: vi.fn(),
  go,
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state, mine: isLeader, offset: 0, set, clientId: isLeader ? 'leader-phone' : 'member-phone' },
});

const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};

function Leader({ initial, onSet, go }: { initial: PlayheadState; onSet: (s: PlayheadState) => void; go?: () => void }) {
  const [state, setState] = useState<PlayheadState | null>(initial);
  return (
    <StageMode
      title="Friday at the Bowery"
      dateLabel="Fri 27 Nov"
      steps={[]}
      songs={songs}
      live={controls(
        state,
        true,
        (s) => {
          onSet(s);
          setState(s);
        },
        go as never,
      )}
      onClose={vi.fn()}
    />
  );
}

const lit = () => document.querySelector('[data-cell][data-follow-now]')?.getAttribute('data-cell');

describe('Stage mode, live v2: arrangements (plan S3)', () => {
  it('the band plays tonight\'s order: bar 1 lights the chorus, then the verse', () => {
    render(<Leader initial={playing(1_000)} onSet={vi.fn()} />);
    openSong();
    act(() => vi.advanceTimersByTime(100));
    expect(lit()).toBe('1:0');
    act(() => vi.advanceTimersByTime(4_000));
    expect(lit()).toBe('0:0');
  });

  it('the leader\'s pedal, while the band plays: the next section, on the beat (not the next song)', () => {
    const sent: PlayheadState[] = [];
    const go = vi.fn();
    render(<Leader initial={playing(1_000)} onSet={(s) => sent.push(s)} go={go} />);
    openSong();
    act(() => vi.advanceTimersByTime(100));
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(go).not.toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    // The verse (bar 2 of tonight's order) starts on the beat nearest the press.
    expect(sent[0].bar).toBe(2);
    act(() => vi.advanceTimersByTime(600));
    expect(lit()).toBe('0:0');
    // Back, well into the verse: its own start again.
    act(() => vi.advanceTimersByTime(1_500));
    fireEvent.keyDown(window, { key: 'PageUp' });
    expect(sent[sent.length - 1].bar).toBe(2);
  });

  it('a member\'s pedal still steps the song (their peek); the leader\'s too while nothing plays', () => {
    const go = vi.fn();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={controls(playing(1_000), false, vi.fn(), go)} onClose={vi.fn()} />);
    openSong();
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(go).toHaveBeenCalledWith(1);
    cleanup();
    const go2 = vi.fn();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={controls(null, true, vi.fn(), go2)} onClose={vi.fn()} />);
    openSong();
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(go2).toHaveBeenCalledWith(1);
  });
});

describe('Stage mode, live v2: the admin changes the arrangement from Options (plan S3)', () => {
  const admin = (state: PlayheadState | null) => ({ ...controls(state, true), canReorder: true });
  const options = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    return within(screen.getByRole('dialog', { name: 'Options' }));
  };

  it('Options says the order played; tonight\'s change is saved on the setlist row and played here at once', async () => {
    saved.calls = [];
    vi.useRealTimers();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={admin(null)} onClose={vi.fn()} />);
    openSong();
    const o = options();
    const row = o.getByRole('button', { name: /^Arrangement/ });
    expect(row).toHaveTextContent('Chorus · Verse · Chorus');
    fireEvent.click(row);
    const sheet = within(screen.getByRole('dialog', { name: 'Arrangement' }));
    fireEvent.click(sheet.getAllByRole('button', { name: /^Remove Verse/ })[0]);
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await screen.findByRole('dialog', { name: 'Options' });
    await new Promise((r) => setTimeout(r, 0));
    expect(saved.calls).toEqual([{ scope: 'gig', rowId: 'r1', songId: 's1', value: { v: 1, order: [{ at: 1, label: 'Chorus' }, { at: 3, label: 'Chorus' }] } }]);
    expect(screen.getByRole('button', { name: /^Arrangement/ })).toHaveTextContent('Chorus · Chorus');
  });

  it('locked in Live: the order does not open, and one open already is not saved', async () => {
    saved.calls = [];
    vi.useRealTimers();
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={admin(null)} onClose={vi.fn()} />);
    openSong();
    const row = options().getByRole('button', { name: /^Arrangement/ });
    lockNow.on = true;
    fireEvent.click(row);
    expect(screen.queryByRole('dialog', { name: 'Arrangement' })).toBeNull();
    lockNow.on = false;
    fireEvent.click(row);
    const sheet = within(screen.getByRole('dialog', { name: 'Arrangement' }));
    fireEvent.click(sheet.getAllByRole('button', { name: /^Remove Verse/ })[0]);
    lockNow.on = true;
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await act(async () => {});
    expect(saved.calls).toEqual([]);
    lockNow.on = false;
  });

  // Live-ready songs (D4): the song's track is a cut that plays the chorus, then the verse.
  it('a cut track with its sections marked: Options shows them; "As written" tonight beats them', async () => {
    saved.calls = [];
    vi.useRealTimers();
    const audio = 'song-files/band-1/hudson-cut.m4a';
    const cut = { v: 1, audio: audioKey(audio), order: [{ at: 1, label: 'Chorus' }, { at: 0, label: 'Verse' }] };
    const cutSongs: StageSong[] = [{ ...songs[0], setlistArrangement: undefined, audio, trackArrangement: cut } as StageSong, songs[1]];
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={cutSongs} live={admin(null)} onClose={vi.fn()} />);
    openSong();
    const row = options().getByRole('button', { name: /^Arrangement/ });
    expect(row).toHaveTextContent('Chorus · Verse');
    fireEvent.click(row);
    const sheet = within(screen.getByRole('dialog', { name: 'Arrangement' }));
    expect(sheet.getByText('The track plays its own sections: the screens follow them.')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'As written' }));
    fireEvent.click(sheet.getByRole('button', { name: 'Save' }));
    await screen.findByRole('dialog', { name: 'Options' });
    await new Promise((r) => setTimeout(r, 0));
    expect(saved.calls).toEqual([{ scope: 'gig', rowId: 'r1', songId: 's1', value: { v: 1, full: true } }]);
    expect(screen.getByRole('button', { name: /^Arrangement/ })).toHaveTextContent('Verse · Chorus · Solo · Chorus');
  });

  it('the cut track’s sections were marked on another file: as written', () => {
    const cut = { v: 1, audio: 'another-file', order: [{ at: 1, label: 'Chorus' }] };
    const cutSongs: StageSong[] = [{ ...songs[0], setlistArrangement: undefined, audio: 'song-files/band-1/hudson.m4a', trackArrangement: cut } as StageSong, songs[1]];
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={cutSongs} live={admin(null)} onClose={vi.fn()} />);
    openSong();
    expect(options().getByRole('button', { name: /^Arrangement/ })).toHaveTextContent('Verse · Chorus · Solo · Chorus');
  });

  it('a member has no Arrangement in Options', () => {
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={controls(null, false)} onClose={vi.fn()} />);
    openSong();
    expect(options().queryByRole('button', { name: /^Arrangement/ })).toBeNull();
  });
});
