import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within, waitFor } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { RegiaBar, RegiaOptionsEntry, RegiaPinned } from '../StageRegia';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { runGuarded } from '@/lib/unsavedGuard';

/**
 * Block 8, cases 241 and 242 (12-20 feedback): audio never stops by mistake.
 * 241: leaving Live while this device plays the band's audio to the mixer
 * (Exit, Back, Android Back, a menu change) asks first, on the current and
 * the new Live screen. 242: while it plays, Turn off is held, like Stop.
 */

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

// The Regia's own full screen stays off: the admin's Stage with the bar.
beforeEach(() => localStorage.setItem('bw-regia-full-v1', '0'));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Ferry Lights', audio: 'sb://song-files/b/audio/1.mp3' },
  { id: 'r2', songId: 's2', title: 'Valerie', audio: 'sb://song-files/b/audio/2.mp3' },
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
    readiness: { withAudio: 2, ready: 2, missing: 0, noAudio: 0 },
    downloading: null,
    cached: new Set(),
    audio: {
      'sb://song-files/b/audio/1.mp3': { state: 'ready' },
      'sb://song-files/b/audio/2.mp3': { state: 'ready' },
    },
    failed: [],
    retry: vi.fn(),
    nextPlayable: 0,
    checking: false,
    error: null,
   
    output: null,
    outputWarning: null,
    status: 'playing',
    positionMs: 84_000,
    durationMs: 240_000,
    loadedId: 'r1',
    nextIndex: 1,
    play: vi.fn(),
    toggle: vi.fn(),
    stop: vi.fn(),
    playExtra: vi.fn(),
    nowPlaying: null,
    leadAsk: null,
    cancelLeadAsk: vi.fn(),
    ...over,
  }) as StageRegia;

const renderStage = (r: StageRegia, l: StageLiveControls = live(), onClose = vi.fn()) => {
  render(<StageMode title="Ferry Lights night" dateLabel="Sat Dec 26" steps={[]} songs={songs} bandId="b1" live={l} regia={r} onClose={onClose} />);
  return onClose;
};

const ask = () => screen.queryByRole('dialog', { name: 'Stop the band’s audio?' });

describe('241 · leaving Live while the audio plays to the mixer asks first', { timeout: 30_000 }, () => {
  it('Exit Live asks; Stay in Live keeps Live open and the audio on', async () => {
    const r = regia();
    const onClose = renderStage(r);
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    const sheet = ask();
    expect(sheet).not.toBeNull();
    expect(sheet!).toHaveTextContent('It’s playing to the mixer.');
    expect(onClose).not.toHaveBeenCalled();
    // Stay in Live is the first (primary) button; Stop and exit comes second.
    const buttons = within(sheet!).getAllByRole('button').map((b) => b.textContent?.trim());
    expect(buttons.indexOf('Stay')).toBeGreaterThanOrEqual(0);
    expect(buttons.indexOf('Stay')).toBeLessThan(buttons.indexOf('Stop and exit'));
    fireEvent.click(within(sheet!).getByRole('button', { name: 'Stay in Live' }));
    await waitFor(() => expect(ask()).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    expect(r.stop).not.toHaveBeenCalled();
    expect(r.turnOff).not.toHaveBeenCalled();
  });

  it('Stop and exit leaves Live', () => {
    const onClose = renderStage(regia());
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    fireEvent.click(within(ask()!).getByRole('button', { name: 'Stop and exit' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('Back (Escape, Android Back) asks too', () => {
    const onClose = renderStage(regia());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(ask()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('a menu change asks, and goes on only after Stop and exit', () => {
    const onClose = renderStage(regia());
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).not.toHaveBeenCalled();
    expect(ask()).not.toBeNull();
    fireEvent.click(within(ask()!).getByRole('button', { name: 'Stop and exit' }));
    expect(go).toHaveBeenCalledOnce();
    void onClose;
  });

  it('the new Live screen (v2) asks on Back too', () => {
    const onClose = renderStage(regia(), live({ v2: true }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(ask()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('nothing playing (stage manager on, stopped): Exit leaves at once', () => {
    const onClose = renderStage(regia({ status: 'ready', loadedId: null, positionMs: 0 }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Exit Live' })[0]);
    expect(ask()).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('a menu change with nothing playing is not held up', () => {
    renderStage(regia({ status: 'paused' }));
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).toHaveBeenCalledOnce();
  });
});

const bar = (r: StageRegia) =>
  render(<RegiaBar regia={r} songs={songs} currentIndex={0} onFullScreen={vi.fn()} accent="#D5FB46" />);

describe('242 · while playing, Turn off is held (like Stop)', { timeout: 30_000 }, () => {
  it('the bar: "Hold to turn off"; a tap does nothing, a hold turns it off', () => {
    vi.useFakeTimers();
    const r = regia();
    bar(r);
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
    const off = screen.getByRole('button', { name: 'Turn off · Hold to turn off' });
    expect(off).toHaveTextContent('Hold to turn off');
    // (A finger's tap; a click with no press behind it is a screen reader's, and acts.)
    fireEvent.click(off, { detail: 1 });
    expect(r.turnOff).not.toHaveBeenCalled();
    fireEvent.pointerDown(off);
    act(() => {
      vi.advanceTimersByTime(300);
    });
    fireEvent.pointerUp(off);
    expect(r.turnOff).not.toHaveBeenCalled();
    fireEvent.pointerDown(off);
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(r.turnOff).toHaveBeenCalledOnce();
  });

  // The third walk (Dec 28): on a phone it is only an icon, and a tap on it did nothing and said nothing.
  it('a tap while it plays says how, for about two seconds, on the card and on its pinned head', () => {
    vi.useFakeTimers();
    const r = regia();
    bar(r);
    render(<RegiaPinned regia={r} title="Ferry Lights" onShowCard={vi.fn()} onFullScreen={vi.fn()} accent="#D5FB46" />);
    for (const off of screen.getAllByRole('button', { name: 'Turn off · Hold to turn off' })) {
      const told = () => off.querySelector('[data-told]');
      expect(told()).toBeNull();
      fireEvent.pointerDown(off);
      act(() => void vi.advanceTimersByTime(80));
      fireEvent.pointerUp(off);
      expect(told()).toHaveTextContent(/^Hold to turn off$/);
      // The round icon makes room for the words.
      expect(off.className).toMatch(/has-\[\[data-told\]\]:w-auto/);
      // Full screen gives its place meanwhile, or "Audio ready 11/11" took a second line and the card grew.
      const head = off.closest('[data-regia-head]') as HTMLElement;
      expect(within(head).getByRole('button', { name: 'Stage manager full screen' }).className).toMatch(/\[data-told\]\)>&\]:hidden/);
      act(() => void vi.advanceTimersByTime(2_100));
      expect(told()).toBeNull();
    }
    expect(r.turnOff).not.toHaveBeenCalled();
  });

  it('not playing: one tap on Turn off, as before', () => {
    const r = regia({ status: 'ready', loadedId: null, positionMs: 0 });
    bar(r);
    fireEvent.click(screen.getByRole('button', { name: 'Turn off' }));
    expect(r.turnOff).toHaveBeenCalledOnce();
  });

  it('the pinned head and the Live v2 Options entry hold too while playing', () => {
    const r = regia();
    render(
      <>
        <RegiaPinned regia={r} title="Ferry Lights" onShowCard={vi.fn()} onFullScreen={vi.fn()} accent="#D5FB46" />
        <RegiaOptionsEntry regia={r} onFullScreen={vi.fn()} />
      </>,
    );
    const offs = screen.getAllByRole('button', { name: 'Turn off · Hold to turn off' });
    expect(offs).toHaveLength(2);
    offs.forEach((b) => fireEvent.click(b, { detail: 1 }));
    expect(r.turnOff).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Turn off' })).toBeNull();
  });
});
