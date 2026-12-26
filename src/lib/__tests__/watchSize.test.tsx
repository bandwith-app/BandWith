/**
 * "ResizeObserver loop completed with undelivered notifications" (run 7: Home, Stage on the Duo laptop,
 * the .lrc import): a watcher that changed a watched size inside the browser's own call. The observer here
 * behaves as the browser's: a size changed while it is telling is left unsaid, and that is the error.
 */
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchSize } from '../watchSize';
import { tryStyles } from '../tryStyles';

type Entry = { target: HTMLElement; contentRect: { width: number; height: number } };
const live = new Set<FakeObserver>();
class FakeObserver {
  told = new Map<HTMLElement, string>();
  constructor(private cb: (e: Entry[]) => void) { live.add(this); }
  observe(el: HTMLElement) { this.told.set(el, 'never'); }
  unobserve(el: HTMLElement) { this.told.delete(el); }
  disconnect() { this.told.clear(); }
  news() { return [...this.told].filter(([el, was]) => was !== `${el.offsetWidth}x${el.offsetHeight}`).map(([el]) => el); }
  tell() {
    const els = this.news();
    for (const el of els) this.told.set(el, `${el.offsetWidth}x${el.offsetHeight}`);
    if (els.length) this.cb(els.map((target) => ({ target, contentRect: { width: target.offsetWidth, height: target.offsetHeight } })));
  }
}
let frames: (() => void)[] = [];
/** One frame of the browser: its callbacks, then the observers. Returns how many sizes were left unsaid. */
const frame = () => {
  const now = frames;
  frames = [];
  act(() => now.forEach((f) => f()));
  for (const o of live) o.tell();
  return [...live].reduce((n, o) => n + o.news().length, 0);
};
const box = (w = 100, h = 20) => {
  const size = { w, h };
  const el = document.createElement('div');
  Object.defineProperty(el, 'offsetWidth', { get: () => size.w });
  Object.defineProperty(el, 'offsetHeight', { get: () => size.h });
  return { el, size };
};

beforeEach(() => {
  frames = [];
  live.clear();
  vi.stubGlobal('ResizeObserver', FakeObserver);
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
});
afterEach(() => {
  cleanup();
  // Nothing waiting is left for the next one.
  live.clear();
  frame();
  vi.unstubAllGlobals();
});

describe('watchSize', () => {
  it('the first reading is at once, and the observer saying the same size again is not news', () => {
    const { el } = box();
    const tell = vi.fn();
    watchSize(el, tell);
    expect(tell).toHaveBeenCalledTimes(1);
    frame();
    frame();
    expect(tell).toHaveBeenCalledTimes(1);
  });

  it('a new size is told in the next frame, once, with nothing left unsaid', () => {
    const { el, size } = box();
    // It answers a width by changing its own height, as a title that takes a smaller size does.
    const tell = vi.fn(() => { size.h = size.w < 80 ? 40 : 20; });
    watchSize(el, tell);
    frame();
    size.w = 60;
    expect(frame(), 'the error is a size left unsaid').toBe(0);
    expect(tell).toHaveBeenCalledTimes(1);
    expect(frame()).toBe(0);
    expect(tell).toHaveBeenCalledTimes(2);
    expect(size.h).toBe(40);
  });

  it('a size that changed between the first reading and the observer is not lost', () => {
    const { el, size } = box();
    const tell = vi.fn();
    watchSize(el, tell);
    size.h = 90;
    frame();
    frame();
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it('several boxes, one telling; stopped, none', () => {
    const [a, b] = [box(), box()];
    const tell = vi.fn();
    const stop = watchSize([a.el, null, b.el], tell);
    frame();
    a.size.w = b.size.w = 50;
    frame();
    frame();
    expect(tell).toHaveBeenCalledTimes(2);
    a.size.w = 40;
    frame();
    stop();
    frame();
    expect(tell).toHaveBeenCalledTimes(2);
  });

  it('what it draws is on the page in that same frame, not one later', () => {
    const { el, size } = box();
    const Shown = () => {
      const [w, setW] = React.useState(0);
      React.useLayoutEffect(() => watchSize(el, () => setW(el.offsetWidth)), []);
      return <p>{w}</p>;
    };
    const { container } = render(<Shown />);
    expect(container.textContent).toBe('100');
    frame();
    size.w = 70;
    frame();
    // Without act: the frame's own callback alone has to have drawn it.
    const now = frames;
    frames = [];
    now.forEach((f) => f());
    expect(container.textContent).toBe('70');
  });

  it('one that fails does not stop the others', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { el, size } = box();
    let bad = false;
    const other = vi.fn();
    watchSize(el, () => { if (bad) throw new Error('no'); });
    watchSize(el, other);
    frame();
    bad = true;
    size.w = 10;
    frame();
    frame();
    expect(other).toHaveBeenCalledTimes(2);
    // Still said, as any error is.
    expect(() => vi.runAllTimers()).toThrow('no');
    vi.useRealTimers();
  });
});

describe('tryStyles', () => {
  // Reduce Motion gives everything a 0.01 ms transition: put back while transitions were on, the size
  // tried last stayed for a frame. A title jumped, and its watcher reported the loop.
  it('the size is back, and taken as such, before transitions are', () => {
    const el = document.createElement('h1');
    el.setAttribute('style', 'font-size: 36px');
    const read: string[] = [];
    const real = window.getComputedStyle;
    vi.stubGlobal('getComputedStyle', (x: Element) => { read.push(x.getAttribute('style') ?? ''); return real(x); });
    tryStyles(el, () => { el.style.fontSize = '44px'; });
    expect(read[read.length - 1]).toMatch(/font-size: 36px.*transition-property: none/);
    expect(el.getAttribute('style')).toBe('font-size: 36px');
  });

  it('no style before, none after', () => {
    const el = document.createElement('h1');
    tryStyles(el, () => { el.style.fontSize = '44px'; });
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('with Reduce Motion the titles that find their size take it at once', async () => {
    // The stylesheet as written (CSS imports are stubbed in the test runner).
    const fs = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync: (p: string, enc: 'utf8') => string };
    const css = readFileSync(`${(globalThis as unknown as { process: { cwd: () => string } }).process.cwd()}/src/styles/index.css`, 'utf8');
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce.slice(0, reduce.indexOf('\n}'))).toMatch(/\[data-fit-tier\][^{]*\[data-word-fit\][^{]*\{\s*transition-property: none !important;/);
  });
});

describe('every watcher of a size goes through watchSize', () => {
  /** These change nothing that is measured, or have to come before their own frame is painted. */
  const OWN: Record<string, string> = {
    'src/lib/watchSize.ts': 'the helper',
    'src/app/views/HomeView.tsx': 'an empty line across the page, watched for its width alone',
    'src/app/components/chat/ChatDetailModal.tsx': 'scrolls',
    'src/app/components/dashboard/GigTabs.tsx': 'scrolls',
    'src/app/components/dashboard/StageFollow.tsx': 'notes that it changed',
    'src/app/components/songs/editor/useBars.tsx': 'scrolls',
    'src/app/components/songs/editor/useWordsBox.tsx': 'scrolls',
    'src/app/components/score/PhraseStaff.tsx': 'tells in the next frame itself',
    'src/app/components/score/ScoreSheet.tsx': 'tells in the next frame itself',
    'src/app/components/ui/MiniPlayerEndSpacer.tsx': 'tells in the next frame itself',
    'src/app/components/ui/OfflineBanner.tsx': 'tells in the next frame itself',
    // Moving to watchSize with their own page's changes: take the line out then.
    'src/app/components/songs/reading/SongReading.tsx': 'soon',
    'src/app/components/songs/reading/SongMenus.tsx': 'soon',
    'src/app/components/songs/reading/useMenuRoom.ts': 'soon',
    'src/app/components/songs/editor/EditorScreen.tsx': 'soon',
    'src/lib/keyboardInsets.ts': 'the keyboard: before that frame is painted, or the page jumps 34 px',
  };
  const src = import.meta.glob<string>(['/src/app/**/*.{ts,tsx}', '/src/lib/**/*.{ts,tsx}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true });
  it('no other file makes its own observer', () => {
    const own = Object.entries(src).filter(([, text]) => /new (window\.)?ResizeObserver\(/.test(text)).map(([path]) => path.slice(1));
    expect(own.filter((f) => !OWN[f])).toEqual([]);
  });
});
