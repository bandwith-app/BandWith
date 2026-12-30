import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installWholeWords } from '../wholeWords';

/**
 * What doesn't fit gets room before it gets smaller. jsdom draws nothing: a box is as wide as its `data-w`
 * (all that is left of its row once it has its own line, a share of the grid in a grid), a letter 10 px at 20 px of text.
 */
const cols = (row: HTMLElement) => Number(row.dataset.columns ?? row.dataset.grid);
const width = (el: HTMLElement): number => {
  const p = el.parentElement;
  if (p?.dataset.grid) return width(p) / cols(p);
  if (el.hasAttribute('data-own-line')) {
    const line = el.style.getPropertyValue('--bw-line');
    return line === '100%' ? width(p!) : parseFloat(line);
  }
  return el.dataset.w ? Number(el.dataset.w) : p && p !== document.body ? width(p) : 320;
};
/** Where it starts: after what stands before it in its row. */
const left = (el: HTMLElement): number => {
  const p = el.parentElement;
  if (!p || p === document.body) return 0;
  if (!p.dataset.flex) return left(p);
  const before = Array.from(p.children).slice(0, Array.from(p.children).indexOf(el)) as HTMLElement[];
  const under = el.hasAttribute('data-own-line') && el.style.getPropertyValue('--bw-line') === '100%';
  return left(p) + (under ? 0 : before.reduce((n, b) => n + width(b), 0));
};
const size = (el: HTMLElement) => (el.hasAttribute('data-whole') ? parseFloat(el.style.getPropertyValue('--bw-whole')) : 20);
const box = (el: HTMLElement) => ({ left: left(el), right: left(el) + width(el), top: 0, bottom: 40, width: width(el), height: 40 });

let stop = () => {};
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(0), 0));
  const get = (name: 'offsetHeight' | 'offsetWidth' | 'clientWidth', of: (el: HTMLElement) => number) =>
    vi.spyOn(HTMLElement.prototype, name, 'get').mockImplementation(function (this: HTMLElement) { return of(this); });
  get('offsetHeight', (el) => Number(el.dataset.h ?? 40));
  get('offsetWidth', width);
  get('clientWidth', width);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockImplementation(function (this: Element) {
    const el = this as HTMLElement;
    return el.classList.contains('truncate') && !el.hasAttribute('data-lines') ? (el.textContent ?? '').length * size(el) / 2 : width(el);
  });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { return box(this as HTMLElement) as DOMRect; });
  vi.spyOn(window, 'getComputedStyle').mockImplementation((e) => {
    const el = e as HTMLElement;
    return {
      fontSize: `${size(el)}px`, position: 'static', overflowY: 'visible', paddingRight: '0px', borderRightWidth: '0px', flexDirection: 'row',
      display: el.dataset.flex ? 'flex' : el.dataset.grid ? 'grid' : 'block',
      flexWrap: el.dataset.flex === 'wrap' || el.hasAttribute('data-wrap-row') ? 'wrap' : 'nowrap',
      gridTemplateColumns: el.dataset.grid ? Array(cols(el)).fill(`${width(el) / cols(el)}px`).join(' ') : 'none',
    } as CSSStyleDeclaration;
  });
  // A word longer than its line goes on on the next one.
  Range.prototype.getClientRects = function (this: Range) {
    const el = this.startContainer.parentElement!;
    const has = width(el);
    const needs = this.toString().length * size(el) / 2;
    const at = left(el);
    const rects = needs > has ? [{ top: 0, left: at, right: at + has, width: has, height: 20 }, { top: 20, left: at, right: at + needs - has, width: needs - has, height: 20 }] : [{ top: 0, left: at, right: at + needs, width: needs, height: 20 }];
    return rects as unknown as DOMRectList;
  };
});
afterEach(() => {
  stop();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Range.prototype as Partial<Range>).getClientRects;
});
const draw = (html: string) => {
  document.body.innerHTML = html;
  stop = installWholeWords(2, { values: true });
};
const $ = (s: string) => document.querySelector<HTMLElement>(s)!;
const whole = (s: string) => ($(s).textContent!.length * size($(s))) / 2 <= width($(s)) + 0.5;

describe('what doesn’t fit at the phone’s larger text', () => {
  it('a word in two: what stands beside it goes under it, and the word keeps its size', () => {
    draw('<div data-flex="y"><span id="name" class="bw-row-title" data-w="100">Superstition</span><span data-w="90" class="bw-label-sm">4:05</span></div>');
    expect($('div').hasAttribute('data-wrap-row')).toBe(true);
    expect($('#name').hasAttribute('data-own-line')).toBe(true);
    expect($('#name').hasAttribute('data-whole')).toBe(false);
    expect(whole('#name')).toBe(true);
  });

  it('a round picture before the name stays beside it while the word fits there', () => {
    draw('<div data-flex="y"><i data-w="50">LM</i><span id="name" class="bw-row-title" data-w="100">Superstition</span><span data-w="90" class="bw-label-sm">Admin</span></div>');
    expect(parseFloat($('#name').style.getPropertyValue('--bw-line'))).toBe(269);
    expect(whole('#name')).toBe(true);
  });

  it('a time is one word: "6:30 PM" is never on two lines', () => {
    draw('<div data-flex="y"><span id="t" class="bw-label-sm" data-w="60">6:30 PM</span><span data-w="200" class="bw-label-sm">Rooftop</span></div>');
    expect(whole('#t')).toBe(true);
    expect($('#t').hasAttribute('data-whole')).toBe(false);
    // Live's setlist on a tablet ("Superst / ition"): its titles have no class of ours.
    stop();
    draw('<div data-flex="y"><span class="text-lg font-semibold" data-w="100">Superstition</span><span data-w="60" class="bw-label-xs">Eb</span></div>');
    expect($('div').hasAttribute('data-wrap-row')).toBe(true);
    // In a row that wraps by itself too, when the word's part may be narrower than the word (a quote's place beside its price).
    stop();
    draw('<div data-flex="wrap"><span class="bw-label-md" data-w="80">Greenpointloft</span><span data-w="90">$4,700</span></div>');
    expect($('div').hasAttribute('data-wrap-row')).toBe(true);
    // The large times too (Home on a tablet, open Duo).
    stop();
    draw('<div data-flex="y"><span id="v" class="bw-value-md" data-w="60">6:30 PM</span><span data-w="200" class="bw-label-sm">Rooftop</span></div>');
    expect($('div').hasAttribute('data-wrap-row')).toBe(true);
  });

  it('a label a letter too long is a little smaller, so its row stays like the rows around it', () => {
    draw('<div data-flex="y"><i data-w="50">SO</i><span id="n" class="bw-label-sm" data-w="78">Guitarist</span><span data-w="90">Admin</span></div>');
    expect(whole('#n')).toBe(true);
    expect(size($('#n'))).toBeGreaterThanOrEqual(17);
    // Not where that isn't enough.
    stop();
    draw('<div data-flex="y"><i data-w="50">SO</i><span id="n" class="bw-label-sm" data-w="78">Percussionist</span><span data-w="90">Admin</span></div>');
    expect(whole('#n')).toBe(true);
    expect($('#n').hasAttribute('data-whole')).toBe(false);
  });

  it('what is pushed past the end of its row goes under what stands before it', () => {
    draw('<div data-flex="y" data-w="280"><span data-w="190">+ 4 more songs</span><span id="p" class="bw-label-xs" data-w="150">30 min total</span></div>');
    expect($('div').hasAttribute('data-wrap-row')).toBe(true);
    expect($('#p').style.getPropertyValue('--bw-line')).toBe('100%');
  });

  it('a time and its small PM stay together: their tile gets wider', () => {
    draw('<div data-grid="2" data-w="200"><span data-flex="y" class="whitespace-nowrap" id="v"><b data-w="80" class="bw-num">3:00</b><i id="pm" class="bw-label-sm" data-w="40">PM</i></span><span>x</span></div>');
    expect($('#v').hasAttribute('data-wrap-row')).toBe(false);
    expect($('div').dataset.columns).toBe('1');
  });

  it('the columns of a page stay side by side, tiles taller than the screen all together still lose one', () => {
    draw('<div data-flex="y" data-h="700"><section data-w="100" data-h="700"><b class="bw-label-sm">Veranstaltungen</b></section><section data-w="200" data-h="700">Songs</section></div>');
    expect(document.querySelector('[data-wrap-row]')).toBeNull();
    // On a phone such a part is only squeezed (a poll beside its Vote button).
    stop();
    vi.stubGlobal('innerWidth', 320);
    draw('<div data-flex="y"><span data-w="70" data-h="700"><b class="bw-label-sm">Veranstaltungen</b></span><span data-w="150">Abstimmen</span></div>');
    expect(document.querySelector('[data-wrap-row]')).not.toBeNull();
    vi.unstubAllGlobals();
    stop();
    draw('<div data-grid="3" data-w="300" data-h="700"><b class="bw-label-sm">Veranstaltungen</b><b>x</b><b>x</b></div>');
    expect($('div').dataset.columns).toBe('2');
  });

  it('a few words meant for one line go on two rather than push away the day before them', () => {
    draw('<div data-flex="y"><i data-w="60">17</i><span id="f" class="whitespace-nowrap truncate bw-label-sm" data-w="100">Noch keine Vertretung gefunden</span><span data-w="90">$250</span></div>');
    expect($('#f').hasAttribute('data-lines')).toBe(true);
    expect($('i').hasAttribute('data-row-lead')).toBe(false);
  });

  it('tiles side by side lose a column, once for all their words', () => {
    draw('<div data-grid="3" data-w="300"><b class="bw-label-sm">Repertoire</b><b class="bw-label-sm">Statistics</b><b class="bw-label-sm">Gear</b></div>');
    expect($('div').dataset.columns).toBeUndefined();
    stop();
    draw('<div data-grid="3" data-w="300"><b id="a" class="bw-label-sm">Veranstaltungen</b><b id="b" class="bw-label-sm">Statistiken</b><b class="bw-label-sm">Gear</b></div>');
    expect($('div').dataset.columns).toBe('2');
    expect(whole('#a') && whole('#b')).toBe(true);
    expect($('#a').hasAttribute('data-whole')).toBe(false);
  });

  it('cut with "…": it goes on on the next line', () => {
    draw('<p class="truncate bw-body-sm" data-w="100">5 songs in this one</p>');
    expect($('p').hasAttribute('data-lines')).toBe(true);
  });

  it('smaller only when the line is its own already, and as little as it takes', () => {
    draw('<h1 data-w="100">Superstition</h1>');
    expect(whole('h1')).toBe(true);
    expect(size($('h1'))).toBeGreaterThan(16);
  });

  it('left alone: a chat’s last message, a drawing, what is only read aloud, a row that stays one', () => {
    draw(`<p class="truncate bw-body-sm" data-preview="true" data-w="100">See you all at the load-in</p>
      <div data-drawn data-flex="y"><span class="bw-label-xs" data-w="30">Keyboards</span><span data-w="90">x</span></div>
      <div id="r" data-flex="y"><span class="bw-label-sm" data-w="60">Bb<span class="sr-only" data-w="1">two semitones up</span></span><span data-w="90">4:05</span></div>
      <div data-flex="y"><span class="bw-label-sm" data-play-words data-w="60">Synchron</span><span data-w="90">x</span></div>
      <div data-one-row data-flex="y"><span id="one" class="bw-label-sm" data-w="60">Tomorrow</span><span data-w="90">x</span></div>`);
    expect(document.querySelector('[data-lines], [data-wrap-row], [data-own-line], [data-columns]')).toBeNull();
    // Its word is made whole in the only way left.
    expect(whole('#one')).toBe(true);
  });

  it('the song’s editor says how its preview stands (data-preview="beside"): its own words are still kept whole', () => {
    draw('<div data-preview="beside"><h1 data-w="100">Superstition</h1></div>');
    expect(whole('h1')).toBe(true);
    expect(size($('h1'))).toBeGreaterThan(16);
  });

  it('at the normal size again nothing is left on the page', () => {
    draw('<div data-flex="y"><span class="bw-row-title" data-w="100">Superstition</span><span data-w="90" class="bw-label-sm">4:05</span></div><p class="truncate bw-body-sm" data-w="100">5 songs in this one</p>');
    stop();
    stop = () => {};
    expect(document.querySelector('[data-lines], [data-wrap-row], [data-own-line], [data-row-lead], [data-row-end], [data-whole], [data-still]')).toBeNull();
    expect($('span').style.getPropertyValue('--bw-line')).toBe('');
  });
});
