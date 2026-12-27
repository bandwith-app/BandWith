// Someone who asks the phone for larger text never gets smaller words than at 100%: what grew around the
// words took their room, and the size found by fitting went down (Dec 26). The song scrolls instead.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useFit } from '../useFit';

const text = vi.hoisted(() => ({ scale: 1 }));
vi.mock('@/lib/textScale', () => ({ useTextScale: () => text.scale }));

/** Around the words: the page's bars, all words, so they grow by the whole of it. */
type Screen = { w: number; h: number; bars: number };
let at: Screen;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const Song: React.FC<{ lines: number[]; own: number; chart?: boolean }> = ({ lines, own, chart }) => {
  const body = React.useRef<HTMLDivElement | null>(null);
  const fit = useFit(body, true, `song|${own}`, false, false, chart ? undefined : { from: own, max: 40 });
  return (
    <div ref={body} data-page>
      <div data-fit data-size={fit ?? own} data-found={fit != null || undefined}>
        {lines.map((chars, i) => <p key={i} {...(chart ? {} : { 'data-line': i })} data-chars={chars}>words</p>)}
      </div>
    </div>
  );
};
const drawn = (el: Element) => Number(el.closest('[data-size]')!.getAttribute('data-size')) * text.scale;
const height = (el: Element): number =>
  el.hasAttribute('data-chars') ? Math.ceil((Number(el.getAttribute('data-chars')) * drawn(el) * 0.5) / at.w - 1e-6) * drawn(el) * 1.45 : [...el.querySelectorAll('[data-chars]')].reduce((n, l) => n + height(l), 0);
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return height(this); });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => at.h - at.bars * text.scale);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => at.w);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute('data-chars')) return { top: 0, left: 0, bottom: height(this), height: height(this) } as DOMRect;
    const all = [...this.parentElement!.children];
    return { top: 0, bottom: all.slice(0, all.indexOf(this) + 1).reduce((n, l) => n + height(l), 0) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  text.scale = 1;
});
const words = (screen: Screen, scale: number, lines: number[], own = 24, chart = false) => {
  at = screen;
  text.scale = scale;
  vi.stubGlobal('innerHeight', screen.h);
  const el = render(<Song lines={lines} own={own} chart={chart} />).container.querySelector<HTMLElement>('[data-size]')!;
  const px = Number(el.dataset.size) * scale;
  cleanup();
  return px;
};

const SCREENS: Record<string, Screen> = {
  phone: { w: 358, h: 844, bars: 200 },
  'tablet upright': { w: 780, h: 1180, bars: 150 },
  'tablet flat, beside the list': { w: 762, h: 744, bars: 150 },
  'tablet flat, whole': { w: 1100, h: 820, bars: 110 },
  'two screens, open': { w: 660, h: 720, bars: 150 },
  'two screens, as a book': { w: 540, h: 720, bars: 200 },
};
describe.each(Object.entries(SCREENS))('%s', (_, screen) => {
  it.each([1.15, 1.3, 1.5, 2])('text at %s: the words are at least as large as at 100%%', (scale) => {
    for (const own of [18, 24, 33])
      for (const n of [3, 8, 12, 14, 16, 20, 40]) {
        const lines = Array.from({ length: n }, (_x, i) => 14 + (i % 5) * 3);
        expect(words(screen, scale, lines, own), `${n} lines, own size ${own}`).toBeGreaterThanOrEqual(words(screen, 1, lines, own));
        // And never less than the size this person reads at, enlarged.
        expect(words(screen, scale, lines, own)).toBeGreaterThanOrEqual(own * scale - 0.001);
      }
  });
  it.each([1.3, 2])('a chart at %s too', (scale) => {
    for (const n of [4, 10, 16, 20, 30]) expect(words(screen, scale, Array(n).fill(10), 24, true)).toBeGreaterThanOrEqual(words(screen, 1, Array(n).fill(10), 24, true));
  });
});
it('Play opens the page to the whole window: never smaller words than beside the list', () => {
  for (const n of [8, 12, 14, 16]) {
    const lines = Array(n).fill(20);
    expect(words(SCREENS['tablet flat, whole'], 1, lines)).toBeGreaterThanOrEqual(words(SCREENS['tablet flat, beside the list'], 1, lines));
  }
});
