/**
 * Release gate 2, 12-03 (N2): Live on the Duo in Laptop pose. The song's upright
 * half scrolls to the line being sung, a third of the way down; its title row is
 * pinned on top (sticky). The section's chord row, the one with the lit chord,
 * sat above the sung line: under the title row, cut.
 *
 * The follow scroll now counts what is pinned over the top of the song, and keeps
 * the lit chord row in view with the sung line whenever both fit.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, cleanup, fireEvent, screen } from '@testing-library/react';
import { FollowArea, type FollowTempo } from '../StageFollow';

const rect = (top: number, height: number) =>
  ({ top, bottom: top + height, left: 0, right: 669, width: 669, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

/** A follow store holding one frame. */
const followAt = (frame: unknown): FollowTempo =>
  ({
    active: true,
    v2: true,
    leader: false,
    chords: true,
    store: { subscribe: () => () => {}, get: () => frame },
  }) as unknown as FollowTempo;

/** The line "0:2" sung; the chord row "0:0" (looping under the lines) playing its 3rd chord. */
const FRAME = {
  cell: null,
  chartSection: null,
  lyricSection: 0,
  line: '0:2',
  status: 'playing',
  label: 'Verse',
  bar: 3,
  chords: {
    chart: { now: null, change: null, anticipateChange: false },
    lyric: { now: { key: '0:0:2', box: null }, change: null, anticipateChange: false },
  },
};

/** Where each element is in the upright half (455 px tall, not scrolled yet), by its data attribute. */
const LAYOUT: [string, DOMRect][] = [
  ['data-box', rect(0, 455)],
  ['data-pinned', rect(0, 110)],
  ['data-line=0:0', rect(420, 40)],
  ['data-line=0:1', rect(470, 46)],
  ['data-line=0:2', rect(526, 46)],
];

let scrolledTo: number | null = null;

/** The Duo's upright half as it is (gate 3): the box padded 8 px on top, so the title sticks at 8, not 0. */
let padTop = 0;

const mountLaptopSong = () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.hasAttribute('data-pinned')) return rect(padTop, 110 - padTop);
    for (const [key, r] of LAYOUT) {
      const [attr, value] = key.split('=');
      if (this.hasAttribute(attr) && (value === undefined || this.getAttribute(attr) === value)) return r;
    }
    return rect(0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-box') ? 455 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.hasAttribute('data-box') ? 2000 : 0;
  });
  HTMLElement.prototype.scrollTo = function (this: HTMLElement, opts?: ScrollToOptions | number) {
    if (this.hasAttribute('data-box') && typeof opts === 'object') scrolledTo = opts.top ?? null;
  } as typeof HTMLElement.prototype.scrollTo;
  render(
    <div data-box="" style={{ overflowY: 'auto', paddingTop: padTop }}>
      <div data-pinned="" className="sticky top-0" style={{ position: 'sticky', top: 0 }}>
        Ferry Lights
      </div>
      <FollowArea follow={followAt(FRAME)} accent="#d4ff3a">
        <p data-line="0:0">
          <span data-chord="0">C</span> <span data-chord="1">F</span> <span data-chord="2">G</span> <span data-chord="3">C</span>
        </p>
        <p data-line="0:1">Ferry lights across the water</p>
        <p data-line="0:2">Staten Island fading slow</p>
      </FollowArea>
    </div>,
  );
};

afterEach(() => {
  padTop = 0;
  cleanup();
  vi.restoreAllMocks();
  scrolledTo = null;
});

describe('Live follow scroll under a pinned title (Duo laptop, N2)', () => {
  it('keeps the lit chord row out from under the pinned title, with the sung line in view', () => {
    mountLaptopSong();
    expect(scrolledTo).not.toBeNull();
    const y = scrolledTo!;
    const pinnedBottom = 110;
    // On screen after the scroll: the chord row below the pinned title, the sung line above the bottom.
    expect(420 - y, 'chord row top').toBeGreaterThanOrEqual(pinnedBottom);
    expect(526 + 46 - y, 'sung line bottom').toBeLessThanOrEqual(455);
  });

  it('counts the title when it sticks below the box’s top edge (gate 3: the Duo’s half is padded 8 px)', () => {
    // Gate 3, 12-03: the title stuck at y 8 inside a box starting at 0 and was not counted as pinned,
    // so the sung line went a third of the way down the whole half and the lit chord row under the title.
    padTop = 8;
    mountLaptopSong();
    expect(scrolledTo).not.toBeNull();
    const y = scrolledTo!;
    expect(420 - y, 'chord row top').toBeGreaterThanOrEqual(110);
    expect(526 + 46 - y, 'sung line bottom').toBeLessThanOrEqual(455);
  });
});

describe('the count starts (Live)', () => {
  // On a phone held sideways, in a rehearsal, the first line went up 21 px under the eyes of who was reading it.
  const start = (top: number, height = 46, held?: number) => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-box') ? rect(0, 366) : this.getAttribute('data-line') === '0:2' ? rect(top, height) : held != null && this.getAttribute('data-line') === '0:1' ? rect(held, height) : rect(0, 0);
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 366);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 2000);
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, o?: ScrollToOptions | number) {
      if (typeof o === 'object') scrolledTo = o.top ?? null;
    } as typeof HTMLElement.prototype.scrollTo;
    render(
      <div data-box="" style={{ overflowY: 'auto' }}>
        <FollowArea follow={followAt({ ...FRAME, chords: null, ...(held != null ? { held: '0:1' } : {}) })} accent="#d4ff3a">
          {held != null && <p data-line="0:1">Ferry horns in the fog</p>}
          <p data-line="0:2">Staten Island fading slow</p>
        </FollowArea>
      </div>,
    );
    return scrolledTo;
  };

  it('the first line can be read, and the one after it: nothing moves', () => expect(start(154)).toBeNull());
  it('joined with two lines lit: the second one is brought on screen too', () => expect(start(350, 46, 154)).toBeGreaterThan(0));
  it('at the foot of the screen, or out of it: it comes up', () => {
    expect(start(300)).toBeGreaterThan(0);
    cleanup();
    scrolledTo = null;
    expect(start(520)).toBeGreaterThan(0);
  });
});

describe('the song’s own page: what the edge takes at its end (2.0)', () => {
  it('a line on many rows goes up until its last row is in sight; a short one stays where it was', () => {
    const real = window.getComputedStyle.bind(window);
    const go = (height: number, foot: string) => {
      vi.spyOn(window, 'getComputedStyle').mockImplementation((el, p) => {
        const cs = real(el, p);
        if (!(el as HTMLElement).hasAttribute('data-box')) return cs;
        return new Proxy(cs, { get: (o, k) => (k === 'scrollPaddingBottom' ? foot : k === 'overflowY' ? 'auto' : Reflect.get(o, k)) });
      });
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
        return this.hasAttribute('data-box') ? rect(0, 455) : this.getAttribute('data-line') === '0:2' ? rect(526, height) : rect(0, 0);
      });
      vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 455);
      vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 2000);
      HTMLElement.prototype.scrollTo = function (this: HTMLElement, o?: ScrollToOptions | number) {
        if (typeof o === 'object') scrolledTo = o.top ?? null;
      } as typeof HTMLElement.prototype.scrollTo;
      render(
        <div data-box="">
          <FollowArea page follow={followAt({ ...FRAME, chords: null })} accent="#d4ff3a">
            <p data-line="0:2">Staten Island fading slow</p>
          </FollowArea>
        </div>,
      );
      const y = scrolledTo!;
      cleanup();
      vi.restoreAllMocks();
      return y;
    };
    expect(526 + 220 - go(220, '140px'), 'last row').toBeLessThanOrEqual(455 - 140);
    expect(go(46, '140px')).toBe(go(46, 'auto'));
    // Taller than what is left: it starts at the top.
    expect(526 - go(600, '140px')).toBe(0);
  });
});

describe('at large text the timer and Mark scroll with the words, above them', () => {
  const rows = () => {
    let frame: unknown = { ...FRAME, line: '0:1', chords: null };
    const heard = new Set<() => void>();
    const follow = { ...followAt(frame), store: { subscribe: (fn: () => void) => (heard.add(fn), () => heard.delete(fn)), get: () => frame } } as unknown as FollowTempo;
    let line = 900;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-box') ? rect(0, 366) : this.hasAttribute('data-line') ? rect(line, 46) : rect(0, 0);
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 366);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 4000);
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, o?: ScrollToOptions | number) {
      if (typeof o === 'object') scrolledTo = o.top ?? null;
    } as typeof HTMLElement.prototype.scrollTo;
    render(
      <section data-live-words="" data-box="" style={{ overflowY: 'auto' }}>
        <button>Mark</button>
        <FollowArea follow={follow} accent="#d4ff3a">
          <p data-line="0:1">Ferry horns in the fog</p>
          <p data-line="0:2">Staten Island fading slow</p>
        </FollowArea>
      </section>,
    );
    scrolledTo = null;
    return () => {
      line = 1200;
      frame = { ...FRAME, line: '0:2', chords: null };
      act(() => heard.forEach((fn) => fn()));
      return scrolledTo;
    };
  };

  it('the next line brings the page down when nobody touches it', () => {
    expect(rows()()).not.toBeNull();
  });
  it.each([
    ['a drag that starts on them', () => fireEvent.touchMove(screen.getByRole('button', { name: 'Mark' }))],
    ['a wheel over them', () => fireEvent.wheel(screen.getByRole('button', { name: 'Mark' }))],
    ['the focus on Mark', () => act(() => screen.getByRole('button', { name: 'Mark' }).focus())],
  ])('%s: the page stays where the hand put it', (_, hand) => {
    const next = rows();
    hand();
    expect(next()).toBeNull();
  });
});

describe('the line lit is looked at again once the screen settled (Duo, largest text)', () => {
  const T0 = 1_000_000;
  const live = () => {
    let line = rect(154, 46);
    let now = T0;
    const scrolls: number[] = [];
    vi.spyOn(Date, 'now').mockImplementation(() => now);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.hasAttribute('data-box') ? rect(0, 366) : this.getAttribute('data-line') === '0:2' ? line : rect(0, 0);
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(() => 366);
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => 2000);
    HTMLElement.prototype.scrollTo = function (this: HTMLElement, o?: ScrollToOptions | number) {
      if (typeof o === 'object') scrolls.push(o.top ?? 0);
    } as typeof HTMLElement.prototype.scrollTo;
    const song = () => (
      <div data-box="" style={{ overflowY: 'auto' }}>
        <FollowArea follow={followAt({ ...FRAME, chords: null })} accent="#d4ff3a">
          <p data-line="0:2">Staten Island fading slow</p>
        </FollowArea>
      </div>
    );
    const { rerender } = render(song());
    return {
      scrolls,
      /** The strip over the words went, or the buttons came: the line is somewhere else. */
      moves: (top: number) => void (line = rect(top, 46)),
      at: (ms: number) => {
        now = T0 + ms;
        rerender(song());
      },
      hand: (ms: number) => {
        now = T0 + ms;
        fireEvent.wheel(screen.getByText('Staten Island fading slow'));
      },
    };
  };

  it('pushed under the edge after it was placed: it comes back, once', () => {
    const l = live();
    expect(l.scrolls).toEqual([]);
    l.moves(340);
    l.at(300);
    expect(l.scrolls).toEqual([]);
    l.at(1000);
    expect(l.scrolls).toHaveLength(1);
    l.at(2500);
    l.at(9000);
    expect(l.scrolls).toHaveLength(1);
  });

  it('whole on screen: nothing moves', () => {
    const l = live();
    l.moves(200);
    l.at(1000);
    l.at(6000);
    expect(l.scrolls).toEqual([]);
  });

  it('moved by hand: it stays where the hand left it', () => {
    const l = live();
    l.hand(200);
    l.moves(700);
    l.at(1000);
    l.at(6000);
    expect(l.scrolls).toEqual([]);
  });
});
