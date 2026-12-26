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
    height = 330;
    await resized();
    expect(header.className).not.toContain('sticky');
    height = 190;
    await resized();
    expect(header.className).toContain('sticky');
  });
});
