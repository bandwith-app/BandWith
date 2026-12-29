/** Duo half folded: the chords of a line were over the fold, and the panel after it hid their words. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { halfLineAtFoot, useWholeLines } from '../wholeLines';
import { PersonalLayerScope } from '@/app/components/songs/PersonalLayer';
import { LyricsText } from '@/app/components/ui/LyricsViewer';

vi.mock('@/lib/services/personalLayer', () => ({
  addPersonalFile: vi.fn(), deletePersonalFile: vi.fn(), deletePersonalNote: vi.fn(), markMyNotesInfoSeen: vi.fn(), myNotesInfoSeen: () => true, savePersonalNote: vi.fn(),
  usePersonalLayer: () => ({ notes: [], files: [] }),
  useShowMyNotes: () => [false, vi.fn()] as const,
}));
vi.mock('@/lib/services/songFiles', () => ({ openSongResource: vi.fn(), SONG_FILE_ACCEPT: '*/*', songFileAccept: () => '*/*', prepareSongFile: vi.fn() }));
vi.mock('@/lib/services/songSuggestions', () => ({ openSuggestChange: vi.fn() }));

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

const ends = (el: HTMLElement) => 450 - (el.hasAttribute('data-half-line') ? parseFloat(el.style.getPropertyValue('--half-line')) : 0);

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
    expect(getByTestId('body').hasAttribute('data-half-line')).toBe(false);
    rerender(<Page />);
    expect(ends(getByTestId('body'))).toBe(436);
    rerender(<Page on={false} />);
    expect(getByTestId('body').hasAttribute('data-half-line')).toBe(false);
  });
});

/** The page as it is drawn: a line of words in its own holder (a long press adds a note), lines 4px apart. */
describe('a row of chords alone, on the song page itself', () => {
  afterEach(() => document.body.replaceChildren());
  const words = '# Intro\n[Am] [G]\nCarry me home\n# Verse\nPaper boats';

  /** The fold at 450; the lines, in order, where `at` puts them. */
  const footWith = (...at: At[]) => {
    const { container } = render(
      <PersonalLayerScope song={{ id: 's1', band_id: 'b1', title: 'Paper Boats', lyrics: words }}>
        <div data-testid="body">
          <LyricsText lyrics={words} size={24} />
        </div>
      </PersonalLayerScope>,
    );
    const body = container.querySelector('[data-testid="body"]')!;
    drawAt(body, [100, 450]);
    const lines = [...body.querySelectorAll('[data-line]')];
    expect(lines).toHaveLength(3);
    expect(lines[0].hasAttribute('data-chord-row')).toBe(true);
    // Words are each in a holder of their own, so the row is not their sibling.
    expect(lines[1].parentElement!.hasAttribute('data-line-hold')).toBe(true);
    expect(lines[1].previousElementSibling).not.toBe(lines[0]);
    lines.forEach((line, i) => [line, ...line.querySelectorAll('*')].forEach((el) => drawAt(el, at[i])));
    // Words with no element of their own are read from a range.
    Range.prototype.getClientRects = function () {
      const line = (this.startContainer as Element).closest?.('[data-line]') ?? this.startContainer.parentElement!.closest('[data-line]')!;
      return [line.getBoundingClientRect()] as unknown as DOMRectList;
    };
    return halfLineAtFoot(body);
  };

  it('goes when its words straddle the fold', () => {
    expect(footWith([420, 440], [444, 470], [500, 520])).toBe(30);
  });
  it('goes when its words start just under the fold', () => {
    expect(footWith([428, 448], [452, 478], [500, 520])).toBe(22);
  });
  it('stays with its words over the fold', () => {
    expect(footWith([398, 418], [422, 448], [500, 520])).toBe(0);
  });
  it('the last of a part waits for nothing of the next part', () => {
    expect(footWith([380, 400], [404, 424], [452, 478])).toBe(0);
  });
});
