import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installWholeWords, ownSizeFirst } from '../wholeWords';

/** jsdom draws nothing: a letter is 0.7 of the size as seen, a word longer than the line goes on on the next one. */
const LINE = 200;
const SCALE = 2;
let line = LINE;
const written = (el: HTMLElement) => parseFloat(el.hasAttribute('data-whole') ? el.style.getPropertyValue('--bw-whole') : el.style.fontSize);
let stop = () => {};
beforeEach(() => {
  line = LINE;
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0));
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(40);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(LINE);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => ({ fontSize: `${written(el as HTMLElement)}px` }) as CSSStyleDeclaration);
  Range.prototype.getClientRects = function (this: Range) {
    const seen = written(this.startContainer.parentElement as HTMLElement) * SCALE;
    const width = this.toString().length * seen * 0.7;
    const rects = width > line ? [{ top: 0, width: line, height: seen }, { top: seen, width: width - line, height: seen }] : [{ top: 0, width, height: seen }];
    return rects as unknown as DOMRectList;
  };
});
afterEach(() => {
  stop();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Range.prototype as Partial<Range>).getClientRects;
});
const title = (text: string, size = 20) => {
  const h = document.createElement('h1');
  h.textContent = text;
  h.style.fontSize = `${size}px`;
  document.body.append(h);
  return h;
};

describe('a title at the phone’s larger text', () => {
  it('a long word makes it smaller, until the word is whole', () => {
    const h = title('Superstition');
    stop = installWholeWords(SCALE);
    expect(written(h)).toBeLessThan(20);
    expect(12 * written(h) * SCALE * 0.7).toBeLessThanOrEqual(LINE);
    // No smaller than it has to be.
    expect(12 * (written(h) / 0.9) * SCALE * 0.7).toBeGreaterThan(LINE);
  });

  it('tabs that make their own room keep their size: one word was half the size of the others', () => {
    const h = title('Superstition');
    const row = document.createElement('div');
    row.setAttribute('data-fits-itself', 'true');
    document.body.append(row);
    row.append(h);
    stop = installWholeWords(SCALE);
    expect(written(h)).toBe(20);
  });

  it('words that fit are left as drawn', () => {
    const h = title('Harbor Lights');
    stop = installWholeWords(SCALE);
    expect(h.hasAttribute('data-whole')).toBe(false);
  });

  // Dec 27: French writes the thousands with a narrow space, and "1 234 567,89 €" was three words.
  it('a sum is one word, whatever stands between its thousands', () => {
    for (const sum of ['1\u202f234\u202f567,89\u00a0€', 'US$\u00a01.234.567,89']) {
      const h = title(sum);
      stop = installWholeWords(SCALE);
      expect(sum.length * written(h) * SCALE * 0.7, sum).toBeLessThanOrEqual(LINE);
      stop();
    }
  });

  it('never too small to read: then the word wraps', () => {
    const h = title('Donaudampfschifffahrtsgesellschaft');
    stop = installWholeWords(SCALE);
    expect(written(h) * SCALE).toBeGreaterThanOrEqual(15);
  });

  it('a box that gets wider gives the title its size back', async () => {
    let resized = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(cb: () => void) { resized = cb; } observe() {} unobserve() {} disconnect() {} });
    const h = title('Superstition');
    stop = installWholeWords(SCALE);
    expect(h.hasAttribute('data-whole')).toBe(true);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(400);
    line = 400;
    resized();
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(false));
  });

  // Dec 27: the contract's title stayed 7 px tall, for good, once its window had been as narrow as a finger for a moment.
  it('made as small as it gets, it is still looked at: with room again it has its size back', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-whole') && written(this) < 8 ? 7 : 40;
    });
    line = 10;
    const h = title('Superstition');
    stop = installWholeWords(SCALE);
    expect(written(h)).toBeLessThan(8);
    line = 400;
    window.dispatchEvent(new Event('resize'));
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(false));
  });

  it('a title that finds its own size measures without ours, then ours is tried again', async () => {
    const h = title('Superstition');
    stop = installWholeWords(SCALE);
    ownSizeFirst(h);
    expect(written(h)).toBe(20);
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(true));
  });

  it('a title that comes later or changes is seen too; at the normal size again nothing is left', async () => {
    stop = installWholeWords(SCALE);
    const h = title('Superstition');
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(true));
    h.textContent = 'Kind of';
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(false));
    h.textContent = 'Superstition';
    await vi.waitFor(() => expect(h.hasAttribute('data-whole')).toBe(true));
    stop();
    expect(h.hasAttribute('data-whole')).toBe(false);
    expect(h.style.getPropertyValue('--bw-whole')).toBe('');
  });
});
