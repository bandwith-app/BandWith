import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { startPlayhead } from '@/lib/playhead';
import { nowMs } from '@/lib/stageClick';
import type { StageRegia } from '@/app/components/event/useStageRegia';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

beforeEach(() => localStorage.removeItem('bw-regia-full-v1'));
afterEach(cleanup);

// A made-up New York set.
const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', key: 'A', duration: '4:10', audio: 'sb://song-files/b/audio/1.mp3', lyrics: '[Verse]\n[A]Lights on the [D]harbor' },
  { id: 'r2', songId: 's2', title: 'Low Tide in Red Hook', key: 'D', duration: '3:52', audio: 'sb://song-files/b/audio/2.mp3', lyrics: 'Low tide, slow ride' },
  { id: 'r3', songId: 's3', title: 'Coney Island Nights', key: 'E', duration: '5:02', lyrics: 'Boardwalk in the rain' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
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
  ...over,
});

const regia = (over: Partial<StageRegia> = {}): StageRegia =>
  ({
    available: true,
    on: true,
    turnOn: vi.fn(),
    turnOff: vi.fn(),
    heldBy: null,
    lostTo: null,
    dismissLost: vi.fn(),
    readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 1 },
    downloading: null,
    cached: new Set(),
    audio: {
      'sb://song-files/b/audio/1.mp3': { state: 'ready' },
      'sb://song-files/b/audio/2.mp3': { state: 'ready' },
    },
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

const stage = (r: StageRegia, l: StageLiveControls = live()) => (
  <StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={l} regia={r} onClose={vi.fn()} />
);
const layer = () => screen.getByRole('dialog', { name: 'Playback' });
/** The song's name, where Live has it. */
const heading = () => layer().querySelector<HTMLElement>('[data-v2-title-row], [data-v2-strip]')!;
const list = () => within(layer()).getByRole('list', { name: 'Setlist' });
const views = () => within(within(layer()).getByRole('tablist', { name: 'Song view' })).getAllByRole('tab');
const options = () => {
  fireEvent.click(within(layer()).getByRole('button', { name: 'Options' }));
  return screen.getByRole('dialog', { name: 'Options' });
};

describe('Playback, full screen (StageRegiaFull)', () => {
  it('opens when the Regia is on: the setlist, the song, Play in sync', () => {
    render(stage(regia()));
    expect(heading()).toHaveTextContent('Harbor Lights');
    expect(within(layer()).getByRole('list', { name: 'Setlist' })).toBeTruthy();
    expect(within(layer()).getByRole('button', { name: 'Play in sync' })).toBeTruthy();
    expect(within(layer()).getByRole('button', { name: 'Back to Live' })).toBeTruthy();
  });

  it('a song this setlist plays in another key says by how much, the others only their key', () => {
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={[songs[0], { ...songs[1], key: 'B', ownKey: 'C' }, songs[2]]} live={live()} regia={regia()} onClose={vi.fn()} />);
    const list = within(layer()).getByRole('list', { name: 'Setlist' });
    expect(list.querySelectorAll('[data-moved]')).toHaveLength(1);
    expect(list.querySelector('[data-moved="-1"]')!.textContent).toContain('B \u22121');
  });

  it('the song on screen and its row: artist, then the key, moved by how much', () => {
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={[{ ...songs[0], artist: 'Nora Whitfield', key: 'Bb', ownKey: 'Ab', bpm: 104 }, songs[1]]} live={live()} regia={regia()} onClose={vi.fn()} />);
    const words = (el: Element) => el.innerHTML.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
    expect(words(heading().parentElement!)).toMatch(/Harbor Lights .*B ♭ \+2.*104 BPM/);
    expect(words(within(layer()).getByRole('button', { name: 'Cue Harbor Lights' }))).toMatch(/Harbor Lights .*Nora Whitfield .*B ♭ \+2/);
  });

  it('every warning is in one place on every screen, over the controls; how long a song is, by the controls and in its row', () => {
    const was = [window.innerWidth, window.innerHeight];
    const size = (w: number, h: number) => Object.assign(window, { innerWidth: w, innerHeight: h });
    try {
      for (const [w, h] of [[1194, 834], [834, 1194], [390, 844], [844, 390]]) {
        size(w, h);
        const { unmount } = render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={[{ ...songs[0], artist: 'Nora Whitfield', duration: '4:05' }, songs[1]]} live={live()} regia={regia({ outputWarning: 'speaker' })} onClose={vi.fn()} />);
        const said = within(layer()).getAllByRole('alert');
        expect(said).toHaveLength(1);
        const words = layer().querySelector('[data-regia-song]')!;
        const bar = layer().querySelector('.bw-regia-dock')!;
        if (w < h || w > 1000) expect(words.compareDocumentPosition(said[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(said[0].compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(layer().querySelector('[data-track-time]')).toHaveTextContent('4:05');
        unmount();
      }
    } finally {
      size(was[0], was[1]);
    }
  });

  it('a row tap only cues the song here: the band and the audio stay put', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    const l = live();
    render(stage(r, l));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    expect(heading()).toHaveTextContent('Low Tide in Red Hook');
    expect(r.play).not.toHaveBeenCalled();
    expect(r.toggle).not.toHaveBeenCalled();
    expect(r.stop).not.toHaveBeenCalled();
    expect(l.select).not.toHaveBeenCalled();
    expect(l.go).not.toHaveBeenCalled();
    expect(within(layer()).getByText('The band is playing Harbor Lights')).toBeTruthy();
  });

  // Seen Dec 27 on an upright iPad: a thin gray line in a big gap, and a Stop with no word of what it stops.
  it.each([[1180, 820], [820, 1180], [393, 852]])('%i × %i, a song cued while another plays: which one plays, and which one Stop ends; the words don’t move for it', (w, h) => {
    const was = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth: w, innerHeight: h });
    try {
      render(stage(regia({ status: 'playing', loadedId: 'r1' })));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
      const said = layer().querySelector<HTMLElement>('[data-regia-cue]')!;
      expect(said).toHaveTextContent('The band is playing Harbor LightsPlay in sync sends everyone here. Hold Stop to end Harbor Lights.');
      expect(within(layer()).getByRole('button', { name: 'Stop · Hold to stop' })).toBeTruthy();
      const words = layer().querySelector('[data-regia-song]')!;
      // Under the words on every screen.
      expect(words.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    } finally {
      Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
    }
  });

  it.each(['ready', 'ended', 'paused', 'error'] as const)('nothing plays (%s), a song cued: Stop is off, and it says what the band sees', (status) => {
    render(stage(regia({ status, loadedId: 'r1', nextIndex: null })));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    expect(within(layer()).getByRole('button', { name: /^Stop/ })).toBeDisabled();
    expect(layer().querySelector('[data-regia-cue]')).toHaveTextContent('The band still sees Harbor LightsPlay in sync sends everyone here.');
  });

  it('Play in sync sends the band to the cued song', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(r.play).toHaveBeenCalledWith(1);
  });

  it('the previous recording plays: said for the song on air, not for the one cued, under the words so they stay still', () => {
    render(stage(regia({ status: 'playing', loadedId: 'r1', previous: 'slow' })));
    const line = within(layer()).getByText('Playing the previous recording. The new one isn’t loading.');
    const words = layer().querySelector('[data-regia-song]')!;
    expect(words.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    expect(within(layer()).queryByText(/previous recording/)).toBeNull();
  });

  it('only the previous recording is here and the count didn’t start it: said, with a way to play it by hand, here and on the card', () => {
    const r = regia({ status: 'ready', loadedId: 'r1', previous: 'offline', previousHeld: true });
    const said = 'Only the previous recording is here: it doesn’t start with the count. The new one isn’t on this device yet.';
    render(stage(r));
    expect(within(layer()).getByText(said)).toHaveAttribute('role', 'status');
    fireEvent.click(within(layer()).getByRole('button', { name: 'Play it by hand' }));
    expect(r.toggle).toHaveBeenCalledOnce();
    cleanup();
    localStorage.setItem('bw-regia-full-v1', '0');
    render(stage(r));
    const card = screen.getByRole('region', { name: 'Playback' });
    expect(within(card).getByText(said).closest('[role]')).toHaveAttribute('role', 'status');
    fireEvent.click(within(card).getByRole('button', { name: 'Play it by hand' }));
    expect(r.toggle).toHaveBeenCalledTimes(2);
  });

  it('a link that doesn’t answer: Try again', () => {
    const r = regia({ status: 'idle', loadedId: 'r1', error: { kind: 'load', title: 'Harbor Lights', reason: 'slow' }, tryAgain: vi.fn(async () => {}) });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Try again' }));
    expect(r.tryAgain).toHaveBeenCalledOnce();
  });

  // Review of Dec 27: Harbor Lights was slow; Low Tide cued, its file failed: Try again under it moved the band to Harbor Lights.
  it('another song cued, its file failed: no Try again there for the song Play was asked for; back on that one, it starts', () => {
    const r = regia({
      status: 'idle', loadedId: 'r1', error: { kind: 'load', title: 'Harbor Lights', reason: 'slow' }, tryAgain: vi.fn(async () => {}),
      audio: { 'sb://song-files/b/audio/1.mp3': { state: 'ready' }, 'sb://song-files/b/audio/2.mp3': { state: 'failed', reason: 'link' } },
    });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    expect(within(layer()).getAllByText(/“Low Tide in Red Hook” can’t be played/).length).toBeGreaterThan(0);
    expect(within(layer()).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Previous song' }));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Try again' }));
    expect(r.tryAgain).toHaveBeenCalledOnce();
  });

  it('another song cued with nothing wrong: no Try again for the one left behind', () => {
    const r = regia({ status: 'idle', loadedId: 'r1', error: { kind: 'load', title: 'Harbor Lights', reason: 'slow' } });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    expect(within(layer()).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('while the song on air plays, the big button pauses it', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Pause the song for everyone' }));
    expect(r.toggle).toHaveBeenCalledOnce();
    expect(r.play).not.toHaveBeenCalled();
  });

  it('Next and a swipe on the song move the cue, never the audio', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    const l = live();
    render(stage(r, l));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Next song' }));
    expect(heading()).toHaveTextContent('Low Tide in Red Hook');
    const song = layer().querySelector<HTMLElement>('[data-regia-song]')!;
    fireEvent.pointerDown(song, { pointerId: 1, pointerType: 'touch', clientX: 600, clientY: 400 });
    fireEvent.pointerUp(song, { pointerId: 1, pointerType: 'touch', clientX: 400, clientY: 400 });
    expect(heading()).toHaveTextContent('Coney Island Nights');
    // No audio: the same Play in sync sends the band there (they play it live).
    expect(within(layer()).getByRole('button', { name: /^Play in sync/ })).toBeTruthy();
    expect(within(layer()).queryByRole('button', { name: /^Send to band/ })).toBeNull();
    expect(r.play).not.toHaveBeenCalled();
    expect(r.stop).not.toHaveBeenCalled();
    expect(l.go).not.toHaveBeenCalled();
  });

  it('a swipe while a song plays only cues the next song: the audio goes on, the band stays until Play in sync', () => {
    const r = regia({ status: 'playing', loadedId: 'r1', positionMs: 61_000, durationMs: 250_000 });
    const l = live();
    render(stage(r, l));
    const song = layer().querySelector<HTMLElement>('[data-regia-song]')!;
    fireEvent.pointerDown(song, { pointerId: 1, pointerType: 'touch', clientX: 600, clientY: 400 });
    fireEvent.pointerUp(song, { pointerId: 1, pointerType: 'touch', clientX: 400, clientY: 400 });
    expect(heading()).toHaveTextContent('Low Tide in Red Hook');
    expect(within(layer()).getAllByText('Cued · not sent').length).toBeGreaterThan(0);
    // Nothing reached the audio or the band.
    expect(r.play).not.toHaveBeenCalled();
    expect(r.toggle).not.toHaveBeenCalled();
    expect(r.stop).not.toHaveBeenCalled();
    expect(l.select).not.toHaveBeenCalled();
    expect(l.go).not.toHaveBeenCalled();
    // The song on air is still marked playing in the list.
    expect(within(layer()).getByRole('button', { name: 'Cue Harbor Lights' })).toHaveAttribute('aria-current', 'true');
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(r.play).toHaveBeenCalledWith(1);
  });

  // Walk 5, Z5: with no signal a song cued took "Offline" away and promised that Play would bring everyone.
  describe('no signal', () => {
    const cueNext = () => fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    const cut = (over: Partial<StageLiveControls> = {}) => live({ connected: false, ...over });
    const line = () => layer().querySelector('[data-regia-cue]');
    const play = () => within(layer()).getByRole('button', { name: /^Play in sync/ });

    it('nobody on Bluetooth: Offline stays, and Play starts only here, on the screen and out loud', () => {
      render(stage(regia(), cut()));
      expect(heading()).toHaveTextContent('Offline');
      cueNext();
      expect(heading()).toHaveTextContent('Offline');
      expect(within(layer()).queryByText('Cued · not sent')).toBeNull();
      expect(line()).toHaveTextContent('No signal: the band isn’t following you');
      expect(line()).toHaveTextContent('Play in sync starts only on this device.');
      expect(layer().textContent).not.toMatch(/everyone|The band still sees/i);
      expect(play().getAttribute('aria-label')).toBe('Play in sync · 02 · Low Tide in Red Hook · Play in sync starts only on this device.');
    });

    it('the song on screen: Play, and only on this device, before the press (walk 14b)', () => {
      render(stage(regia(), cut()));
      const button = within(layer()).getByRole('button', { name: 'Play · Only here' });
      expect(button).toHaveTextContent('Only here');
      expect(button).not.toHaveTextContent('Play in sync');
    });

    it('the device says it has no signal while the channel still believes it is there: the same', () => {
      const was = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
      try {
        render(stage(regia(), live()));
        fireEvent(window, new Event('offline'));
        cueNext();
        expect(heading()).toHaveTextContent('Offline');
        expect(line()).toHaveTextContent('Play in sync starts only on this device.');
      } finally {
        if (was) Object.defineProperty(window.navigator, 'onLine', was);
        else delete (window.navigator as { onLine?: boolean }).onLine;
        fireEvent(window, new Event('online'));
      }
    });

    it('somebody follows by Bluetooth: they, and only they, are brought', () => {
      render(stage(regia(), cut({ v2: true, bluetooth: 'leading', bluetoothFollowers: 2 } as Partial<StageLiveControls>)));
      cueNext();
      expect(heading()).toHaveTextContent('Offline · Bluetooth');
      expect(line()).toHaveTextContent('The band still sees Harbor Lights');
      expect(line()).toHaveTextContent('Play in sync brings only who follows you by Bluetooth.');
    });

    it('Bluetooth on and nobody there: only here', () => {
      render(stage(regia(), cut({ v2: true, bluetooth: 'leading', bluetoothFollowers: 0 } as Partial<StageLiveControls>)));
      cueNext();
      expect(heading()).toHaveTextContent('Offline');
      expect(heading()).not.toHaveTextContent('Bluetooth');
      expect(line()).toHaveTextContent('Play in sync starts only on this device.');
    });

    it('a song playing, another cued: Stop still says what it ends', () => {
      render(stage(regia({ status: 'playing', loadedId: 'r1', positionMs: 5000 }), cut()));
      cueNext();
      expect(heading()).toHaveTextContent('Offline');
      expect(line()).toHaveTextContent('Play in sync starts only on this device. Hold Stop to end Harbor Lights.');
    });

    it('nothing cued: Offline, and no line', () => {
      render(stage(regia({ status: 'playing', loadedId: 'r1' }), cut()));
      expect(heading()).toHaveTextContent('Offline');
      expect(line()).toBeNull();
    });

    it('the signal comes back: the cued line is true again', () => {
      const { rerender } = render(stage(regia(), cut()));
      cueNext();
      rerender(stage(regia(), live()));
      expect(heading()).toHaveTextContent('Cued · not sent');
      expect(line()).toHaveTextContent('Play in sync sends everyone here.');
    });
  });

  // Gianluca, Dec 27: every song its own Play, outlined; lime is only the main one.
  it('every song that can play has its own Play: outlined, 44 px and more; a tap on the row only cues', () => {
    const r = regia();
    render(stage(r));
    expect(within(list()).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Cue Harbor Lights', 'Play Harbor Lights', 'Cue Low Tide in Red Hook', 'Play Low Tide in Red Hook', 'Cue Coney Island Nights', null]);
    expect(within(layer()).getAllByRole('button', { name: /^Play in sync/ })).toHaveLength(1);
    const play = within(list()).getByRole('button', { name: 'Play Low Tide in Red Hook' });
    expect(play.className).toMatch(/w-12.*h-12/);
    expect(play.className).toContain('border-white');
    expect(play.className).not.toContain('bg-accent');
    expect(play.style.backgroundColor).toBe('');
    // No recording: no Play, in words.
    expect(within(list()).getByRole('button', { name: 'Cue Coney Island Nights' })).toHaveTextContent('No audio');
    fireEvent.click(within(list()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    expect(r.play).not.toHaveBeenCalled();
    fireEvent.click(play);
    expect(r.play).toHaveBeenCalledWith(1);
  });

  it('with no count-in, from Options: the recording of the song shown, at once, with no count-in', async () => {
    const r = regia();
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={songs} bandId="b1" live={live({ v2: true, followMode: 'following' })} regia={r} onClose={vi.fn()} />);
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
    fireEvent.click(within(options()).getByRole('button', { name: /^Play without the count-in/ }));
    expect(r.play).toHaveBeenCalledWith(1, true);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Options' })).toBeNull());
  });

  it('Back to Live: nothing plays, so no question', () => {
    render(stage(regia()));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to Live' }));
    expect(screen.queryByRole('dialog', { name: 'Back to Live?' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Playback' })).toBeNull();
  });

  // Second walk, 2-E E4: no song had audio, and it said "The audio keeps playing".
  it('Back to Live: the band plays in sync with no recording, so nothing sounds here and nothing is asked', () => {
    const state = { ...startPlayhead({ from: 'me', songId: 'r3', bpm: 100, startAt: nowMs() - 4_000 }) };
    const l = live({ index: 2, v2: true, playhead: { state, mine: true, offset: 0, set: vi.fn(), clientId: 'me' } });
    render(stage(regia(), l));
    expect(within(layer()).getByRole('button', { name: /^Stop/ })).toBeEnabled();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to Live' }));
    expect(screen.queryByRole('dialog', { name: 'Back to Live?' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Playback' })).toBeNull();
  });

  it.each([['an admin', {}], ['a member named for the event', { canEdit: false, canReorder: false }]])('while a song plays, %s is asked first, then Live has the way back', (_, who) => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r, live(who)));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to Live' }));
    const ask = () => screen.getByRole('dialog', { name: 'Back to Live?' });
    expect(ask()).toHaveTextContent('The audio keeps playing');
    fireEvent.click(within(ask()).getAllByRole('button', { name: 'Stay' })[0]);
    expect(layer()).toBeTruthy();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to Live' }));
    fireEvent.click(within(ask()).getByRole('button', { name: 'Back to Live' }));
    expect(screen.queryByRole('dialog', { name: 'Playback' })).toBeNull();
    // The audio was left alone.
    expect(r.stop).not.toHaveBeenCalled();
    expect(r.turnOff).not.toHaveBeenCalled();
    // The card opens it again.
    fireEvent.click(screen.getByRole('button', { name: 'Playback, full screen' }));
    expect(layer()).toBeTruthy();
    // Only who can change the setlist adds to it.
    expect(!!within(layer()).queryByRole('button', { name: 'Play a song not in the setlist' })).toBe(!('canEdit' in who));
  });

  it('turning the Regia on opens it again after Back to Live', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    const l = live();
    const { rerender } = render(stage(regia({ on: false }), l));
    expect(screen.queryByRole('dialog', { name: 'Playback' })).toBeNull();
    rerender(stage(regia({ on: true }), l));
    expect(layer()).toBeTruthy();
  });

  it('the big button reads Play in sync on every song, with or without audio', () => {
    const r = regia();
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    fireEvent.click(within(layer()).getByRole('button', { name: /^Play in sync/ }));
    expect(r.play).toHaveBeenCalledWith(2);
    expect(within(layer()).queryByText('Send to band')).toBeNull();
  });

  it.each([[1180, 820], [820, 1180]])('%i × %i: the views are over the words, and not in Options too', (innerWidth, innerHeight) => {
    const was = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth, innerHeight });
    try {
      render(stage(regia()));
      expect(views().map((v) => v.textContent)).toEqual(['Lyrics', 'Lyrics & chords', 'Chord chart']);
      fireEvent.click(views()[1]);
      expect(views()[1]).toHaveAttribute('aria-selected', 'true');
      options();
      expect(screen.queryByRole('radiogroup', { name: 'Song view' })).toBeNull();
      cleanup();
      // Coney Island Nights has words only: the others keep their place, off.
      render(stage(regia()));
      fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
      expect(views().map((v) => (v as HTMLButtonElement).disabled)).toEqual([false, true, true]);
    } finally {
      Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
    }
  });

  it('on a phone the views are the first thing in Options', () => {
    const was = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth: 393, innerHeight: 852 });
    try {
      render(stage(regia()));
      expect(screen.queryByRole('tablist', { name: 'Song view' })).toBeNull();
      options();
      expect(within(screen.getByRole('radiogroup', { name: 'Song view' })).getAllByRole('radio').map((v) => v.textContent)).toEqual(['Lyrics', 'Lyrics & chords', 'Chord chart']);
    } finally {
      Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
    }
  });

  it.each([[1180, 820], [820, 1180]])('%i × %i: the setlist is beside the words', (innerWidth, innerHeight) => {
    const was = [window.innerWidth, window.innerHeight];
    Object.assign(window, { innerWidth, innerHeight });
    try {
      render(stage(regia()));
      expect(list().closest('[data-v2-rail]')!.parentElement!.nextElementSibling).toBe(layer().querySelector('section'));
      expect(layer().querySelector('section [data-regia-song]')).toBeTruthy();
    } finally {
      Object.assign(window, { innerWidth: was[0], innerHeight: was[1] });
    }
  });

  it('two sets: the list says where each starts (E4)', () => {
    render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs.map((s, i) => ({ ...s, setNumber: i < 2 ? 1 : 2 }))} live={live()} regia={regia()} onClose={vi.fn()} />);
    expect(Array.from(list().querySelectorAll('li')).map((li) => li.getAttribute('data-set-head')).slice(0, 5)).toEqual(['Set 1', null, null, 'Set 2', null]);
  });

  it('one language with Live: the song on is filled in lime, the next one outlined, its name whole', () => {
    render(stage(regia({ status: 'playing', loadedId: 'r1' })));
    const now = within(list()).getByRole('button', { name: 'Cue Harbor Lights' });
    const next = within(list()).getByRole('button', { name: 'Cue Low Tide in Red Hook' });
    expect(now.closest('[data-setlist-row]')).toHaveAttribute('data-setlist-row', 'now');
    expect(now.style.backgroundColor).not.toBe('');
    expect(next.closest('[data-setlist-row]')).toHaveAttribute('data-setlist-row', 'next');
    expect(next.style.backgroundColor).toBe('');
    expect(next.style.color).not.toBe('');
    expect(within(next).getByText('Low Tide in Red Hook').className).not.toMatch(/truncate|line-clamp/);
    // Another song cued: it is the outlined one, and the one on air stays filled.
    fireEvent.click(within(list()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    expect(Array.from(list().querySelectorAll('[data-setlist-row]')).map((el) => el.getAttribute('data-setlist-row'))).toEqual(['now', '', 'next']);
    expect(within(list()).getByRole('button', { name: 'Cue Coney Island Nights' })).toHaveTextContent('Cued · No audio');
  });

  it('on a phone the head is the one of the rest of Live, and the title opens the setlist', async () => {
    const w = window.innerWidth;
    window.innerWidth = 390;
    try {
      render(stage(regia()));
      expect(within(layer()).getAllByText('Playback').length).toBeGreaterThan(0);
      expect(within(layer()).getByText('01/03')).toBeTruthy();
      expect(within(layer()).getByRole('button', { name: 'Back to Live' }).className).toMatch(/w-11/);
      expect(within(layer()).queryByRole('list', { name: 'Setlist' })).toBeNull();
      fireEvent.click(within(heading()).getAllByRole('button')[0]);
      const sheet = screen.getByRole('dialog', { name: 'Setlist · 3 songs' });
      fireEvent.click(within(sheet).getByRole('button', { name: 'Cue Low Tide in Red Hook' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Setlist · 3 songs' })).toBeNull());
      expect(heading()).toHaveTextContent('Low Tide in Red Hook');
    } finally {
      window.innerWidth = w;
    }
  });

  it('number keys switch the song view (laptops, pedals with keys)', () => {
    render(stage(regia()));
    const which = () => views().findIndex((v) => v.getAttribute('aria-selected') === 'true');
    const off = which() === 0 ? 1 : 0;
    fireEvent.keyDown(window, { key: String(off + 1) });
    expect(which()).toBe(off);
  });
});
