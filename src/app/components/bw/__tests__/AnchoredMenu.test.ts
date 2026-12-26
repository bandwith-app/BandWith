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

  it('from a button on the left it stays whole on the screen (12-26: Calendar\'s "All bands" was cut)', () => {
    const p = placeMenu({ top: 300, bottom: 336, right: 126, left: 16 }, 186, 390, { top: 47, bottom: 844 }, 200);
    // Its left edge is the screen's own margin at least.
    expect(390 - p.right - 200).toBe(8);
  });

  it('near the bottom it opens upward, entirely below the top inset', () => {
    // The rider card's "…" on the emulator (412×815): 316 px of menu.
    const p = placeMenu({ top: 480, bottom: 524, right: 400 }, 316, PIXEL.w, screen);
    expect(p.up).toBe(true);
    expect(p.top).toBe(480 - 4 - 316);
    expect(p.top).toBeGreaterThanOrEqual(screen.top + 8);
  });

  it('fits on neither side and no room beside it: the roomier side, scrolling, never over its button', () => {
    const p = placeMenu({ top: 300, bottom: 344, right: 400, left: 356 }, 900, PIXEL.w, screen, 380);
    expect(p.up).toBe(false);
    expect(p.top).toBe(344 + 4);
    expect(p.maxHeight).toBe(PIXEL.h - 8 - (344 + 4));
  });
});

/** Does a menu placed at `p` (height `h`, width `w`) cover the point at the button's centre? */
const covers = (p: { top: number; right: number; maxHeight: number }, h: number, w: number, vw: number, b: { top: number; bottom: number; left: number; right: number }) => {
  const height = Math.min(h, p.maxHeight);
  const right = vw - p.right;
  const x = (b.left + b.right) / 2;
  const y = (b.top + b.bottom) / 2;
  return x >= right - w && x <= right && y >= p.top && y <= p.top + height;
};

describe('placeMenu never covers its own button (release gate 2)', () => {
  // Duo Laptop pose (669×951): the second Contracts card's "…" on the Deck (497–951), a
  // 316 px menu: no room under it (253 px) nor over it (135 px). It used to rest over the
  // button, and a second tap on "…" landed on one of its items.
  const bands = { displayH: 453, deckTop: 497, deckH: 454 };
  const btn = { top: 644, bottom: 686, left: 607, right: 649 };
  const area = menuArea(btn, 951, 0, 8, bands);

  it('beside it when the menu fits there', () => {
    const p = placeMenu(btn, 316, 669, area, 180);
    expect(covers(p, 316, 180, 669, btn)).toBe(false);
    // On the Deck, whole: no scrolling.
    expect(p.top).toBeGreaterThanOrEqual(area.top + 8);
    expect(p.top + 316).toBeLessThanOrEqual(area.bottom - 8);
    expect(p.maxHeight).toBeGreaterThanOrEqual(316);
  });

  it('too wide to go beside it: under or over it, scrolling', () => {
    const p = placeMenu(btn, 316, 669, area, 640);
    expect(covers(p, 316, 640, 669, btn)).toBe(false);
  });

  it('for every button down a phone screen, the menu never covers it', () => {
    for (let top = 40; top < 760; top += 20) {
      const b = { top, bottom: top + 44, left: 356, right: 400 };
      for (const h of [140, 316, 520, 900]) {
        const p = placeMenu(b, h, PIXEL.w, screen, 200);
        expect(covers(p, h, 200, PIXEL.w, b), `button at ${top}, menu ${h}`).toBe(false);
      }
    }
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
