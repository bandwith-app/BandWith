/** The tabs of a narrow column (Members at 1180 px): the fourth was past its end, and a mouse can't push the row. */
import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { SegmentedTabs } from '../SegmentedTabs';

// jsdom has no layout: how wide the words are at each step.
let wide: Record<string, number> = {};
for (const [name, of] of [['clientWidth', () => 300], ['scrollWidth', (el: HTMLElement) => wide[el.dataset.tight ?? 'loose'] ?? 0]] as const)
  Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get(this: HTMLElement) { return of(this); } });
globalThis.ResizeObserver = class {
  constructor(private tell: () => void) {}
  observe() {
    this.tell();
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
const mouse = (on: boolean) => vi.mocked(window.matchMedia).mockImplementation((query: string) => ({ matches: on && query.includes('pointer: fine'), media: query, onchange: null, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }) as unknown as MediaQueryList);
beforeEach(() => {
  mouse(true);
});
afterEach(() => {
  cleanup();
  document.body.classList.remove('bw-large-text');
});

const step = (w: typeof wide) => {
  wide = w;
  render(<SegmentedTabs variant="fit" label="Members" value="a" onChange={() => {}} tabs={[{ value: 'a', label: 'Everyone', count: 8 }, { value: 'b', label: 'Admins', count: 1 }]} />);
  const at = screen.getByRole('tablist').dataset.tight;
  cleanup();
  return at;
};
it('closer, then without the counts, then on two lines: every tab is in sight', () => {
  expect(step({ loose: 280 })).toBeUndefined();
  expect(step({ loose: 340, close: 290 })).toBe('close');
  expect(step({ loose: 400, close: 340, words: 280 })).toBe('words');
  expect(step({ loose: 700, close: 640, words: 480 })).toBe('wrap');
});
it('a finger pushes the row aside: one row beside the gig’s chat, two only with larger text', () => {
  mouse(false);
  const long = { loose: 700, close: 640, words: 480 };
  expect(step(long)).toBe('words');
  document.body.classList.add('bw-large-text');
  expect(step(long)).toBe('wrap');
});
