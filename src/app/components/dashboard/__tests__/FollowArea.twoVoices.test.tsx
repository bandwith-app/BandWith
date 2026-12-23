/**
 * Two voices at once: the line still being sung stays lit beside the one that has started, each
 * with its own chords; the song doesn't scroll until the first one goes off, unless the second
 * one isn't on screen.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, fireEvent, render, cleanup } from '@testing-library/react';
import { FollowArea, type FollowTempo } from '../StageFollow';

const rect = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 0, right: 390, width: 390, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
const none = { now: null, change: null, anticipateChange: false };
const frame = (line: string, held?: string, lyric: object = none, heldChords: object = none) => ({
  cell: null, chartSection: null, lyricSection: 0, line, ...(held ? { held } : {}), status: 'playing', label: 'Verse', bar: 3,
  chords: { chart: none, lyric: { ...none, ...lyric }, ...(held ? { held: { ...none, ...heldChords } } : {}) },
});

let current: unknown;
let wake: () => void = () => {};
const follow = {
  active: true, v2: true, leader: false, chords: true,
  store: { subscribe: (cb: () => void) => ((wake = cb), () => {}), get: () => current },
} as unknown as FollowTempo;
const go = (f: unknown) => act(() => { current = f; wake(); });

let height = 600;
let scrollTop = 0;
let scrolls: number[] = [];
/** The song's lines where they lie, 60 px each, 40 tall; the second one can be put further down. */
const mount = (tops: Record<string, number>, rows: string[] = []) => {
  scrollTop = 0;
  scrolls = [];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute('data-box')) return rect(0, height);
    const key = this.getAttribute('data-line');
    return key && key in tops ? rect(tops[key] - scrollTop, 40) : rect(0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-box') ? height : 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-box') ? 4000 : 0; });
  vi.spyOn(HTMLElement.prototype, 'scrollTop', 'get').mockImplementation(() => scrollTop);
  HTMLElement.prototype.scrollTo = function (this: HTMLElement, o?: ScrollToOptions | number) {
    if (typeof o === 'object') { scrollTop = o.top ?? 0; scrolls.push(scrollTop); }
  } as typeof HTMLElement.prototype.scrollTo;
  return render(
    <div data-box="" style={{ overflowY: 'auto' }}>
      <FollowArea follow={follow} accent="#d4ff3a">
        {[...new Set(Object.keys(tops).map((k) => k.split(':')[0]))].map((sec) => (
          <section key={sec}>
            {Object.keys(tops).filter((k) => k.startsWith(`${sec}:`)).map((k) => (
              <p key={k} data-line={k} {...(rows.includes(k) ? { 'data-chord-row': '' } : {})}><span data-chord="0">D</span> <span data-chord="1">Em</span></p>
            ))}
          </section>
        ))}
      </FollowArea>
    </div>,
  );
};
const lit = () => Array.from(document.querySelectorAll('[data-line][data-follow-now]')).map((e) => e.getAttribute('data-line'));
const chordsLit = (kind: string) => Array.from(document.querySelectorAll(`[data-follow-chord="${kind}"]`)).map((e) => `${e.closest('[data-line]')!.getAttribute('data-line')}:${e.getAttribute('data-chord')}`);
const TOPS = { '0:0': 700, '0:1': 760, '0:2': 820, '0:3': 880 };

afterEach(() => {
  height = 600;
  current = null;
  cleanup();
  vi.restoreAllMocks();
});

describe('Live: two voices lit at once', () => {
  it('both lines are lit, each with its own chords; the first is no chord row', () => {
    current = frame('0:1');
    mount(TOPS);
    go(frame('0:2', '0:1', { now: { key: '0:2:0' } }, { now: { key: '0:1:1' } }));
    expect(lit()).toEqual(['0:1', '0:2']);
    expect(chordsLit('now')).toEqual(['0:1:1', '0:2:0']);
    expect(document.querySelector('[data-follow-row]')).toBeNull();
    go(frame('0:2', undefined, { now: { key: '0:2:0' } }));
    expect(lit()).toEqual(['0:2']);
    expect(chordsLit('now')).toEqual(['0:2:0']);
  });

  it('where only the first line has the chord, it is still its own, not a row looping under the other', () => {
    current = frame('0:2', '0:1', { now: { key: '0:1:1' } });
    mount(TOPS);
    expect(chordsLit('now')).toEqual(['0:1:1']);
    expect(document.querySelector('[data-follow-row]')).toBeNull();
  });

  it('the first line’s next chord is outlined too, and never over the one playing', () => {
    current = frame('0:2', '0:1', { now: { key: '0:2:0' } }, { change: { key: '0:1:1' }, anticipateChange: true });
    mount(TOPS);
    expect(chordsLit('next')).toEqual(['0:1:1']);
    go(frame('0:2', '0:1', { now: { key: '0:1:1' } }, { change: { key: '0:1:1' }, anticipateChange: true }));
    expect(chordsLit('next')).toEqual([]);
  });

  it('the text stays still while both are lit, and moves when the first goes off', () => {
    current = frame('0:1');
    mount(TOPS);
    expect(scrolls).toEqual([560]); // the line a third of the way down
    go(frame('0:2', '0:1'));
    expect(scrolls).toEqual([560]);
    go(frame('0:2'));
    expect(scrolls).toEqual([560, 620]);
  });

  it('a short strip: moves only as much as the second line needs, the first still on screen', () => {
    height = 120;
    current = frame('0:1');
    mount(TOPS);
    go(frame('0:2', '0:1'));
    const y = scrolls[scrolls.length - 1];
    expect(820 + 40 - y).toBeLessThanOrEqual(120);
    expect(760 - y).toBeGreaterThanOrEqual(0);
  });

  it('no room for both: the one that has just started', () => {
    height = 90;
    current = frame('0:1');
    mount({ ...TOPS, '0:2': 1000 });
    go(frame('0:2', '0:1'));
    const y = scrolls[scrolls.length - 1];
    expect(1000 - y).toBeGreaterThanOrEqual(0);
    expect(1000 + 40 - y).toBeLessThanOrEqual(90);
    const n = scrolls.length;
    go(frame('0:2', '0:1', { now: { key: '0:2:0' } }));
    expect(scrolls).toHaveLength(n);
  });

  it('each part with its own chord row: still no scroll while both are lit', () => {
    current = frame('0:1', undefined, { now: { key: '0:0:0' } });
    mount({ '0:0': 400, '0:1': 700, '1:0': 800, '1:1': 860 }, ['0:0', '1:0']);
    const alone = [...scrolls];
    go(frame('1:1', '0:1', { now: { key: '1:0:0' } }));
    expect(scrolls).toEqual(alone);
    expect(lit()).toContain('0:1');
    go(frame('1:1', undefined, { now: { key: '1:0:0' } }));
    expect(scrolls.length).toBe(alone.length + 1);
  });

  it('two chord rows in the same part: no scroll either', () => {
    current = frame('0:1', undefined, { now: { key: '0:0:0' } });
    mount({ '0:0': 400, '0:1': 700, '0:2': 760, '0:3': 820 }, ['0:0', '0:2']);
    const alone = [...scrolls];
    go(frame('0:3', '0:1', { now: { key: '0:2:0' } }));
    expect(scrolls).toEqual(alone);
  });

  it('scrolled away by hand: when the second line starts, both come back on screen', () => {
    vi.useFakeTimers();
    try {
      current = frame('0:1');
      const r = mount(TOPS);
      fireEvent.wheel(r.container.querySelector('[data-follow-on]')!);
      scrollTop = 2500;
      vi.advanceTimersByTime(5000);
      go(frame('0:2', '0:1'));
      expect(820 - scrollTop).toBeGreaterThanOrEqual(0);
      expect(860 - scrollTop).toBeLessThanOrEqual(height);
      expect(760 - scrollTop).toBeGreaterThanOrEqual(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
