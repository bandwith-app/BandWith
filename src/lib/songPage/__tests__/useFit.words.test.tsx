import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { inkOf, useFit } from '../useFit';

/** A page 600 px tall; each line wraps when its letters, at this size, are wider than 360 px. */
const PAGE = 600;
const lineHeight = (chars: number, size: number) => Math.ceil((chars * size * 0.5) / 360) * size * 1.45;
/** The page's own observer (the words have another). */
let seenBody: () => void = () => {};
/** What the words take over what was measured. */
let grown = 0;
let seenWords: () => void = () => {};
let width = 360;
globalThis.ResizeObserver = class {
  constructor(private see: () => void) {}
  observe(el: Element) {
    if (el.hasAttribute('data-page')) seenBody = this.see;
    else seenWords = this.see;
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const Song: React.FC<{ id: string; lines: number[]; own?: number; rest?: boolean; /** Two buttons in the corner, 124 px high from the page's end. */ corner?: { width: number; height: number; under: (is: boolean) => void } }> = ({ id, lines, own = 24, rest = false, corner }) => {
  const body = React.useRef<HTMLDivElement | null>(null);
  const fit = useFit(body, true, `${id}|${own}`, rest, false, { from: own, max: 40 }, corner);
  const size = fit ?? own;
  return (
    <div ref={body} data-page>
      <div data-fit data-size={size}>
        {lines.map((chars, i) => (
          <p key={i} data-line={i} data-chars={chars}>words</p>
        ))}
      </div>
    </div>
  );
};
const height = (el: Element): number => {
  const size = Number(el.closest('[data-size]')?.getAttribute('data-size'));
  return el.hasAttribute('data-chars') ? lineHeight(Number(el.getAttribute('data-chars')), size) : [...el.querySelectorAll('[data-chars]')].reduce((n, l) => n + height(l), 0);
};
beforeEach(() => {
  width = 360;
  grown = 0;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return height(this) + (this.hasAttribute('data-fit') ? grown : 0); });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => PAGE);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (!this.hasAttribute('data-chars')) return { top: 0, left: 0, bottom: height(this) } as DOMRect;
    const all = [...this.parentElement!.children];
    const bottom = all.slice(0, all.indexOf(this) + 1).reduce((n, l) => n + height(l), 0);
    return { top: 0, bottom } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
const size = (c: HTMLElement) => Number(c.querySelector('[data-size]')!.getAttribute('data-size'));

describe('a song’s words, fitted to the page', () => {
  it('a short song gets as large as the page and the limit allow', () => {
    expect(size(render(<Song id="a" lines={[10, 10, 10]} />).container)).toBe(40);
    cleanup();
    // 12 lines: 600 / 12 / 1.45, less the margin.
    expect(size(render(<Song id="b" lines={Array(12).fill(10)} />).container)).toBe(33);
  });
  it('never at a size that breaks a line', () => {
    // 26 letters: whole up to 27 px.
    expect(size(render(<Song id="a" lines={[26, 10, 10]} />).container)).toBe(27);
  });
  it('too long for the page: the reader’s own size, never smaller', () => {
    expect(size(render(<Song id="a" lines={Array(60).fill(10)} />).container)).toBe(24);
    cleanup();
    expect(size(render(<Song id="a" own={33} lines={Array(60).fill(10)} />).container)).toBe(33);
  });
  it('while the song plays the size stays; the next song has its own', () => {
    const { container, rerender } = render(<Song id="a" lines={[10, 10, 10]} />);
    rerender(<Song id="a" lines={[26, 10, 10]} rest />);
    expect(size(container)).toBe(40);
    rerender(<Song id="b" lines={[26, 10, 10]} rest />);
    expect(size(container)).toBe(27);
  });
  it('the words are drawn taller at the very moment the song starts by itself: never left at the size the search starts from', () => {
    let start: () => void = () => {};
    const Starts: React.FC = () => {
      const [rest, setRest] = React.useState(false);
      start = () => setRest(true);
      return <Song id="a" lines={[10, 10, 10]} rest={rest} />;
    };
    const { container } = render(<Starts />);
    const see = seenWords;
    act(() => {
      grown = 10;
      see();
      start();
    });
    expect(size(container)).toBe(40);
  });
  it('the page takes its room at the very moment the song starts by itself: the size is still found', () => {
    let start: () => void = () => {};
    const Starts: React.FC = () => {
      const [rest, setRest] = React.useState(false);
      start = () => setRest(true);
      return <Song id="a" lines={[10, 10, 10]} rest={rest} />;
    };
    const { container } = render(<Starts />);
    const see = seenBody;
    act(() => {
      width = 340;
      see();
      start();
    });
    expect(size(container)).toBe(40);
  });

  describe('two buttons in the corner of the page', () => {
    const under = vi.fn();
    const corner = { width: 72, height: 124, under };
    beforeEach(() => {
      under.mockClear();
      // The letters of a line, as wide as they are at this size, on its last row.
      Range.prototype.getClientRects = function (this: Range) {
        const l = this.startContainer.parentElement!.closest<HTMLElement>('[data-chars]')!;
        const w = Math.min(360, Number(l.getAttribute('data-chars')) * Number(l.closest('[data-size]')!.getAttribute('data-size')) * 0.5);
        return [{ width: w, right: w, bottom: l.getBoundingClientRect().bottom }] as unknown as DOMRectList;
      };
    });
    afterEach(() => {
      delete (Range.prototype as { getClientRects?: unknown }).getClientRects;
    });
    it('what is folded away (the symbols of a chart) is not on the page', () => {
      const { container } = render(<div data-size="20"><p data-chars="4">words</p><details><summary data-chars="6">more</summary><div><p data-chars="30">folded</p></div></details></div>);
      expect(inkOf(container).map((r) => r.right)).toEqual([40, 60]);
      container.querySelector('details')!.open = true;
      expect(inkOf(container)).toHaveLength(3);
    });
    it('short lines beside them: the same size as without', () => {
      expect(size(render(<Song id="a" lines={Array(12).fill(10)} corner={corner} />).container)).toBe(33);
      expect(under).toHaveBeenLastCalledWith(false);
    });
    it('a long last line goes above them, a little smaller', () => {
      const got = size(render(<Song id="b" lines={[...Array(11).fill(10), 20]} own={18} corner={corner} />).container);
      expect(got).toBe(28);
      expect(under).toHaveBeenLastCalledWith(false);
    });
    it('no size does it: whole as before, and it says so', () => {
      expect(size(render(<Song id="c" lines={[...Array(13).fill(10), 26]} own={24} corner={corner} />).container)).toBe(27);
      expect(under).toHaveBeenLastCalledWith(true);
    });
  });
});
