/**
 * Release gate 12-03 (D3): in the stage manager's full screen, "Play in sync"
 * played the file but never started the shared playhead, so no line lit up
 * and no chord followed on any screen. Live's Play (counted in) did. Now the
 * full screen uses that same Play: the count-in and the playhead start for
 * the song shown, and the Regia's file follows the playhead.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/services/countsIn', () => ({
  getCountsIn: vi.fn(async () => 'app'),
  setCountsIn: vi.fn(async () => ({ error: null })),
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { __resetCountsIn } from '../StageCountIn';
import type { CountInState } from '@/lib/countIn';
import type { PlayheadState } from '@/lib/playhead';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => localStorage.removeItem('bw-regia-full-v1'));
afterEach(() => {
  cleanup();
  __resetCountsIn();
});

// A made-up New York set: the first two have a tempo and a file, the third neither.
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', key: 'A', bpm: 96, audio: 'sb://song-files/b/audio/1.mp3', lyrics: '[A]Lights on the [D]harbor' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', key: 'D', bpm: 104, audio: 'sb://song-files/b/audio/2.mp3', lyrics: 'Low tide, slow ride' },
  { id: 'r3', songId: 's3', title: 'Coney Island Nights', key: 'E', audio: 'sb://song-files/b/audio/3.mp3', lyrics: 'Boardwalk in the rain' },
];

function live(head: PlayheadState | null = null, over: Partial<StageLiveControls> = {}) {
  const countIn = { state: null as CountInState | null, mine: false, offset: 0, set: vi.fn() };
  const playhead = { state: head, mine: !!head, offset: 0, set: vi.fn(), clientId: 'me' };
  const controls: StageLiveControls = {
    index: 0,
    select: vi.fn(),
    go: vi.fn(),
    following: true,
    setFollowing: vi.fn(),
    leaderSeen: true,
    connected: true,
    isLeader: true,
    canReorder: true,
    move: vi.fn(),
    saveState: 'idle',
    skipped: new Set(),
    canStrike: true,
    toggleSkip: vi.fn(),
    v2: true,
    click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
    countIn,
    playhead,
    ...over,
  };
  return { controls, countIn, playhead };
}

const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true,
    on: true,
    turnOn: vi.fn(),
    turnOff: vi.fn(),
    heldBy: null,
    lostTo: null,
    dismissLost: vi.fn(),
    readiness: { withAudio: 3, ready: 3, missing: 0, noAudio: 0 },
    downloading: null,
    cached: new Set(),
    audio: {},
    failed: [],
    retry: vi.fn(),
    nextPlayable: 1,
    checking: false,
    error: null,
   
    output: null,
    outputWarning: null,
    status: 'ready',
    positionMs: 0,
    durationMs: null,
    loadedId: null,
    nextIndex: 1,
    play: vi.fn(),
    toggle: vi.fn(),
    stop: vi.fn(),
    playExtra: vi.fn(),
    nowPlaying: null,
    ...over,
  }) as StageRegia;

const stage = (r: StageRegia, l: StageLiveControls) =>
  render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={l} regia={r} onClose={vi.fn()} />);
const playingOne = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
const layer = () => screen.getByRole('dialog', { name: 'Playback' });

describe('stage manager full screen, Live v2: Play in sync is Live\'s Play', () => {
  it('on the song shown: the count-in and the shared playhead start for it (the file follows the playhead)', () => {
    const { controls, countIn, playhead } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r1' }));
    // The file starts on the playhead (useStageRegia's cue), not on its own clock.
    expect(r.play).not.toHaveBeenCalled();
  });

  it('on a cued song: everyone moves to it, then it is counted in', () => {
    const { controls, countIn, playhead } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(controls.select).toHaveBeenCalledWith(1);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ songId: 'r2', bpm: 104 }));
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r2' }));
    expect(r.play).not.toHaveBeenCalled();
  });

  it('a song with no tempo can\'t be counted in: its file plays alone, as before', () => {
    const { controls, countIn } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(countIn.set).not.toHaveBeenCalled();
    expect(r.play).toHaveBeenCalledWith(2);
  });

  it('the band plays a song with no recording, or whose file can’t be played: "No audio", never "Playing in sync" (walk 14b)', () => {
    const silent = songs.map((x) => ({ ...x, audio: undefined }));
    const { rerender } = render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={silent} bandId="b1" live={live(playingOne).controls} regia={regia()} onClose={vi.fn()} />);
    const said = () => layer().querySelector('[data-v2-title-row], [data-v2-strip]')!;
    expect(said()).toHaveTextContent('No audio');
    expect(said()).not.toHaveTextContent('Playing in sync');
    rerender(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live(playingOne).controls} regia={regia({ error: { kind: 'load', title: 'Harbor Lights', reason: 'network' } as unknown as StageRegia['error'] })} onClose={vi.fn()} />);
    expect(said()).toHaveTextContent('No audio');
    rerender(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live(playingOne).controls} regia={regia({ status: 'playing', loadedId: 'r1' })} onClose={vi.fn()} />);
    expect(said()).toHaveTextContent('Playing in sync');
  });

  it('its file in tonight’s key is still being made, or couldn’t be: "Preparing…", "No audio", never "Playing in sync"', () => {
    const said = () => layer().querySelector('[data-v2-title-row], [data-v2-strip]')!;
    const at = (state: 'preparing' | 'failed') => <StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live(playingOne).controls} regia={regia({ waits: (i: number) => i === 0, mix: { title: 'Harbor Lights', state, key: 'G', to: 'A' } as unknown as StageRegia['mix'] })} onClose={vi.fn()} />;
    const { rerender } = render(at('preparing'));
    expect(said()).toHaveTextContent('Preparing…');
    expect(said()).not.toHaveTextContent('Playing in sync');
    rerender(at('failed'));
    expect(said()).toHaveTextContent('No audio');
  });

  it('while the band follows the song on the playhead, Stop, held, stops it for everyone; the big button only says it plays', () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    const { controls, playhead } = live(head);
    const r = regia({ status: 'playing', loadedId: 'r1' });
    stage(r, controls);
    expect(layer().querySelector('[data-state="going"]')).toHaveTextContent(/^Playing$/);
    const stop = within(layer()).getByRole('button', { name: 'Stop · Hold to stop' });
    // A finger's tap is harmless; a screen reader's is a click with no press behind it.
    fireEvent.click(stop, { detail: 1 });
    expect(playhead.set).not.toHaveBeenCalled();
    fireEvent.click(stop, { detail: 0 });
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: false }));
    expect(r.toggle).not.toHaveBeenCalled();
  });

  it('one Stop, always there: off while nothing plays, on while a song plays or loads', () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    stage(regia(), live(null).controls);
    expect(within(layer()).getByRole('button', { name: /^Stop/ })).toBeDisabled();
    cleanup();
    stage(regia({ status: 'playing', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getByRole('button', { name: /^Stop/ })).toBeEnabled();
    cleanup();
    stage(regia({ status: 'loading', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getByRole('button', { name: /^Stop · / })).toBeEnabled();
  });

  it('a row\'s own Play: everyone goes there and it is counted in', () => {
    const { controls, countIn } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Play Low Tide in Red Hook' }));
    expect(controls.select).toHaveBeenCalledWith(1);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r2', bpm: 104 }));
    expect(r.play).not.toHaveBeenCalled();
  });

  // Read on 75cc9dd90: a pedal that sends Space to the button tapped last ended the song.
  it('a key ends the song only held down', () => {
    vi.useFakeTimers();
    try {
      const { controls, playhead } = live(playingOne);
      stage(regia({ status: 'playing', loadedId: 'r1' }), controls);
      const stop = within(layer()).getByRole('button', { name: 'Stop · Hold to stop' });
      for (const key of [' ', 'Enter']) {
        expect(fireEvent.keyDown(stop, { key })).toBe(false);
        act(() => void vi.advanceTimersByTime(200));
        expect(fireEvent.keyUp(stop, { key })).toBe(false);
        act(() => void vi.advanceTimersByTime(2_000));
      }
      expect(playhead.set).not.toHaveBeenCalled();
      fireEvent.keyDown(stop, { key: ' ' });
      fireEvent.keyDown(stop, { key: ' ', repeat: true });
      act(() => void vi.advanceTimersByTime(800));
      expect(playhead.set).toHaveBeenCalledOnce();
    } finally {
      vi.useRealTimers();
    }
  });

  // Read on abfee8888: some browsers give a finger's tap the `detail` of a screen reader's.
  it('a click right after a real press is a finger’s tap, whatever it says of itself', () => {
    const { controls, playhead } = live(playingOne);
    stage(regia({ status: 'playing', loadedId: 'r1' }), controls);
    const stop = within(layer()).getByRole('button', { name: 'Stop · Hold to stop' });
    fireEvent.pointerDown(stop);
    fireEvent.pointerUp(stop);
    fireEvent.pointerLeave(stop);
    fireEvent.click(stop, { detail: 0 });
    expect(playhead.set).not.toHaveBeenCalled();
  });

  it('two presses at once: letting go ends both', () => {
    vi.useFakeTimers();
    try {
      const { controls, playhead } = live(playingOne);
      stage(regia({ status: 'playing', loadedId: 'r1' }), controls);
      const stop = within(layer()).getByRole('button', { name: 'Stop · Hold to stop' });
      fireEvent.keyDown(stop, { key: 'Enter' });
      fireEvent.keyDown(stop, { key: ' ' });
      fireEvent.keyUp(stop, { key: ' ' });
      act(() => void vi.advanceTimersByTime(2_000));
      expect(playhead.set).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  // Some screen readers press as a finger does: a hold can't be the only way.
  it('Options has a Stop to tap, only while something plays', () => {
    const { controls, playhead } = live(playingOne);
    const { unmount } = stage(regia({ status: 'playing', loadedId: 'r1' }), controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Options' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: 'Stop the song for everyone' }), { detail: 1 });
    expect(playhead.set).toHaveBeenCalledWith(expect.objectContaining({ on: false }));
    unmount();
    stage(regia(), live().controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Options' }));
    expect(within(screen.getByRole('dialog', { name: 'Options' })).queryByRole('button', { name: /^Stop/ })).toBeNull();
  });

  // Read on 75cc9dd90: a tap on "Stop the count-in" by who doesn't lead left this device without the song's recording.
  describe('who plays the audio and doesn\'t lead', () => {
    const counted = { on: true, songId: 'r1', from: 'leader', seq: 3, bpm: 96, meter: '4/4', bars: 2, startAt: Date.now() + 500, style: 'down' } as unknown as CountInState;
    it('has no Stop for the count-in', () => {
      const { controls, countIn, playhead } = live(playingOne, { isLeader: false, followMode: 'following', leaderName: 'Leo', stayHere: vi.fn() } as Partial<StageLiveControls>);
      stage(regia(), { ...controls, countIn: { ...countIn, state: { ...counted, startAt: Date.now() + 500 } } });
      expect(within(layer()).queryByRole('button', { name: 'Stop the count-in' })).toBeNull();
      expect(within(layer()).getByRole('button', { name: /^Stop/ })).toBeDisabled();
      expect(countIn.set).not.toHaveBeenCalled();
      expect(playhead.set).not.toHaveBeenCalled();
    });
    it('Stop, held, ends the recording here and writes nothing for the band', () => {
      const { controls, countIn, playhead } = live(playingOne, { isLeader: false, followMode: 'following', leaderName: 'Leo', stayHere: vi.fn() } as Partial<StageLiveControls>);
      const r = regia({ status: 'playing', loadedId: 'r1' });
      stage(r, controls);
      fireEvent.click(within(layer()).getByRole('button', { name: 'Stop · Hold to stop' }), { detail: 0 });
      expect(r.stop).toHaveBeenCalledOnce();
      expect(countIn.set).not.toHaveBeenCalled();
      expect(playhead.set).not.toHaveBeenCalled();
    });
  });

  // Read on 75cc9dd90: the prepared song was a place in the list, and the list moves (another admin).
  describe('a song prepared while another admin changes the setlist', () => {
    const at = (list: StageSong[], c: StageLiveControls, r: StageRegia) => <StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={list} bandId="b1" live={c} regia={r} onClose={vi.fn()} />;
    it('moved: it is still the one prepared, and the one Play starts', async () => {
      const { controls, countIn } = live();
      const r = regia();
      const view = render(at(songs, controls, r));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
      view.rerender(at([songs[0], songs[2], songs[1]], controls, r));
      expect(layer().querySelector('[data-regia-title]')).toHaveTextContent('Low Tide in Red Hook');
      await new Promise((done) => setTimeout(done, 550));
      fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
      expect(controls.select).toHaveBeenCalledWith(2);
      expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ songId: 'r2' }));
    });
    it('removed: said, and a Play already on its way starts nothing', () => {
      const { controls, countIn } = live();
      const r = regia();
      const view = render(at(songs, controls, r));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
      view.rerender(at([songs[0], songs[2]], controls, r));
      expect(layer().querySelector('[data-regia-title]')).toHaveTextContent('Harbor Lights');
      expect(within(layer()).getByText('Low Tide in Red Hook was removed from the setlist')).toBeTruthy();
      fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Play Coney Island Nights' }));
      expect(countIn.set).not.toHaveBeenCalled();
      expect(r.play).not.toHaveBeenCalled();
    });
    it.each([['its own row', 'r2'], ['another row', 'r9']])('put back (%s): no longer said to be removed', (_, id) => {
      const { controls } = live();
      const r = regia();
      const view = render(at(songs, controls, r));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
      view.rerender(at([songs[0], songs[2]], controls, r));
      expect(within(layer()).getByText('Low Tide in Red Hook was removed from the setlist')).toBeTruthy();
      view.rerender(at([songs[0], songs[2], { ...songs[1], id }], controls, r));
      expect(within(layer()).queryByText('Low Tide in Red Hook was removed from the setlist')).toBeNull();
    });
  });

  it('who doesn’t lead, with a song prepared and nothing playing here: the band is playing, and no Stop is promised', () => {
    const { controls } = live(playingOne, { isLeader: false, followMode: 'following', leaderName: 'Leo', stayHere: vi.fn() } as Partial<StageLiveControls>);
    stage(regia(), controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    expect(within(layer()).getByText('The band is playing Harbor Lights')).toBeTruthy();
    expect(within(layer()).getByText('Play in sync sends everyone here.')).toBeTruthy();
  });

  it('Play without the count-in says so to what waits for the lead', () => {
    const { controls } = live();
    const r = regia();
    stage(r, controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Options' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: /^Play without the count-in/ }));
    expect(r.play).toHaveBeenCalledWith(0, true);
  });

  it('the lead taken after "Take the lead?": what waited starts as every Play, counted in for everyone', () => {
    const { controls, countIn } = live();
    const startWith = { current: null as ((i: number) => boolean) | null };
    const view = stage({ ...regia(), startWith } as StageRegia, { ...controls, isLeader: false });
    expect(startWith.current!(1)).toBe(false);
    view.rerender(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={controls} regia={{ ...regia(), startWith } as StageRegia} onClose={vi.fn()} />);
    expect(startWith.current!(1)).toBe(true);
    expect(controls.select).toHaveBeenCalledWith(1);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: 'r2', bpm: 104 }));
    view.unmount();
    expect(startWith.current).toBeNull();
  });

  // Seen Dec 27: the words jumped 58 px on a computer when a song was cued, and back when it was sent.
  it('a song cued here has the same room over its words as the band\'s', () => {
    stage(regia(), live(null).controls);
    const words = () => layer().querySelector('[data-regia-song]')!;
    expect(words().querySelector('[data-count-room]')).toBeTruthy();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    expect(layer().querySelector('[data-regia-cue]')).toBeTruthy();
    expect(words().querySelector('[data-count-room]')).toBeTruthy();
  });

  // A reader, Dec 27: the button said 120, the count ran at 60.
  it.each([[0, 'the band\'s song'], [1, 'a cued one']])('counts in at the tempo it says, this gig\'s order without its slow intro (%i, %s)', (at) => {
    const bar = (c: string) => ({ chords: [c] });
    const marked = {
      ...songs[at], bpm: 120, setlistArrangement: { v: 1, order: [{ at: 1, label: 'Verse' }] },
      chart: { v: 1, source: 'ireal', title: 'Ferry Lights', time: '4/4', sections: [{ label: 'Intro = 60', bars: [bar('G'), bar('G')] }, { label: 'Verse', bars: [bar('C'), bar('D')] }] },
    } as unknown as StageSong;
    const { controls, countIn } = live();
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs.map((s, i) => (i === at ? marked : s))} bandId="b1" live={controls} regia={regia()} onClose={vi.fn()} />);
    if (at) fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    const play = within(layer()).getByRole('button', { name: /^Play in sync/ });
    // Said with the song's facts: the button has one line.
    expect(play).toHaveTextContent(/^Play in sync$/);
    expect(layer().querySelector('[data-regia-title]')).toHaveTextContent('Count-in · 120 BPM');
    fireEvent.click(play);
    expect(countIn.set).toHaveBeenCalledWith(expect.objectContaining({ on: true, songId: songs[at].id, bpm: 120 }));
  });

  // Paused on A with the band gone on to B, the screen said A and Play, and B started.
  describe('what Play names is what Play starts', () => {
    const statuses = ['idle', 'ready', 'paused', 'ended', 'error'] as const;
    const cases = statuses.flatMap((status) => [null, 'r1', 'r2'].flatMap((loadedId) => [0, 1, 2].flatMap((index) => [false, true].flatMap((cue) => [true, false].flatMap((leads) => [true, false].map((full) => ({ status, loadedId, index, cue, leads, full })))))))
      .filter((c) => !(c.cue && !c.full) && !(c.status === 'idle' && c.loadedId) && !(['paused', 'ended'].includes(c.status) && !c.loadedId));
    it.each(cases)('$status, loaded $loadedId, the band on $index, cued $cue, leads $leads, its own screen $full', ({ status, loadedId, index, cue, leads, full }) => {
      localStorage.setItem('bw-regia-full-v1', full ? '1' : '0');
      localStorage.setItem('bw-song-opens', '1');
      const { controls, countIn } = live(null, { index, isLeader: leads });
      const started: (string | undefined)[] = [];
      const r = regia({
        status, loadedId, nextIndex: index < 2 ? index + 1 : null,
        play: vi.fn(async (i: number) => void started.push(songs[i].id)),
        // As useStageRegia's: the song loaded only while it is the band's.
        toggle: vi.fn(async () => void started.push(songs[index].id)),
      } as Partial<StageRegia>);
      countIn.set.mockImplementation((c: CountInState) => void started.push(c.songId ?? undefined));
      render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={controls} regia={r} songOpen onSongOpenChange={vi.fn()} onClose={vi.fn()} />);
      const root = document.querySelector<HTMLElement>(full ? '[data-regia-full]' : '[data-bw-stage]')!;
      if (cue) {
        const next = within(root).getByRole('button', { name: 'Next song' });
        if ((next as HTMLButtonElement).disabled) return;
        fireEvent.click(next);
      }
      const play = root.querySelector<HTMLElement>('[data-v2-transport] [data-state="play"]')!;
      const jump = / · \d+ · (.+)$/.exec(play.getAttribute('aria-label')!.replace(/Everyone jumps to /, ''))?.[1];
      const title = jump ?? root.querySelector('[data-v2-strip-title], [data-v2-title-row] h2')!.textContent!;
      const named = songs.find((s) => title.includes(s.title))!;
      fireEvent.click(play);
      expect(started).toEqual([named.id]);
    });
  });

  // A device that plays the band's audio while someone else leads (Dec 27).
  describe('another one leads: Following, or on my own', () => {
    const follower = (over: Partial<StageLiveControls> = {}) => live(null, { isLeader: false, followMode: 'following', leaderName: 'Leo', stayHere: vi.fn(), ...over } as Partial<StageLiveControls>).controls;
    it.each([[true, 'its own screen'], [false, 'Live']])('the switch is in Options (%s, %s)', (full) => {
      localStorage.setItem('bw-regia-full-v1', full ? '1' : '0');
      localStorage.setItem('bw-song-opens', '1');
      const controls = follower();
      render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={controls} regia={regia()} songOpen onSongOpenChange={vi.fn()} onClose={vi.fn()} />);
      const root = document.querySelector<HTMLElement>(full ? '[data-regia-full]' : '[data-bw-stage]')!;
      expect(root.querySelector('[data-state="play"]')).toBeTruthy();
      fireEvent.click(within(root).getByRole('button', { name: 'Options' }));
      const row = within(screen.getByRole('dialog', { name: 'Options' })).getByRole('switch', { name: 'Following the leader. Tap to stay on your own' });
      expect(row).toBeChecked();
      expect(row).toHaveTextContent('Leo leads');
      fireEvent.click(row);
      // (`stayHere` is for someone looking around: from Following it did nothing, in Live too.)
      expect(controls.setFollowing).toHaveBeenCalledWith(false);
    });
    it('a member in Live taps Following in the bar: on their own', () => {
      const controls = follower({ canEdit: false } as Partial<StageLiveControls>);
      render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={controls} songOpen onSongOpenChange={vi.fn()} onClose={vi.fn()} />);
      fireEvent.click(document.querySelector('[data-v2-transport] [data-state="following"]')!);
      expect(controls.setFollowing).toHaveBeenCalledWith(false);
    });
    it('on my own, its bar is Live\'s: Follow, and Stop beside it while something plays', () => {
      const controls = follower({ followMode: 'own', following: false } as Partial<StageLiveControls>);
      stage(regia({ status: 'playing', loadedId: 'r1' }), controls);
      expect(within(layer()).getByRole('button', { name: 'Stop · Hold to stop' })).toBeTruthy();
      fireEvent.click(within(layer()).getByRole('switch', { name: 'Follow the leader again' }));
      expect(controls.setFollowing).toHaveBeenCalledWith(true);
    });
    it('the leader has no such switch', () => {
      stage(regia(), live().controls);
      fireEvent.click(within(layer()).getByRole('button', { name: 'Options' }));
      expect(within(screen.getByRole('dialog', { name: 'Options' })).queryByRole('switch', { name: /the leader/ })).toBeNull();
    });
  });

  // The count-in strip has no Stop of its own while this one is on screen (StageCountIn).
  it('in the count-in its Stop is the count\'s, as Live\'s; not while it says "Loading…" and does nothing', async () => {
    const head = { on: true, songId: 'r1', from: 'me', seq: 3, bpm: 96, startAt: Date.now() - 2000, beat0: 0 } as unknown as PlayheadState;
    const { controls, countIn } = live(null);
    const { rerender } = stage(regia(), controls);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Play in sync' }));
    const started = countIn.set.mock.calls[0][0];
    rerender(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={{ ...controls, countIn: { ...countIn, state: started, mine: true } }} regia={regia()} onClose={vi.fn()} />);
    const stop = within(layer()).getByRole('button', { name: 'Stop the count-in' });
    expect(stop).toHaveAttribute('data-count-stop');
    // Nothing sounds yet: a tap is enough (once the button has been seen: STRAY_MS).
    await new Promise((r) => setTimeout(r, 550));
    fireEvent.click(stop);
    expect(countIn.set).toHaveBeenLastCalledWith(expect.objectContaining({ on: false }));
    cleanup();
    stage(regia({ status: 'loading', loadedId: 'r1' }), live(head).controls);
    expect(within(layer()).getByRole('button', { name: 'Loading…' })).not.toHaveAttribute('data-count-stop');
  });
});
