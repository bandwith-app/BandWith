/**
 * A panel that opens in the page is brought into view once, when it has
 * really stopped moving. On a slow device its opening animation can start
 * late: measured while it still slides (8 pt higher), the page stopped a few
 * points short and the panel's top stayed off its place (seen in CI on a
 * phone on its side, PR #493).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { useRevealOnOpen } from '../useRevealOnOpen';

function Page({ open }: { open: boolean }) {
  const ref = useRevealOnOpen<HTMLDivElement>(open);
  return (
    <div data-testid="scroller" style={{ overflowY: 'auto' }}>
      <div data-testid="wrap">{open && <div ref={ref} data-testid="panel" />}</div>
    </div>
  );
}

const rect = (top: number, height: number) => ({ top, bottom: top + height, height, left: 0, right: 300, width: 300, x: 0, y: top, toJSON: () => ({}) });

/** A 400 pt scroller with a panel in it; `at(ms)` says where the panel is at each moment. */
function mount(at: (ms: number) => { top: number; height: number; shown?: number }) {
  const view = render(<Page open />);
  const scroller = view.getByTestId('scroller');
  const wrap = view.getByTestId('wrap');
  const panel = view.getByTestId('panel');
  Object.defineProperty(scroller, 'scrollHeight', { value: 2000 });
  Object.defineProperty(scroller, 'clientHeight', { value: 400 });
  scroller.getBoundingClientRect = () => rect(0, 400);
  const scrollBy = vi.fn();
  scroller.scrollBy = scrollBy as unknown as typeof scroller.scrollBy;
  panel.getBoundingClientRect = () => {
    const p = at(performance.now());
    return rect(p.top, p.height);
  };
  // The wrapper clips the panel while its height opens (`shown`), then holds all of it.
  wrap.getBoundingClientRect = () => {
    const p = at(performance.now());
    return rect(p.top, p.shown ?? p.height);
  };
  return { view, scrollBy };
}

describe('useRevealOnOpen', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('measures the panel where it ends, not while it still slides in', () => {
    // A slow start: the panel is still 8 pt up and half open when the usual 260 ms have passed.
    const { scrollBy } = mount((ms) => (ms < 420 ? { top: 492, height: 600, shown: 300 } : { top: 500, height: 600 }));
    vi.advanceTimersByTime(300);
    expect(scrollBy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(700);
    // Taller than the room: it shows from its top, 8 pt under the scroller's top.
    expect(scrollBy).toHaveBeenCalledTimes(1);
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 492 }));
  });

  it('a panel already in place is brought into view right after its opening time', () => {
    const { scrollBy } = mount(() => ({ top: 300, height: 300 }));
    vi.advanceTimersByTime(259);
    expect(scrollBy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    // Its end rests 16 pt above the scroller's end.
    expect(scrollBy).toHaveBeenCalledWith(expect.objectContaining({ top: 216 }));
  });

  it('a panel that never rests is still brought into view, once', () => {
    const { scrollBy } = mount((ms) => ({ top: 300 + (Math.floor(ms / 16) % 2), height: 300 }));
    vi.advanceTimersByTime(1000);
    expect(scrollBy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1200);
    expect(scrollBy).toHaveBeenCalledTimes(1);
  });

  it('closing the panel while it opens calls the scroll off', () => {
    const { view, scrollBy } = mount((ms) => (ms < 420 ? { top: 492, height: 600, shown: 300 } : { top: 500, height: 600 }));
    vi.advanceTimersByTime(300);
    view.rerender(<Page open={false} />);
    vi.advanceTimersByTime(2000);
    expect(scrollBy).not.toHaveBeenCalled();
  });
});
