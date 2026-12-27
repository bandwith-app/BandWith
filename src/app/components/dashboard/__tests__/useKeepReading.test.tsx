import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { readFrom, readingAt, useKeepReading } from '../useKeepReading';

/** A box 400 high with ten pieces, `size` px each: its rects follow its scroll. */
const measured = (box: HTMLElement, size: number) => {
  const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON() {} }) as DOMRect;
  box.getBoundingClientRect = () => rect(0, 400);
  box.querySelectorAll('[data-line]').forEach((l, i) => {
    l.getBoundingClientRect = () => rect(i * size - box.scrollTop, size);
  });
};

function Song({ laptop, song = 'one', on = true }: { laptop: boolean; song?: string; on?: boolean }) {
  const flat = useRef<HTMLDivElement>(null);
  const up = useRef<HTMLDivElement>(null);
  useKeepReading(laptop, song, on, () => (laptop ? up.current : flat.current));
  const lines = Array.from({ length: 10 }, (_, i) => <p key={i} data-line={`0:${i}`} />);
  return (
    <>
      <div ref={flat} data-testid="flat">{lines}</div>
      {/* Both there, so the test can measure them before the pose changes. */}
      <div ref={up} data-testid="up">{lines}</div>
    </>
  );
}

const boxes = () => ['flat', 'up'].map((id) => document.querySelector(`[data-testid="${id}"]`) as HTMLElement);
const scrollTo = (box: HTMLElement, top: number) => {
  box.scrollTop = top;
  fireEvent.scroll(box);
};

describe('the line being read stays when the Duo opens flat or folds', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('from the upright half to flat, and back', () => {
    const { rerender } = render(<Song laptop />);
    const [flat, up] = boxes();
    measured(flat, 60);
    measured(up, 100);
    // Line 7 at the top, a quarter of it gone.
    scrollTo(up, 725);
    rerender(<Song laptop={false} />);
    expect(flat.scrollTop).toBe(7 * 60 + 15);
    act(() => void vi.advanceTimersByTime(1000));
    scrollTo(flat, 3 * 60);
    rerender(<Song laptop />);
    expect(up.scrollTop).toBe(300);
  });

  it('pages that take their size later are put back again, until a finger is on the song', () => {
    const { rerender } = render(<Song laptop />);
    const [flat, up] = boxes();
    measured(flat, 10);
    measured(up, 100);
    scrollTo(up, 500);
    rerender(<Song laptop={false} />);
    expect(flat.scrollTop).toBe(50);
    measured(flat, 200);
    act(() => void vi.advanceTimersByTime(130));
    expect(flat.scrollTop).toBe(1000);
    fireEvent.pointerDown(flat);
    flat.scrollTop = 0;
    act(() => void vi.advanceTimersByTime(1000));
    expect(flat.scrollTop).toBe(0);
  });

  it('another song starts at its top, and nothing moves while the band plays', () => {
    const { rerender } = render(<Song laptop />);
    const [flat, up] = boxes();
    measured(flat, 60);
    measured(up, 100);
    scrollTo(up, 500);
    rerender(<Song laptop={false} song="two" />);
    act(() => void vi.advanceTimersByTime(1000));
    expect(flat.scrollTop).toBe(0);
    rerender(<Song laptop on={false} song="two" />);
    up.scrollTop = 0;
    rerender(<Song laptop={false} on={false} song="two" />);
    expect(flat.scrollTop).toBe(0);
  });

  it('the band stops in the middle: where it stopped is what is kept, not where it was before Play', () => {
    const { rerender } = render(<Song laptop />);
    const [flat, up] = boxes();
    measured(flat, 60);
    measured(up, 100);
    scrollTo(up, 200);
    rerender(<Song laptop on={false} />);
    // The song follows by itself.
    scrollTo(up, 800);
    rerender(<Song laptop />);
    rerender(<Song laptop={false} />);
    expect(flat.scrollTop).toBe(8 * 60);
  });

  it('at the very top: what stands over the first line stays too', () => {
    const { rerender } = render(<Song laptop />);
    const [flat, up] = boxes();
    measured(flat, 60);
    measured(up, 100);
    scrollTo(up, 300);
    scrollTo(up, 0);
    // The key and the section's name are over line 1: at the top of this box it starts at 80.
    flat.querySelectorAll('[data-line]').forEach((l, i) => {
      l.getBoundingClientRect = () => ({ top: 80 + i * 60 - flat.scrollTop, bottom: 140 + i * 60 - flat.scrollTop, height: 60 }) as DOMRect;
    });
    flat.scrollTop = 240;
    rerender(<Song laptop={false} />);
    expect(flat.scrollTop).toBe(0);
  });

  it('a box with nothing of the song in it says nothing', () => {
    const box = document.createElement('div');
    expect(readingAt(box)).toBeNull();
    expect(() => readFrom(box, { piece: 3, gone: 0 })).not.toThrow();
  });
});
