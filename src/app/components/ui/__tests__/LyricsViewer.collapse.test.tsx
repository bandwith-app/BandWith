/**
 * Partner feedback 12-02 (#4): the lyrics & chords reader's top area (title,
 * buttons, views, key, My notes) took about 30% of the phone's height while
 * playing. Scrolling the song down folds it to one line; scrolling up, the
 * top of the song or a tap on the bar brings it back. Laptop pose keeps it
 * open (the controls are on the Deck there).
 *
 * Why it escaped: no test rendered the reader at all; device checks looked
 * at the first screen of a song, not at it scrolled while playing.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), maybeSingle: vi.fn(async () => ({ data: null })) })) } }));
const posture = vi.hoisted(() => ({ value: 'closed' }));
vi.mock('@/lib/posture', async (orig) => ({
  ...(await orig<typeof import('@/lib/posture')>()),
  usePosture: () => ({ posture: posture.value, detected: posture.value !== 'closed' }),
}));

import { LyricsViewer } from '../LyricsViewer';
import { closeLyrics, openLyrics } from '@/lib/lyrics';
import { nextCollapsed } from '@/lib/collapsingHeader';

afterEach(() => {
  act(() => closeLyrics());
  cleanup();
  posture.value = 'closed';
});

const LYRICS = Array.from({ length: 60 }, (_, i) => `[C]Line ${i + 1} of the song`).join('\n');

const scrollTo = (el: HTMLElement, top: number) => {
  act(() => {
    el.scrollTop = top;
    fireEvent.scroll(el);
  });
};

/** jsdom has no layout: the scroll range and the folding area's height are set by hand. */
const size = (el: HTMLElement, props: Record<string, number>) => {
  for (const [k, v] of Object.entries(props)) Object.defineProperty(el, k, { configurable: true, get: () => v });
};

const openSong = (range = { scrollHeight: 3000, clientHeight: 600 }) => {
  render(<LyricsViewer />);
  act(() => openLyrics({ title: 'Are You Gonna Be My Girl', artist: 'Jet', lyrics: LYRICS }));
  const header = screen.getByTestId('reader-header');
  const more = screen.getByTestId('reader-more');
  const body = document.querySelector('.bw-reader-body') as HTMLElement;
  size(body, range);
  size(more, { offsetHeight: 110 });
  return { header, more, body };
};

describe('lyrics reader header while playing', () => {
  it('scrolling down folds it to one line; the views and key leave the tab order', () => {
    const { header, more, body } = openSong();
    expect(header.hasAttribute('data-collapsed')).toBe(false);
    scrollTo(body, 30);
    scrollTo(body, 240);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    expect(more.getAttribute('inert')).toBe('');
    expect(more.getAttribute('aria-hidden')).toBe('true');
    expect(more.className).toContain('grid-rows-[0fr]');
    // The live essentials stay: text size and close.
    expect(screen.getByRole('button', { name: 'Bigger text' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Smaller text' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Close/ })).toBeTruthy();
  });

  it('scrolling up brings it back', () => {
    const { header, body } = openSong();
    scrollTo(body, 30);
    scrollTo(body, 400);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    scrollTo(body, 360);
    expect(header.hasAttribute('data-collapsed')).toBe(false);
  });

  it('a tap on the folded bar (or Show controls) brings it back', () => {
    const { header, body } = openSong();
    scrollTo(body, 30);
    scrollTo(body, 400);
    fireEvent.click(screen.getByRole('button', { name: 'Show controls · Are You Gonna Be My Girl' }));
    expect(header.hasAttribute('data-collapsed')).toBe(false);
    scrollTo(body, 700);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show controls' }));
    expect(header.hasAttribute('data-collapsed')).toBe(false);
  });

  it('a song just longer than the screen does not flicker: the scroll pulled back by the fold is not a scroll up', () => {
    // Found on the Android emulator: 152 px to scroll, the fold frees 110 px,
    // so the browser pulls the scroll back to the new end and the header
    // opened again, folded again, and so on.
    const { header, body } = openSong({ scrollHeight: 800, clientHeight: 648 });
    scrollTo(body, 30);
    scrollTo(body, 150);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    // Folded: the box is 110 px taller, the end of the song is at 42.
    size(body, { scrollHeight: 800, clientHeight: 758 });
    scrollTo(body, 42);
    expect(header.hasAttribute('data-collapsed')).toBe(true);
    // A real scroll up from there still brings the header back.
    scrollTo(body, 20);
    expect(header.hasAttribute('data-collapsed')).toBe(false);
  });

  it('a song that fits once folded never folds (nothing to gain, it would only jump)', () => {
    const { header, body } = openSong({ scrollHeight: 700, clientHeight: 620 });
    scrollTo(body, 10);
    scrollTo(body, 80);
    expect(header.hasAttribute('data-collapsed')).toBe(false);
  });

  it('Laptop pose keeps the controls open (they are on the Deck)', () => {
    posture.value = 'tabletop';
    const { header, body } = openSong();
    scrollTo(body, 30);
    scrollTo(body, 400);
    expect(header.hasAttribute('data-collapsed')).toBe(false);
  });
});

describe('nextCollapsed', () => {
  it('folds only past the first lines, ignores jitter, opens at the top', () => {
    expect(nextCollapsed(false, 40, 10)).toBe(false);
    expect(nextCollapsed(false, 120, 60)).toBe(true);
    expect(nextCollapsed(true, 122, 120)).toBe(true);
    expect(nextCollapsed(true, 100, 120)).toBe(false);
    expect(nextCollapsed(true, 0, 3)).toBe(false);
  });
});
