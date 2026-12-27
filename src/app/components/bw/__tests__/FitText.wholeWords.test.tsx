import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import { render } from '@testing-library/react';
import { FitText } from '../FitText';

const text = vi.hoisted(() => ({ large: false, scale: 1 }));
vi.mock('@/lib/textScale', () => ({ useLargeText: () => text.large, useTextScale: () => text.scale }));

/**
 * jsdom has no layout: a tiny one for FitText's measuring. A 100 px box; each
 * character is 0.6 em wide. With `overflow-wrap: anywhere` a long word breaks
 * over lines; with `normal` it runs out of the box (scrollWidth > clientWidth).
 */
const BOX = 100;
const measure = (el: HTMLElement) => {
  const size = parseFloat(el.style.fontSize) || 20;
  const words = (el.textContent ?? '').split(/\s+/).filter(Boolean);
  const longest = Math.max(...words.map((w) => w.length * size * 0.6));
  const whole = (el.textContent ?? '').length * size * 0.6;
  const breaksWords = el.style.overflowWrap !== 'normal' && !el.className.includes('[overflow-wrap:normal]');
  return {
    scrollWidth: breaksWords ? BOX : Math.max(BOX, longest),
    lines: Math.max(1, Math.ceil((breaksWords ? whole : Math.max(whole, longest)) / BOX)),
    size,
  };
};
const saved: Record<string, PropertyDescriptor | undefined> = {};
beforeAll(() => {
  for (const k of ['clientWidth', 'scrollWidth', 'scrollHeight']) saved[k] = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k);
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => BOX });
  Object.defineProperty(HTMLElement.prototype, 'scrollWidth', { configurable: true, get(this: HTMLElement) { return measure(this).scrollWidth; } });
  Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get(this: HTMLElement) { const m = measure(this); return m.lines * m.size; } });
});
afterAll(() => {
  for (const [k, d] of Object.entries(saved)) if (d) Object.defineProperty(HTMLElement.prototype, k, d);
});

describe('FitText at the phone’s larger text', () => {
  afterEach(() => { text.large = false; text.scale = 1; });
  // In this layout a written px is a seen one: at 130% the sizes are the enlarged ones, the box is the same.
  const seen = (sizes: number[]) => sizes.map((s) => s * 1.3);

  it('never smaller than at the normal text', () => {
    // SEPTEMBER in 100 px: 16 fits at the normal text; at 130% 26 and 20.8 don't, 13 does and is smaller than 16.
    const normal = render(<FitText text="SEPTEMBER" sizes={[20, 16, 10]} maxLines={2} wholeWords />);
    expect((normal.container.firstElementChild as HTMLElement).style.fontSize).toBe('16px');
    text.large = true;
    text.scale = 1.3;
    const { container } = render(<FitText text="SEPTEMBER" sizes={seen([20, 16, 10])} maxLines={2} wholeWords />);
    expect(parseFloat((container.firstElementChild as HTMLElement).style.fontSize)).toBeCloseTo(16);
  });

  it('nothing is cut: every line of it is there', () => {
    text.large = true;
    text.scale = 2;
    const { container } = render(<FitText text="HUDSON VALLEY WEDDING PARTY" sizes={[20, 16]} maxLines={1} />);
    expect((container.firstElementChild as HTMLElement).style.webkitLineClamp).toBe('');
  });
});

describe('FitText wholeWords (12-14: "SEPTEMBE / R" on the closed Duo)', () => {
  it('steps down until the longest word fits on a line, instead of breaking it', () => {
    // SUPERSTITION: 12 × 0.6 × 20 = 144 px, × 16 = 115 px, × 12 = 86 px in a 100 px box.
    const { container } = render(<FitText text="SUPERSTITION" sizes={[20, 16, 12]} maxLines={2} wholeWords />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.fitTier).toBe('2');
    expect(el.style.fontSize).toBe('12px');
  });

  it('stops at the first step where the word fits, and wraps between words there (no clamp)', () => {
    // SEPTEMBER: 9 × 0.6 × 20 = 108 px, × 16 = 86 px: fits at the middle step.
    const { container } = render(<FitText text="SEPTEMBER" sizes={[20, 16, 12]} maxLines={2} wholeWords />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.fitTier).toBe('1');
    expect(el.className).toContain('[overflow-wrap:normal]');
    expect(el.style.webkitLineClamp).toBe('');
  });

  it('a word wider than the box at the last step: clamped, and only then may it break', () => {
    const { container } = render(<FitText text="SUPERSTITIONS" sizes={[20, 16]} maxLines={2} wholeWords />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.fitTier).toBe('1');
    expect(el.className).toContain('[overflow-wrap:anywhere]');
  });

  it('without it, a word broken over two lines still counts as fitting (the old behaviour, other screens)', () => {
    const { container } = render(<FitText text="SUPERSTITION" sizes={[20, 16, 12]} maxLines={2} />);
    expect((container.firstElementChild as HTMLElement).dataset.fitTier).toBe('0');
  });

  it('a name too long for one line at any size: two smaller lines between its words, not cut (iPad on its side, 2.0)', () => {
    // "VELVET STATIC": 13 × 0.6 × 14 = 109 px on one line; its words fit at 14 on two.
    const { container } = render(<FitText text="VELVET STATIC" sizes={[20, 14]} maxLines={1} thenLines={[{ size: 14, lines: 2 }, { size: 10, lines: 3 }]} />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.dataset.fitTier).toBe('2');
    expect(el.style.fontSize).toBe('14px');
    expect(el.style.webkitLineClamp).toBe('');
    expect(el.className).toContain('[overflow-wrap:normal]');
  });
});

describe('FitText with Reduce Motion', () => {
  it('measures each size itself, not the one before it (index.css gives everything a 0.01 ms transition)', () => {
    // The browser starts a transition at the size it had: read at once, the old one is still there.
    const before = new WeakMap<HTMLElement, string>();
    const get = CSSStyleDeclaration.prototype.getPropertyValue;
    const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollWidth')!;
    Object.defineProperty(HTMLElement.prototype, 'scrollWidth', {
      configurable: true,
      get(this: HTMLElement) {
        const now = get.call(this.style, 'font-size');
        if (this.style.transitionProperty === 'none' || this.style.transition.startsWith('none')) return height.get!.call(this);
        const old = before.get(this) ?? now;
        before.set(this, now);
        this.style.fontSize = old;
        const seen = height.get!.call(this);
        this.style.fontSize = now;
        return seen;
      },
    });
    try {
      const { container } = render(<FitText text="SEPTEMBER" sizes={[20, 16, 12]} maxLines={2} wholeWords />);
      const el = container.firstElementChild as HTMLElement;
      expect(el.dataset.fitTier).toBe('1');
      expect(el.style.transition).toBe('');
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollWidth', height);
    }
  });
});
