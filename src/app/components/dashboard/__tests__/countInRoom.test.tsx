import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { CountInRoomArea, hideCut, setCountInAhead, setCountInStrip, showCut } from '../countInRoom';

const song = (songId: string, running: boolean, light = true) => (
  <CountInRoomArea songId={songId} running={running} light={light} accent="#fff">
    <p data-line="0:0">First</p>
    <p data-line="0:1">Second</p>
  </CountInRoomArea>
);
const room = (c: HTMLElement) => (c.firstElementChild as HTMLElement).style.paddingTop;
const up = () => act(() => setCountInStrip({ songId: 'a', bottom: 100 }));
const go = () => act(() => setCountInStrip(null));
const stop = () => act(() => setCountInStrip(null, true));

afterEach(() => {
  cleanup();
  setCountInStrip(null);
  setCountInAhead(null);
});

describe('the room under the count-in strip', () => {
  it('Resume (rehearsals): what it goes on from, never the song’s first line', () => {
    const { container } = render(
      <CountInRoomArea songId="a" running light accent="#fff" resumed firstLine={null}>
        <p data-line="0:0">First</p>
      </CountInRoomArea>,
    );
    up();
    expect(container.querySelector('[data-count-first]')).toBeNull();
  });

  it('the song counted in: room from the first count, kept at GO, gone when the song stops', () => {
    const { container, rerender } = render(song('a', false));
    up();
    expect(room(container)).toBe('112px');
    rerender(song('a', true));
    go();
    expect(room(container)).toBe('112px');
    rerender(song('a', false));
    expect(room(container)).toBe('');
  });

  // Review of the draft PR: these jumped back up at GO.
  it.each([
    ['another song (a member on their own)', 'b'],
    ['the song counted in, with follow off', 'a'],
  ])('%s: nothing moves at GO; another song starts at the top', (_, id) => {
    const { container, rerender } = render(song(id, false));
    up();
    expect(room(container)).toBe('112px');
    go();
    expect(room(container)).toBe('112px');
    rerender(song('c', false));
    expect(room(container)).toBe('');
  });

  // 2.0: nothing that starts moves what is being read.
  it('kept before Play too (Live): the words have one place, before the count, during, after GO and after Stop', () => {
    act(() => setCountInAhead(100));
    const { container, rerender } = render(song('a', false));
    const seen = [room(container)];
    const look = () => seen.push(room(container));
    up();
    look();
    rerender(song('a', true));
    go();
    look();
    rerender(song('a', false));
    look();
    up();
    stop();
    look();
    rerender(song('b', false));
    look();
    expect(new Set(seen)).toEqual(new Set(['112px']));
    act(() => setCountInAhead(null));
    expect(room(container)).toBe('');
  });

  it('the strip over the column beside the song: no room, nothing moves', () => {
    const rectOf = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = () => new DOMRect(366, 12, 400, 1000);
    try {
      const { container } = render(song('a', false));
      act(() => setCountInStrip({ songId: 'a', bottom: 100, left: 75, right: 343 }));
      expect(room(container)).toBe('');
      expect(container.querySelector('[data-count-first]')?.textContent).toBe('First');
    } finally {
      Element.prototype.getBoundingClientRect = rectOf;
    }
  });

  it('Stop or Hide before GO: the room goes with the strip', () => {
    const { container } = render(song('a', false));
    up();
    stop();
    expect(room(container)).toBe('');
  });

  it('only the song counted in is lit, and not where the moving highlight is hidden', () => {
    const { container, rerender } = render(song('b', false));
    const lit = () => container.querySelector('[data-count-first]')?.textContent ?? null;
    up();
    expect(lit()).toBeNull();
    rerender(song('a', false, false));
    expect(lit()).toBeNull();
    rerender(song('a', false));
    expect(lit()).toBe('First');
    go();
    expect(lit()).toBeNull();
  });
});

// A phone on its side: rows of buttons above the song left one line on screen, the rest of the column below.
describe('what can be read while the band is counted in', () => {
  const rectOf = Element.prototype.getBoundingClientRect;
  afterEach(() => void (Element.prototype.getBoundingClientRect = rectOf));
  /** A scrolling column 0–390 with the song's lines (60 px each) from `from`. */
  const lay = (from: number) => {
    const { container } = render(
      <div data-testid="col" style={{ overflowY: 'auto' }}>
        <CountInRoomArea songId="a" running={false} light accent="#fff">
          {['First', 'Second', 'Third', 'Fourth'].map((w, i) => <p key={w} data-line={`0:${i}`}>{w}</p>)}
        </CountInRoomArea>
      </div>,
    );
    const col = container.querySelector<HTMLElement>('[data-testid="col"]')!;
    Object.defineProperty(col, 'clientHeight', { value: 390 });
    Object.defineProperty(col, 'scrollHeight', { value: 2000 });
    const lines = Array.from(container.querySelectorAll('[data-line]'));
    Element.prototype.getBoundingClientRect = function (this: Element) {
      if (this === col) return new DOMRect(0, 0, 400, 390);
      const i = lines.indexOf(this);
      return i < 0 ? new DOMRect(0, from - col.scrollTop, 400, 1000) : new DOMRect(0, from + i * 60 - col.scrollTop, 400, 55);
    };
    up();
    return col.scrollTop;
  };

  it('only the first line fits: the song comes up, two more lines are read under it', () => {
    const by = lay(294);
    expect(294 - by, 'the first line is clear of the strip').toBeGreaterThanOrEqual(112);
    expect(294 + 2 * 60 + 55 - by, 'the third line is whole').toBeLessThanOrEqual(390);
  });

  it('they fit already: nothing moves', () => {
    expect(lay(200)).toBe(0);
  });
});

/** A song laid out as [top, bottom] px in a scrolling column 0–`h`; the strip ends at `strip`. */
const placed = (h: number, strip: number, rows: Array<[string, number, number]>) => {
  const rectOf = Element.prototype.getBoundingClientRect;
  const { container } = render(
    <div data-testid="col" style={{ overflowY: 'auto' }}>
      <CountInRoomArea songId="a" running={false} light accent="#fff" firstLine="0:1">
        <section>
          {rows.map(([w], i) => (w.startsWith('#') ? <h3 key={w}>{w}</h3> : <p key={w} data-line={`0:${i}`} data-chord-row={w.startsWith('[') ? '' : undefined}>{w}</p>))}
        </section>
      </CountInRoomArea>
    </div>,
  );
  const col = container.querySelector<HTMLElement>('[data-testid="col"]')!;
  Object.defineProperty(col, 'clientHeight', { value: h });
  Object.defineProperty(col, 'scrollHeight', { value: 2000 });
  const els = Array.from(container.querySelectorAll('section > *'));
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this === col) return new DOMRect(0, 0, 400, h);
    const at = rows[els.indexOf(this)];
    return at ? new DOMRect(0, at[1] - col.scrollTop, 400, at[2] - at[1]) : new DOMRect(0, -col.scrollTop, 400, 1000);
  };
  act(() => setCountInStrip({ songId: 'a', bottom: strip }));
  Element.prototype.getBoundingClientRect = rectOf;
  return (i: number) => ({ top: rows[i][1] - col.scrollTop, bottom: rows[i][2] - col.scrollTop });
};

describe('nothing shows cut over the first line', () => {
  // CI run 5: under the Stage manager card the song has 113 px, its first line rested 7 px under the pinned chord row.
  it('a chord row looping under the lines pins on top: the first line is clear of it', () => {
    const at = placed(113, 0, [['[C] [F] [G]', 200, 220], ['Ferry lights', 224, 259], ['Second', 263, 298], ['Third', 302, 337]]);
    expect(at(1).top).toBeGreaterThanOrEqual(20);
    expect(at(1).bottom).toBeLessThanOrEqual(113);
  });

  it('the section’s name is whole, or out of sight: never across the strip’s foot', () => {
    const tall = placed(390, 100, [['# Verse 1', 400, 416], ['Walking down', 424, 460], ['Second', 464, 500], ['Third', 504, 540]]);
    expect(tall(0).top).toBeGreaterThanOrEqual(100);
    cleanup();
    setCountInStrip(null);
    const short = placed(225, 100, [['# Verse 1', 400, 416], ['Walking down', 424, 460], ['Second', 464, 500], ['Third', 504, 540]]);
    expect(short(0).bottom).toBeLessThanOrEqual(100);
    expect(short(1).top).toBeGreaterThanOrEqual(100);
  });
});

describe('rows the strip would show cut in half', () => {
  const at = (top: number, bottom: number, inner = '', tag = 'div', id = '') => `<${tag} id="${id}" data-at="${top},${bottom}">${inner}</${tag}>`;
  const lay = (html: string) => {
    document.body.innerHTML = `<div data-bw-stage>${html}</div>`;
    document.querySelectorAll<HTMLElement>('[data-at]').forEach((el) => {
      const [top, bottom] = el.dataset.at!.split(',').map(Number);
      el.getBoundingClientRect = () => new DOMRect(0, top, 300, bottom - top);
    });
    hideCut(new DOMRect(0, 0, 300, 100));
    return Array.from(document.querySelectorAll('[data-count-cut]')).map((e) => e.id);
  };
  afterEach(() => void (document.body.innerHTML = ''));

  it('a row across the strip’s foot is hidden whole, and comes back', () => {
    expect(lay(at(80, 130, at(85, 125, 'Mark', 'button', 'mark'), 'div', 'row') + at(140, 180, 'Whole', 'div', 'whole'))).toEqual(['row']);
    showCut();
    expect(document.querySelector('[data-count-cut]')).toBeNull();
  });

  // Review: the whole panel above the song went blank on an iPad held upright.
  it('a panel across the foot keeps its rows that are whole under the strip', () => {
    const panel = at(10, 300, at(20, 60, 'Title', 'p', 'title') + at(70, 130, 'Now', 'p', 'now') + at(140, 160, 'Map', 'p', 'map'), 'section', 'panel');
    expect(lay(panel)).toEqual(['now']);
  });

  // Run 7 (Dec 26), the Duo open: "E♭m · 60 BPM" showed cut in half, for its ♭ alone is drawn lower.
  it('a line of words goes whole, whatever is drawn lower in it', () => {
    const facts = at(85, 115, 'E' + at(100, 112, '♭', 'span', 'flat') + 'm · 60 BPM', 'span', 'facts');
    const status = at(85, 115, at(99, 107, '', 'span', 'dot') + at(90, 112, 'Leading', 'span', 'words'), 'span', 'status');
    expect(lay(at(80, 300, facts + status + at(140, 160, 'Map', 'p', 'map'), 'section', 'deck'))).toEqual(['facts', 'status']);
  });

  // Re-review: the click's frame around the screen went dark for the whole count.
  it('a layer over the whole screen (the beat light’s frame) stays', () => {
    const h = window.innerHeight;
    expect(lay(at(0, h, at(0, h, '', 'div', 'ring'), 'div', 'frame'))).toEqual([]);
  });

  it('never the song, the transport or a list', () => {
    expect(lay(at(50, 900, 'Song', 'div', 'song').replace('id="song"', 'id="song" data-count-room') + at(90, 200, '', 'ul', 'list') + at(90, 160, '<button data-count-stop>Stop</button>', 'div', 'bar'))).toEqual([]);
  });
});
