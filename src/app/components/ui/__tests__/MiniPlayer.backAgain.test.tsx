import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { PlayerState } from '@/lib/audioPlayer';

// The lyrics closed just as the small player had finished leaving: AnimatePresence takes the old
// element away and puts a new one in, while the player is up all along. The page kept measuring the
// element that was gone (its offsetTop is 0: "the player takes the whole screen"), so the song's page
// went blank, its bottom bar over Back (GitHub run 51263404996, Android).

let state: PlayerState = { track: { id: 's1', title: 'Paper Boats' }, status: 'playing', position: 0, duration: 200, error: null, sourceUrl: null };
vi.mock('@/lib/audioPlayer', () => ({ usePlayer: () => state, seekTo: vi.fn(), stopPlayer: vi.fn(), rewindPlayer: vi.fn(), togglePlay: vi.fn() }));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn() }));
vi.mock('@/lib/lyrics', () => ({ openLyrics: vi.fn(), useLyricsDoc: () => null }));
/** The copies of the player on the page: another number is another element, as when it comes back after its exit. */
let copies = [1];
vi.mock('motion/react', async (original) => ({
  ...(await original<typeof import('motion/react')>()),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <>{copies.map((n) => <React.Fragment key={n}>{children}</React.Fragment>)}</>,
}));

import { MiniPlayer } from '../MiniPlayer';

const root = document.documentElement;
const clearance = () => root.style.getPropertyValue('--bw-mini-player-clear');
const offsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')!;
let top = 735;
let watched: { el: Element; look: () => void }[] = [];

beforeEach(() => {
  watched = [];
  top = 735;
  copies = [1];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(private look: () => void) {}
      observe(el: Element) {
        watched.push({ el, look: this.look });
      }
      unobserve() {}
      disconnect() {
        watched = watched.filter((w) => w.look !== this.look);
      }
    },
  );
  // As in a browser: an element no longer on the page is at 0.
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
    configurable: true,
    get(this: HTMLElement) {
      return this.isConnected && this.classList.contains('bw-mini-player') ? top : 0;
    },
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 915 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', offsetTop);
});

/** The browser tells them; they answer in the coming frame (lib/watchSize). */
const look = (all: typeof watched) => act(async () => {
  [...all].forEach((w) => w.look());
  await new Promise((r) => requestAnimationFrame(r));
});
const players = () => [...document.querySelectorAll('.bw-mini-player')];
/** The copies on the page change, with the player up all along. */
const change = (view: ReturnType<typeof render>, now: number[]) => {
  copies = now;
  state = { ...state, position: state.position + 1 };
  view.rerender(<MiniPlayer />);
};

describe('the small player back just as it had left', () => {
  it('the page follows the one on screen, not the one gone', async () => {
    const view = render(<MiniPlayer />);
    expect(clearance()).toBe('192px');
    const [old] = players();
    const oldLooks = watched.filter((w) => w.el === old);
    expect(oldLooks).toHaveLength(1);

    change(view, [2]);
    expect(old.isConnected).toBe(false);
    // The browser says the size of what it watches changed: the old one, taken away, is now 0 by 0.
    await look(watched);
    expect(clearance()).toBe('192px');
    expect(watched.map((w) => w.el)).toEqual(players());

    // Said late, about the one gone: never measured.
    await look(oldLooks);
    expect(clearance()).toBe('192px');
    // The new one is followed: an error makes it taller.
    top = 700;
    await look(watched);
    expect(clearance()).toBe('227px');
  });

  it('the old one going after the new one came leaves the new one its room', async () => {
    const view = render(<MiniPlayer />);
    const [old] = players();
    change(view, [1, 2]);
    change(view, [2]);
    expect(old.isConnected).toBe(false);
    expect(players()).toHaveLength(1);
    await look(watched);
    expect(root.hasAttribute('data-bw-mini-player')).toBe(true);
    expect(clearance()).toBe('192px');
    expect(watched.map((w) => w.el)).toEqual(players());
  });

  it('a turn of the screen just after: the new one is measured, and nothing is left once it goes', () => {
    vi.useFakeTimers();
    const view = render(<MiniPlayer />);
    act(() => void window.dispatchEvent(new Event('resize')));
    change(view, [2]);
    act(() => void vi.advanceTimersByTime(400));
    expect(clearance()).toBe('192px');
    change(view, []);
    view.unmount();
    expect(root.hasAttribute('data-bw-mini-player')).toBe(false);
    expect(clearance()).toBe('');
  });
});
