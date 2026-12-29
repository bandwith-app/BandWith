/** Duo half folded: the chords of a line were over the fold, and the panel after it hid their words. */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { useWholeLines } from '../wholeLines';

/** [top, bottom] of each box, on the page: scrolling moves them all. */
type At = [number, number];
const drawAt = (el: Element, at: At, scroller?: Element) => {
  const rect = () => {
    const y = scroller?.scrollTop ?? 0;
    return { top: at[0] - y, bottom: at[1] - y, height: at[1] - at[0], left: 0, right: 100, width: 100 } as DOMRect;
  };
  el.getBoundingClientRect = rect;
  el.getClientRects = () => [rect()] as unknown as DOMRectList;
};

function Page({ on = true, what = '' }: { on?: boolean; what?: string }) {
  const body = React.useRef<HTMLDivElement | null>(null);
  const set = (el: HTMLDivElement | null) => {
    body.current = el;
    if (!el) return;
    drawAt(el, [100, 450]);
    el.querySelectorAll('[data-at]').forEach((x) => drawAt(x, x.getAttribute('data-at')!.split(',').map(Number) as At, el));
  };
  useWholeLines(body, on, what);
  return (
    <div ref={set} data-testid="body">
      <p data-line="0:0" data-at="380,430"><span data-chord="0" data-at="380,430">F boats</span></p>
      {/* Broken onto two rows; the first one crosses the fold. */}
      <p data-line="0:1" data-at="436,540">
        <span data-chord="0" data-at="436,486">C paper</span>
        <span data-at="456,486">on the water</span>
        <span data-chord="1" data-at="490,540">G home</span>
      </p>
      <p data-line="0:2" data-chord-row="" data-at="550,570"><span data-at="550,570">Am G</span></p>
      <p data-line="0:3" data-at="574,600"><span data-at="574,600">carry me</span></p>
    </div>
  );
}

const ends = (el: HTMLElement) => 450 - Number(/inset\(0 0 (\d+)px 0\)/.exec(el.style.clipPath)?.[1] ?? 0);

describe('the last line over the fold', () => {
  afterEach(() => document.body.replaceChildren());

  it('is there with its words, or not at all; and as the page moves', () => {
    const { getByTestId } = render(<Page />);
    const body = getByTestId('body');
    expect(ends(body)).toBe(436);
    const to = (y: number) => {
      body.scrollTop = y;
      fireEvent.scroll(body);
      return ends(body);
    };
    // The first row whole, the second crossing: only the second waits.
    expect(to(60)).toBe(490 - 60);
    // Everything whole.
    expect(to(100)).toBe(450);
    // A row of chords alone goes with the words under it.
    expect(to(135)).toBe(550 - 135);
  });

  it('only there: open flat, or on a phone, the page is as it was', () => {
    const { getByTestId, rerender } = render(<Page on={false} />);
    expect(getByTestId('body').style.clipPath).toBe('');
    rerender(<Page />);
    expect(ends(getByTestId('body'))).toBe(436);
    rerender(<Page on={false} />);
    expect(getByTestId('body').style.clipPath).toBe('');
  });
});
