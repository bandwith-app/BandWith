import { act, cleanup, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChartZoom, PinchSize, PinchSizeContext } from '../PinchToRead';
import { useLyricsSize } from '../LyricsViewer';
import { PencilInHand } from '@/lib/songPage/pencilInHand';
import { isPinching } from '@/lib/songPage/usePinch';

const touches = (gap: number) => [{ clientX: 200 - gap / 2, clientY: 200 }, { clientX: 200 + gap / 2, clientY: 200 }];
/** Two fingers from 100 px apart, through these. */
const pinch = (el: Element, ...gaps: number[]) => {
  fireEvent.touchStart(el, { touches: touches(100) });
  gaps.forEach((g) => fireEvent.touchMove(el, { touches: touches(g) }));
  fireEvent.touchEnd(el, { touches: [] });
};
const Words: React.FC<{ late?: boolean; fixed?: number }> = ({ late, fixed }) => {
  const { size } = useLyricsSize();
  return (
    <div data-testid="box">
      <PinchSize size={fixed ?? size} late={late} />
      <p data-line="0">{fixed ?? size}</p>
    </div>
  );
};
const box = () => document.querySelector('[data-testid="box"]')!;
const size = () => Number(box().textContent);

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe('two fingers on the words', () => {
  it('opened: larger letters, the kept size; closed: smaller', () => {
    render(<Words />);
    expect(size()).toBe(24);
    pinch(box(), 110, 130, 160);
    expect(size()).toBe(33);
    pinch(box(), 90, 70);
    expect(size()).toBeLessThan(33);
    expect(Number(localStorage.getItem('bw-lyrics-size'))).toBe(size());
  });
  it('resting or moving together change nothing; one finger is left alone', () => {
    render(<Words />);
    pinch(box(), 104, 97, 105);
    expect(size()).toBe(24);
    expect(fireEvent.touchMove(box(), { touches: [{ clientX: 10, clientY: 10 }] })).toBe(true);
  });
  it('a score takes its size when the fingers are lifted, all the way', () => {
    render(<Words late />);
    fireEvent.touchStart(box(), { touches: touches(100) });
    fireEvent.touchMove(box(), { touches: touches(160) });
    expect(size()).toBe(24);
    expect(isPinching()).toBe(true);
    fireEvent.touchEnd(box(), { touches: [] });
    expect(size()).toBeGreaterThan(28);
    expect(isPinching()).toBe(false);
  });
  it('the song page decides what a size does; a fixed size, or the pencil in hand, stays', () => {
    const step = vi.fn();
    render(<PinchSizeContext.Provider value={step}><Words fixed={99} /></PinchSizeContext.Provider>);
    pinch(box(), 130);
    expect(step).toHaveBeenCalledWith(1);
    cleanup();
    render(<Words fixed={99} />);
    pinch(box(), 130, 160);
    expect(localStorage.length).toBe(0);
    cleanup();
    render(<PencilInHand.Provider value><Words /></PencilInHand.Provider>);
    pinch(box(), 130, 160);
    expect(size()).toBe(24);
  });
});

describe('two fingers on a chart', () => {
  const chart = { sections: [1] };
  const Chart: React.FC<{ of?: unknown }> = ({ of = chart }) => (
    <ChartZoom chart={of}>
      <span data-cell="0">C</span>
    </ChartZoom>
  );
  const side = () => document.querySelector<HTMLElement>('[data-pinch-chart]')!;
  const zoom = () => Number(side().dataset.chartZoom ?? 1);
  it('grows whole, up to three times, and goes back to its width', () => {
    render(<Chart />);
    const cell = document.querySelector('[data-cell]');
    expect(side().style.overflowX).toBe('');
    pinch(side(), 120, 216);
    expect(zoom()).toBeCloseTo(2, 1);
    expect(side().style.overflowX).toBe('auto');
    // The very same drawing: Fit, the pencil and Follow keep what they know of it.
    expect(document.querySelector('[data-cell]')).toBe(cell);
    pinch(side(), 900);
    expect(zoom()).toBe(3);
    pinch(side(), 20);
    expect(zoom()).toBe(1);
    expect(side().style.overflowX).toBe('');
  });
  it('the same song read again stays as it is seen, another one starts at its width', () => {
    const { rerender } = render(<Chart />);
    pinch(side(), 216);
    rerender(<Chart of={{ sections: [1] }} />);
    expect(zoom()).toBeGreaterThan(1);
    rerender(<Chart of={{ sections: [2] }} />);
    expect(zoom()).toBe(1);
  });
  it('the bar being played comes into sight sideways, unless it was moved by hand a moment ago', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    render(<Chart />);
    pinch(side(), 216);
    const scrollTo = vi.fn();
    side().scrollTo = scrollTo as never;
    side().scrollLeft = 0;
    const cell = document.querySelector<HTMLElement>('[data-cell]')!;
    side().getBoundingClientRect = () => new DOMRect(0, 0, 300, 100);
    cell.getBoundingClientRect = () => new DOMRect(500, 0, 90, 40);
    await act(async () => cell.setAttribute('data-follow-now', ''));
    expect(scrollTo).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 5000);
    cell.removeAttribute('data-follow-now');
    await act(async () => cell.setAttribute('data-follow-now', ''));
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ left: 492 }));
    vi.useRealTimers();
  });
});
