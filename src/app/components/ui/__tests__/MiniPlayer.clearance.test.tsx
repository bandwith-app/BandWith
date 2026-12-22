import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import type { PlayerState } from '@/lib/audioPlayer';

// Release gate 2: the mini player covered the last Contracts card. While it is up it
// tells the page how much of the bottom edge it takes (--bw-mini-player-clear), and
// hub pages keep their list and primary above it (styles/index.css). On the Duo, closing
// it into landscape moved the player without resizing it, after the window's resize: the
// value stayed at 0px and the player covered the card again.

const state: PlayerState = {
  track: { id: 's1', title: 'Paper Boats' },
  status: 'paused',
  position: 0,
  duration: 200,
  error: null,
  sourceUrl: null,
};
vi.mock('@/lib/audioPlayer', () => ({
  usePlayer: () => state,
  seekTo: vi.fn(),
  stopPlayer: vi.fn(),
  rewindPlayer: vi.fn(),
  togglePlay: vi.fn(),
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn() }));
vi.mock('@/lib/lyrics', () => ({ openLyrics: vi.fn(), useLyricsDoc: () => null }));

import { MiniPlayer } from '../MiniPlayer';

const root = document.documentElement;
const clearance = () => root.style.getPropertyValue('--bw-mini-player-clear');
let top = 0;
const offsetTop = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetTop')!;

afterEach(() => {
  cleanup();
  Object.defineProperty(HTMLElement.prototype, 'offsetTop', offsetTop);
  root.removeAttribute('data-bw-posture');
});

describe('MiniPlayer clearance', () => {
  it('publishes the bottom edge it takes while up, and nothing once gone', () => {
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('bw-mini-player') ? top : 0;
      },
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 951 });
    top = 705;
    const { unmount } = render(<MiniPlayer />);
    expect(root.hasAttribute('data-bw-mini-player')).toBe(true);
    // 951 - 705 + a 12 px gap.
    expect(clearance()).toBe('258px');
    unmount();
    expect(root.hasAttribute('data-bw-mini-player')).toBe(false);
    expect(clearance()).toBe('');
  });

  it('follows a posture change that moves it without a resize of its own (Duo closed into landscape)', async () => {
    Object.defineProperty(HTMLElement.prototype, 'offsetTop', {
      configurable: true,
      get(this: HTMLElement) {
        return this.classList.contains('bw-mini-player') ? top : 0;
      },
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 951 });
    top = 705;
    render(<MiniPlayer />);
    expect(clearance()).toBe('258px');
    // The window shrinks first (the player hasn't moved yet: its posture rules are still the old ones)…
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 466 });
    top = 900;
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    // …then <html> learns the posture and the player settles where it belongs.
    top = 220;
    await act(async () => {
      root.setAttribute('data-bw-posture', 'closed');
      await Promise.resolve();
    });
    expect(clearance()).toBe('258px');
  });
});
