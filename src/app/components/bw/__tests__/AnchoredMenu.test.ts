/**
 * Release gate 12-03 (D2): the "…" menu of the last card in Contracts & docs
 * opened upward and its first items sat under the page title. The menu now
 * lives on <body>; these are the rules that keep it on screen.
 */
import { describe, it, expect } from 'vitest';
import { placeMenu, menuArea } from '../AnchoredMenu';

const PIXEL = { w: 412, h: 815 };
const screen = { top: 24, bottom: PIXEL.h };

describe('placeMenu', () => {
  it('opens under its button when it fits', () => {
    const p = placeMenu({ top: 100, bottom: 144, right: 400 }, 316, PIXEL.w, screen);
    expect(p).toMatchObject({ top: 148, right: 12, up: false });
  });

  it('near the bottom it opens upward, entirely below the top inset', () => {
    // The rider card's "…" on the emulator (412×815): 316 px of menu.
    const p = placeMenu({ top: 480, bottom: 524, right: 400 }, 316, PIXEL.w, screen);
    expect(p.up).toBe(true);
    expect(p.top).toBe(480 - 4 - 316);
    expect(p.top).toBeGreaterThanOrEqual(screen.top + 8);
  });

  it('fits on neither side: starts below the top inset and scrolls', () => {
    const p = placeMenu({ top: 300, bottom: 344, right: 400 }, 900, PIXEL.w, screen);
    expect(p.top).toBe(screen.top + 8);
    expect(p.maxHeight).toBe(PIXEL.h - 8 - (screen.top + 8));
  });
});

describe('menuArea', () => {
  it('is the screen inside its safe insets', () => {
    expect(menuArea({ top: 100, bottom: 144 }, 815, 24, 16, null)).toEqual({ top: 24, bottom: 799 });
  });

  it('in Laptop pose is the half of the button, never across the fold', () => {
    const bands = { displayH: 453, deckTop: 497, deckH: 454 };
    expect(menuArea({ top: 400, bottom: 444 }, 951, 0, 0, bands)).toEqual({ top: 0, bottom: 453 });
    expect(menuArea({ top: 600, bottom: 644 }, 951, 0, 0, bands)).toEqual({ top: 497, bottom: 951 });
    // A menu from the Display's last row goes up, staying above the fold.
    const p = placeMenu({ top: 400, bottom: 444, right: 640 }, 316, 669, menuArea({ top: 400, bottom: 444 }, 951, 0, 0, bands));
    expect(p.up).toBe(true);
    expect(p.top + 316).toBeLessThanOrEqual(453);
  });
});
