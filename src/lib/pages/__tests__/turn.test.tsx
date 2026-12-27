import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { turnTo, usePageTurns } from '../turn';
import { usePedals } from '@/app/components/dashboard/useSwipeNav';

describe('where a turn goes', () => {
  // [what, page height, view]
  it.each([['a phone', 552, 520], ['a phone on its side', 1130, 260], ['a tablet', 1100, 960], ['a computer, two pages at once', 700, 1500]])('%s: every line of three pages is seen, and it ends at the end', (_, h, view) => {
    const tops = [0, 1, 2].map((i) => i * (h + 8));
    const end = Math.max(0, 3 * h + 16 - view);
    let at = 0;
    for (let i = 0; i < 40; i++) {
      const to = turnTo(tops, at, view, end, 1);
      if (to === null) break;
      expect(to).toBeGreaterThan(at);
      expect(to - at).toBeLessThanOrEqual(view * 0.9 + 1);
      at = to;
    }
    expect(at).toBe(end);
    for (let i = 0; i < 40; i++) at = turnTo(tops, at, view, end, -1) ?? at;
    expect(at).toBe(0);
  });
  it('a page that fits is turned whole, from its top', () => {
    expect(turnTo([0, 508, 1016], 0, 600, 916, 1)).toBe(508);
    expect(turnTo([0, 508, 1016], 508, 600, 916, 1)).toBe(916);
  });
});

describe('a pedal on the pages', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  const Live: React.FC<{ step: (d: number) => void; lit?: boolean }> = ({ step, lit }) => {
    const root = React.useRef<HTMLDivElement>(null);
    usePedals(true, step);
    usePageTurns(root, true, (el) => el?.closest<HTMLElement>('[data-scroll]') ?? null);
    return (
      <div role="dialog" data-bw-stage>
        <div data-scroll>
          <div ref={root}>
            <i data-page-box />
            {lit && <i data-place="0" data-follow-now="" />}
          </div>
        </div>
        <div role="dialog" aria-label="sheet"><button type="button">Inside</button></div>
      </div>
    );
  };
  const open = (lit?: boolean) => {
    const step = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(900);
    const { container } = render(<Live step={step} lit={lit} />);
    return { step, box: container.querySelector<HTMLElement>('[data-scroll]')!, sheet: container.querySelector('button')! };
  };
  it('turns them first, then goes to the next song; the same way back', () => {
    const { step, box } = open();
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect([box.scrollTop, step.mock.calls.length]).toEqual([400, 0]);
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(step).toHaveBeenLastCalledWith(1);
    fireEvent.keyDown(document.body, { key: 'PageUp' });
    expect([box.scrollTop, step.mock.calls.length]).toEqual([0, 1]);
    fireEvent.keyDown(document.body, { key: 'ArrowLeft' });
    expect(step).toHaveBeenLastCalledWith(-1);
  });
  it('while the music moves the pages, the pedal does what it did', () => {
    const { step, box } = open(true);
    fireEvent.keyDown(document.body, { key: 'PageDown' });
    expect([box.scrollTop, step.mock.calls.length]).toEqual([0, 1]);
  });
  it('in a sheet over them the keys are the sheet’s', () => {
    const { step, box, sheet } = open();
    fireEvent.keyDown(sheet, { key: 'PageDown' });
    expect([box.scrollTop, step.mock.calls.length]).toEqual([0, 0]);
  });
});
