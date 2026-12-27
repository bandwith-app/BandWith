import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { installTextScale, longestWord, useBarSizes, useTextScale } from '../textScale';
import { installWholeWords } from '../wholeWords';

const ended = vi.hoisted(() => vi.fn());
vi.mock('../wholeWords', () => ({ installWholeWords: vi.fn(() => ended) }));

/** The phone's text size, as the measured word tells it. */
let size = 1;
let watched: (() => void)[] = [];
const resized = () => watched.forEach((tell) => tell());
let stop = () => {};
beforeEach(() => {
  vi.mocked(installWholeWords).mockClear();
  ended.mockClear();
  size = 1;
  watched = [];
  vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { watched.push(cb); } observe() {} unobserve() {} disconnect() {} });
  // It answers in the coming frame (lib/watchSize): here, at once.
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { f(0); return 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => Math.round(20 * size));
});
afterEach(() => {
  stop();
  document.body.removeAttribute('class');
  document.body.removeAttribute('style');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const state = () => [document.body.classList.contains('bw-large-text'), document.body.style.getPropertyValue('--bw-text-scale')];

describe('the phone’s text size', () => {
  it.each([0.85, 1, 1.15])('%s: the page is left as drawn', (s) => {
    size = s;
    stop = installTextScale();
    expect(state()).toEqual([false, '']);
  });

  it('larger from the start, changed while the app is open, then back to normal', () => {
    size = 2;
    stop = installTextScale();
    expect(state()).toEqual([true, '2']);
    size = 1.3;
    resized();
    expect(state()).toEqual([true, '1.3']);
    size = 1;
    resized();
    expect(state()).toEqual([false, '']);
  });

  it('a name in the bar at the top grows less than the page: the bar has the room of the buttons beside it', () => {
    const { result } = renderHook(() => useBarSizes([18, 14]));
    expect(result.current).toEqual([18, 14]);
    size = 2;
    act(() => { stop = installTextScale(); });
    expect(result.current.map((s) => Math.round(s * 2))).toEqual([23, 18]);
    cleanup();
  });

  it('is told as it is, also where the page is left as drawn', () => {
    size = 1.15;
    stop = installTextScale();
    const { result } = renderHook(() => useTextScale());
    expect(result.current).toBe(1.15);
    size = 1.5;
    act(resized);
    expect(result.current).toBe(1.5);
    cleanup();
  });

  it('the measured word is neither seen nor read, and goes away', () => {
    stop = installTextScale();
    const probe = document.body.querySelector<HTMLElement>('span[aria-hidden="true"]')!;
    expect(probe.style.visibility).toBe('hidden');
    stop();
    expect(probe.isConnected).toBe(false);
  });
});

/** A browser's own text setting: the root's size, so the spaces and the buttons round a title, never its words. */
describe('a browser’s larger text', () => {
  const root = document.documentElement;
  afterEach(() => root.removeAttribute('style'));
  const whole = vi.mocked(installWholeWords);

  it('titles keep their words whole, nothing else is laid out again; back to normal, it stops', () => {
    stop = installTextScale();
    expect(whole).not.toHaveBeenCalled();
    root.style.fontSize = '32px';
    resized();
    expect(whole).toHaveBeenCalledExactlyOnceWith(1, { values: false });
    expect(state()).toEqual([false, '']);
    root.style.fontSize = '16px';
    resized();
    expect(ended).toHaveBeenCalledOnce();
  });
});

describe('longestWord', () => {
  it.each([['Weekly rehearsal', 9], ['In-ear mixer', 5], ['Città', 5], ['', 1]])('%s: %i', (text, n) => {
    expect(longestWord(text)).toBe(n);
  });
});
