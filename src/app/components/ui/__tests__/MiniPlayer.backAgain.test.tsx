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
/** The copy of the player on screen: another number is another element, as when it comes back after its exit. */
let copy = 1;
vi.mock('motion/react', async (original) => ({
  ...(await original<typeof import('motion/react')>()),
  AnimatePresence: ({ children }: { children: React.ReactNode }) => <React.Fragment key={copy}>{children}</React.Fragment>,
}));

import { MiniPlayer } from '../MiniPlayer';

const root = document.documentElement;
const clearance = () => root.style.getPropertyValue('--bw-mini-player-clear');
const offsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')!;
let watched: { el: Element; look: () => void }[] = [];

beforeEach(() => {
  watched = [];
  copy = 1;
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
      return this.isConnected && this.classList.contains('bw-mini-player') ? 735 : 0;
    },
  });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 915 });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', offsetTop);
});

describe('the small player back just as it had left', () => {
  it('the page follows the one on screen, not the one gone', () => {
    const view = render(<MiniPlayer />);
    expect(clearance()).toBe('192px');
    const old = document.querySelector('.bw-mini-player')!;

    copy = 2;
    state = { ...state, position: 1 };
    view.rerender(<MiniPlayer />);
    expect(old.isConnected).toBe(false);
    // The browser says the size of what it watches changed: the old one, taken away, is now 0 by 0.
    act(() => [...watched].forEach((w) => w.look()));

    expect(clearance()).toBe('192px');
    expect(watched.map((w) => w.el)).toEqual([document.querySelector('.bw-mini-player')]);
  });
});
