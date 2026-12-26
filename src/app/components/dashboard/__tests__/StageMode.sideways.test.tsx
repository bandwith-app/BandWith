/** 2.0: Live on a phone on its side (844x390, 640x360) keeps what it has upright, and gives the room to the music and the setlist. */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { startCountIn } from '@/lib/countIn';
import { songMeter } from '@/lib/meter';
import { StageMode, type StageLiveControls, type StageSong } from '../StageMode';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const was = window.matchMedia;
const size = { w: window.innerWidth, h: window.innerHeight };
/** Only width / height queries: enough for the layout's own. */
const hold = (w: number, h: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: h });
  window.matchMedia = ((query: string) => {
    const ok = [...query.matchAll(/\((min|max)-(width|height): (\d+)px\)/g)].every(([, edge, side, px]) => {
      const now = side === 'width' ? w : h;
      return edge === 'min' ? now >= +px : now <= +px;
    });
    return { matches: /\((min|max)-(width|height)/.test(query) && ok, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} };
  }) as unknown as typeof window.matchMedia;
};
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('bw-song-view', 'chords');
});
afterEach(() => {
  cleanup();
  hold(size.w, size.h);
  window.matchMedia = was;
});

const songs: StageSong[] = [
  { id: 'r1', songId: 's1', title: 'Canal Street', key: 'C', bpm: 120, lyrics: '# Verse\n[C]Walking down to [F]Canal Street' },
  { id: 'r2', songId: 's2', title: 'Harbor Lights', key: 'G', lyrics: '[G]Harbor lights are [D]calling' },
];
const leader = (): StageLiveControls => ({
  v2: true, index: 0, select: vi.fn(), go: vi.fn(), following: true, followMode: 'following', setFollowing: vi.fn(), stayHere: vi.fn(), leaderSeen: true, connected: true,
  isLeader: true, canReorder: true, canStrike: true, toggleSkip: vi.fn(), move: vi.fn(), saveState: 'idle', skipped: new Set(),
  click: { state: null, mine: false, offset: 0, setOn: vi.fn() },
  playhead: { state: null, mine: true, offset: 0, set: vi.fn(), clientId: 'leader-phone' },
});
const open = (onClose = vi.fn()) => {
  render(<StageMode title="Rooftop Session" dateLabel="Nov 16" steps={[]} songs={songs} live={leader()} onClose={onClose} />);
  return onClose;
};
const options = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Options' }));
  return within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: 'Exit Live' });
};

describe('Live on a phone on its side', () => {
  it('Exit Live is under Options beside the song, as it is upright', () => {
    hold(640, 360);
    open();
    const exit = document.querySelector('[data-v2-strip-exit]') as HTMLElement;
    expect(exit.parentElement).toContainElement(document.querySelector('[data-v2-options]') as HTMLElement);
    expect(exit.parentElement!.className).toMatch(/flex-col/);
    expect(exit.className).not.toMatch(/hidden/);
  });

  it('Options: the settings have the room, Exit Live is the last of them; upright it stays pinned', () => {
    hold(844, 390);
    open();
    expect(options().closest('[data-v2-options-sheet]')).not.toBeNull();
    cleanup();
    hold(390, 844);
    open();
    expect(options().closest('[data-v2-options-sheet]')).toBeNull();
  });

  it('the setlist: who leads is one word beside Skip a song, as upright, so it takes no row from the songs', () => {
    hold(844, 390);
    open();
    fireEvent.click(screen.getByRole('button', { name: /Open the setlist$/ }));
    expect(screen.getByRole('button', { name: 'Skip a song' })).toBeInTheDocument();
    expect(screen.queryByText('Leading · the band follows you')).toBeNull();
    expect(screen.getAllByText('Leading').length).toBeGreaterThan(0);
  });

  it('the count lies over the title’s column, never over the words', () => {
    hold(844, 390);
    const rectOf = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return this.matches('[data-v2-strip]') ? new DOMRect(75, 12, 268, 90) : new DOMRect(0, 0, 844, 390);
    };
    try {
      const l = leader();
      l.countIn = { state: startCountIn({ from: 'leader-phone', bpm: 60, bars: 1, songId: 'r1', meter: songMeter({ timeSignature: '4/4' }), now: Date.now() }), mine: true, offset: 0, set: vi.fn() };
      render(<StageMode title="Rooftop Session" dateLabel="Nov 16" steps={[]} songs={songs} live={l} onClose={vi.fn()} />);
      const strip = document.querySelector('.bw-countin') as HTMLElement;
      expect(strip.style.left).toBe('75px');
      expect(strip.style.width).toBe('268px');
      expect(strip).toHaveAttribute('data-beside');
    } finally {
      Element.prototype.getBoundingClientRect = rectOf;
    }
  });
});
