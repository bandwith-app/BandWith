import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';
import { STAGE_FULL_ATTR } from '@/lib/stageChrome';

// Live v2 opens on the song; without v2 the Setlist tabs do.
const openSong = () => {
  const tabs = screen.queryByRole('tablist', { name: 'Setlist' });
  if (tabs) fireEvent.click(within(tabs).getAllByRole('tab')[1]);
};

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute(STAGE_FULL_ATTR);
  localStorage.setItem('bw-song-view', 'lyrics');
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Harbor Lights', lyrics: 'Down by the Hudson' },
  { id: 'r2', songId: 's2', title: 'Superstition', lyrics: 'Neon on the corner' },
  { id: 'r3', songId: 's3', title: 'Valerie', lyrics: 'Rain on the rooftop' },
];

const live = (over: Partial<StageLiveControls> = {}): StageLiveControls => ({
  v2: true,
  index: 0,
  select: vi.fn(),
  go: vi.fn(),
  following: true,
  setFollowing: vi.fn(),
  leaderSeen: true,
  connected: true,
  isLeader: false,
  canReorder: false,
  move: vi.fn(),
  saveState: 'idle',
  skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  ...over,
});

const stage = (l: StageLiveControls) => {
  render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
  openSong();
};

const body = () => document.querySelector('[data-stage-song-body]') as HTMLElement;
const swipeLeft = (el: HTMLElement, { from = 300, to = 150, dy = 0 } = {}) => {
  fireEvent.pointerDown(el, { pointerId: 1, pointerType: 'touch', clientX: from, clientY: 400 });
  fireEvent.pointerUp(el, { pointerId: 1, pointerType: 'touch', clientX: to, clientY: 400 + dy });
};

describe('Stage mode, live v2: swipe and pedals (plan L6)', () => {
  it('sideways is the app’s, not the browser’s scroll: Android ended every swipe with a pointercancel', () => {
    stage(live());
    expect(body().style.touchAction).toBe('pan-y');
  });
  it('a member’s clear swipe on the song steps it (a peek, L1)', () => {
    const l = live();
    stage(l);
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledWith(1);
    // Too steep: scrolling, not a swipe.
    swipeLeft(body(), { dy: 200 });
    expect(l.go).toHaveBeenCalledTimes(1);
    // No Undo for a member: it's their own peek.
    expect(document.querySelector('[data-swipe-undo]')).toBeNull();
  });

  it('what is wider than the screen, a control and the screen’s edge keep the finger', () => {
    const l = live();
    stage(l);
    const inside = (html: string) => {
      const d = document.createElement('div');
      d.innerHTML = html;
      body().appendChild(d);
      return d.querySelector<HTMLElement>('i, button')!;
    };
    const wide = inside('<div style="overflow-x: auto"><i>Bar</i></div>');
    Object.defineProperties(wide.parentElement!, { scrollWidth: { value: 900 }, clientWidth: { value: 340 } });
    swipeLeft(wide);
    // At its end too: nobody can tell an end from a middle with the band playing.
    wide.parentElement!.scrollLeft = 560;
    swipeLeft(wide);
    swipeLeft(inside('<button type="button">Who sings what</button>'));
    swipeLeft(body(), { from: 10, to: 200 });
    swipeLeft(body(), { from: window.innerWidth - 10, to: 200 });
    expect(l.go).not.toHaveBeenCalled();
    swipeLeft(inside('<button type="button" data-chord="Am"><i>Am</i></button>'));
    expect(l.go).toHaveBeenCalledTimes(1);
  });

  it('the leader’s swipe moves the band, with an Undo back to the song before', () => {
    const l = live({ isLeader: true, canReorder: true });
    stage(l);
    swipeLeft(body());
    expect(l.go).toHaveBeenCalledWith(1);
    // The band moved (the controls now say song 2).
    cleanup();
    const go = vi.fn();
    const moved = live({ isLeader: true, canReorder: true, go });
    const view = render(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={moved} onClose={vi.fn()} />);
    openSong();
    swipeLeft(body());
    view.rerender(<StageMode title="Friday at the Bowery" dateLabel="Fri 27 Nov" steps={[]} songs={songs} live={{ ...moved, index: 1 }} onClose={vi.fn()} />);
    const undo = screen.getByRole('button', { name: /^Moved the band to .+ · Undo$/ });
    fireEvent.click(undo);
    expect(moved.select).toHaveBeenCalledWith(0);
    expect(screen.queryByRole('button', { name: /^Moved the band to/ })).toBeNull();
  });

  it('a swipe skips struck songs, like Next', () => {
    const l = live({ isLeader: true, canReorder: true, skipped: new Set(['r2']) });
    const view = render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
    openSong();
    swipeLeft(body());
    view.rerender(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={{ ...l, index: 2 }} onClose={vi.fn()} />);
    expect(screen.getByRole('button', { name: /^Moved the band to .+ · Undo$/ })).toBeTruthy();
  });

  it('pedals step the song in every view, also the setlist; not while typing', () => {
    const l = live();
    render(<StageMode title="Gig" dateLabel="Fri" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(l.go).toHaveBeenCalledWith(1);
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    expect(l.go).toHaveBeenCalledTimes(1); // index 0: nothing before
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'ArrowRight' });
    expect(l.go).toHaveBeenCalledTimes(1);
    input.remove();
  });

  it('off (live_v2 false): no swipe, no pedals here', () => {
    const l = live({ v2: false });
    stage(l);
    swipeLeft(body());
    fireEvent.keyDown(window, { key: 'PageDown' });
    expect(l.go).not.toHaveBeenCalled();
  });
});
