import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScreenHeader } from '../Screen';

/** A pinned header stays pinned only while it leaves the page room (a phone on its side, larger text). */
describe('ScreenHeader, pinned', () => {
  let height = 0;
  // The title watches its own width too.
  let watchers: (() => void)[] = [];
  // Told in the coming frame (lib/watchSize).
  const resized = () => act(async () => {
    watchers.forEach((f) => f());
    await new Promise((r) => requestAnimationFrame(r));
  });
  beforeEach(() => {
    watchers = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(f: () => void) { watchers.push(f); }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => height);
    vi.stubGlobal('innerHeight', 400);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('stays at the top while there is room, and scrolls away once it takes most of the screen', async () => {
    height = 190;
    render(<ScreenHeader sticky title="Gear & inventory" />);
    const header = screen.getByRole('banner');
    expect(header.className).toContain('sticky');
    height = 210;
    await resized();
    expect(header.className).not.toContain('sticky');
    height = 190;
    await resized();
    expect(header.className).toContain('sticky');
  });

  it('collapsing: Back’s row stays, and row and title keep the page’s own width', () => {
    render(<ScreenHeader sticky collapseTitle="To-dos" title="To-dos" onBack={() => {}} className="max-w-2xl mx-auto" />);
    const title = screen.getByRole('heading', { name: 'To-dos' });
    const row = title.closest('header')!.querySelector('.bw-head-row')!;
    expect(row.classList.contains('sticky')).toBe(true);
    expect(row.classList.contains('max-w-2xl')).toBe(true);
    expect(title.parentElement!.classList.contains('max-w-2xl')).toBe(true);
  });

  it('collapsing: the small name is not there at all until the big one has gone under the row', () => {
    let under = 0;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return { bottom: this.tagName === 'H1' ? 100 - under : 60 } as DOMRect;
    });
    height = 30;
    render(<ScreenHeader sticky collapseTitle="Verträge & Docs" title="Verträge & Docs" onBack={() => {}} />);
    const name = document.querySelector('.bw-head-row [aria-hidden].bw-whole-words')!;
    expect(name.textContent).toBe('Verträge & Docs');
    // A long name takes two lines beside Back, never "ROOFTOP SE…" (12-26).
    expect(name.classList.contains('truncate')).toBe(false);
    expect(name.classList.contains('line-clamp-2')).toBe(true);
    expect(name.classList.contains('invisible')).toBe(true);
    under = 80;
    act(() => { window.dispatchEvent(new Event('scroll')); });
    expect(name.classList.contains('invisible')).toBe(false);
  });
});
