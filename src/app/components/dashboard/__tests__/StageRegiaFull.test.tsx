import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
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
    dismissError: vi.fn(),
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
const layer = () => screen.getByRole('dialog', { name: 'Stage manager' });
const heading = () => within(layer()).getByRole('heading', { level: 2 });

describe('Stage manager full screen (StageRegiaFull)', () => {
  it('opens when the Regia is on: the setlist, the song, Play in sync', () => {
    render(stage(regia()));
    expect(heading()).toHaveTextContent('Harbor Lights');
    expect(within(layer()).getByRole('list', { name: 'Setlist' })).toBeTruthy();
    expect(within(layer()).getByRole('button', { name: 'Play in sync' })).toBeTruthy();
    expect(within(layer()).getByRole('button', { name: 'Back to admin' })).toBeTruthy();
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
    expect(words(heading().parentElement!)).toMatch(/Harbor Lights .*Nora Whitfield .*B ♭ \+2.*104 BPM/);
    expect(words(within(layer()).getByRole('button', { name: 'Cue Harbor Lights' }))).toMatch(/Harbor Lights .*Nora Whitfield .*B ♭ \+2/);
  });

  it('a phone in landscape: the title has the row, its length is by the controls, and the speaker warning is with the song', () => {
    const was = [window.innerWidth, window.innerHeight];
    const size = (w: number, h: number) => Object.assign(window, { innerWidth: w, innerHeight: h });
    const show = () => render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={[{ ...songs[0], artist: 'Nora Whitfield', duration: '4:05' }, songs[1]]} live={live()} regia={regia({ outputWarning: 'speaker' })} onClose={vi.fn()} />);
    const column = () => within(layer()).getByRole('complementary', { name: 'Setlist' });
    try {
      size(1194, 834);
      const { unmount } = show();
      expect(within(column()).getByRole('button', { name: 'Cue Harbor Lights' })).toHaveTextContent('4:05');
      expect(within(column()).getByRole('alert')).toHaveTextContent('Plug in the cable');
      unmount();
      size(844, 390);
      show();
      expect(within(column()).getByRole('button', { name: 'Cue Harbor Lights' })).not.toHaveTextContent('4:05');
      expect(within(column()).queryByRole('alert')).toBeNull();
      const pane = within(layer()).getByRole('region', { name: 'Song' });
      expect(within(pane).getByRole('alert')).toHaveTextContent('Sound from this device. Plug in the mixer.');
      expect(within(pane).getByText('4:05')).toBeTruthy();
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
    expect(within(layer()).getByText(/Cued on this screen only\. The band still sees Harbor Lights/)).toBeTruthy();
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
    const card = screen.getByRole('region', { name: 'Stage manager' });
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

  it('while the song on air plays, the big button pauses it', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Pause' }));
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
    expect(within(layer()).getByText('Cued · not sent')).toBeTruthy();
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

  it('the row ▶ plays that song at once', () => {
    const r = regia();
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Play Low Tide in Red Hook' }));
    expect(r.play).toHaveBeenCalledWith(1);
  });

  it('Back to admin asks first, then shows Stage with a way back', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r));
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to admin' }));
    const ask = screen.getByRole('alertdialog', { name: 'Back to admin?' });
    expect(ask).toHaveTextContent('The audio keeps playing');
    fireEvent.click(within(ask).getByRole('button', { name: 'Stay' }));
    expect(layer()).toBeTruthy();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to admin' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Back to admin' }));
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
    // The audio was left alone.
    expect(r.stop).not.toHaveBeenCalled();
    expect(r.turnOff).not.toHaveBeenCalled();
    // The Regia bar opens it again.
    fireEvent.click(screen.getByRole('button', { name: 'Stage manager full screen' }));
    expect(layer()).toBeTruthy();
  });

  // Plans L4 (219): a member named the stage manager is no admin: their way out says Live.
  it('a member named stage manager goes "Back to Live", asked first the same way', () => {
    const r = regia({ status: 'playing', loadedId: 'r1' });
    render(stage(r, live({ canEdit: false, canReorder: false })));
    expect(within(layer()).queryByRole('button', { name: 'Back to admin' })).toBeNull();
    fireEvent.click(within(layer()).getByRole('button', { name: 'Back to Live' }));
    const ask = screen.getByRole('alertdialog', { name: 'Back to Live?' });
    expect(ask).toHaveTextContent('The audio keeps playing');
    fireEvent.click(within(ask).getByRole('button', { name: 'Back to Live' }));
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
    expect(r.stop).not.toHaveBeenCalled();
    // Nothing that adds to the setlist.
    expect(screen.queryByRole('button', { name: 'Play a song not in the setlist' })).toBeNull();
  });

  it('turning the Regia on opens it again after Back to admin', () => {
    localStorage.setItem('bw-regia-full-v1', '0');
    const l = live();
    const { rerender } = render(stage(regia({ on: false }), l));
    expect(screen.queryByRole('dialog', { name: 'Stage manager' })).toBeNull();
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

  it('the view switcher stays on screen for every song: views a song lacks are greyed out, never hidden', () => {
    const bare: StageSong[] = [...songs, { id: 'r4', songId: 's4', title: 'Atlantic Avenue', key: 'G', duration: '3:30' }];
    render(<StageMode title="Brooklyn Bowl" dateLabel="Sat Dec 5" steps={[]} songs={bare} bandId="b1" live={live()} regia={regia()} onClose={vi.fn()} />);
    const names = () => within(within(layer()).getByRole('tablist', { name: 'Song view' })).getAllByRole('tab').map((t) => t.textContent);
    // Harbor Lights has lyrics with chords: every view.
    expect(names()).toEqual(['Lyrics', 'Lyrics & chords', 'Chord chart']);
    // Coney Island Nights has words only: the chord views stay, greyed out.
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Coney Island Nights' }));
    expect(names()).toEqual(['Lyrics', 'Lyrics & chords', 'Chord chart']);
    expect(within(layer()).getByRole('tab', { name: 'Lyrics & chords' })).toBeDisabled();
    expect(within(layer()).getByRole('tab', { name: 'Lyrics' })).toHaveAttribute('aria-selected', 'true');
    // White, as in Live's Options: the lime is Play's only.
    expect(within(layer()).getByRole('tab', { name: 'Lyrics' })).toHaveClass('bg-surface-inverse');
    // A song with nothing written yet still shows where the views are.
    fireEvent.click(within(layer()).getByRole('button', { name: 'Cue Atlantic Avenue' }));
    expect(names()).toEqual(['Lyrics', 'Lyrics & chords', 'Chord chart']);
  });

  it("a row tag sits under the title, so the title keeps the row's full width", () => {
    render(stage(regia()));
    const row = within(layer()).getByRole('button', { name: 'Cue Low Tide in Red Hook' });
    const tag = within(row).getByText('Up next');
    const title = within(row).getByText('Low Tide in Red Hook');
    // Same column as the title, below it.
    expect(tag.closest('[data-regia-row-text]')).toBe(title.closest('[data-regia-row-text]'));
    expect(title.compareDocumentPosition(tag) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.className).not.toMatch(/\btruncate\b/);
  });

  it('on a phone the head is the one of the rest of Live: what it is, the number and the title, two round buttons', () => {
    const w = window.innerWidth;
    window.innerWidth = 390;
    try {
      render(stage(regia()));
      expect(heading()).toHaveClass('uppercase');
      expect(within(layer()).getByText('Stage manager')).toBeTruthy();
      expect(within(layer()).getByText('01/03')).toBeTruthy();
      expect(within(layer()).getByRole('button', { name: 'Back to admin' }).className).toMatch(/w-11/);
      fireEvent.click(within(layer()).getByRole('button', { name: 'Setlist 01/03' }));
      expect(within(layer()).getByRole('dialog', { name: 'Setlist' })).toBeTruthy();
    } finally {
      window.innerWidth = w;
    }
  });

  it('number keys switch the song view (laptops, pedals with keys)', () => {
    render(stage(regia()));
    const tabs = within(layer()).getAllByRole('tab');
    expect(tabs.length).toBeGreaterThan(1);
    const off = tabs.findIndex((t) => t.getAttribute('aria-selected') !== 'true');
    fireEvent.keyDown(window, { key: String(off + 1) });
    expect(within(layer()).getAllByRole('tab')[off]).toHaveAttribute('aria-selected', 'true');
  });
});
