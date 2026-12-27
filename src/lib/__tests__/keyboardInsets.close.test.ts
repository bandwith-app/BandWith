/**
 * Laptop pose, keyboard going down (review 12-21): the song editor's head takes
 * the Display again (index.css). The field being typed in comes down clear of
 * it, and nothing else moves: not a page scrolled away from the field, not a
 * field typed in before, not in another pose.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const pose = vi.hoisted(() => ({ laptop: true }));
vi.mock('../posture', () => ({
  getPosture: () =>
    pose.laptop
      ? { posture: 'tabletop', fold: { orientation: 'horizontal' }, bands: { displayH: 460, deckTop: 500 } }
      : { posture: 'flat', fold: null, bands: null },
}));
import { installKeyboardInsets } from '../keyboardInsets';

const HEAD = 500;
const OPEN_H = 460;
const FULL_H = 1000;
let viewH = FULL_H;
/** Where each field is in the page, before scrolling: top and height. */
const at: Record<string, [number, number]> = { title: [900, 52], bpm: [1500, 52], words: [900, 600] };
let page: HTMLElement;
const up = () => document.documentElement.getAttribute('data-keyboard') === 'open';
const box = (top: number, bottom: number, width = 300) => ({ top, bottom, left: 0, right: width, width, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
const top = (id: string) => document.getElementById(id)!.getBoundingClientRect().top;

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => viewH });
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, get: () => viewH });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.id === 'page') return box(0, viewH);
    if (this.id === 'head') return up() ? box(-page.scrollTop, 100 - page.scrollTop) : box(0, HEAD);
    if (at[this.id]) return box(at[this.id][0] - page.scrollTop, at[this.id][0] + at[this.id][1] - page.scrollTop);
    if ((this as HTMLElement).style?.position === 'fixed') return box(viewH, viewH, 1);
    return box(0, 0, 0);
  });
  // The head as index.css has it: pinned, except while the keyboard is up.
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const cs = real(el, pseudo);
    return el.id === 'head' ? new Proxy(cs, { get: (o, k) => (k === 'position' ? (up() ? 'static' : 'sticky') : Reflect.get(o, k)) }) : cs;
  });
  installKeyboardInsets();
});

beforeEach(() => {
  pose.laptop = true;
  viewH = FULL_H;
  document.body.innerHTML = '<div id="page" style="overflow-y:auto"><div id="head"></div><p>a</p><div>b<input id="title"/></div><div>c<input id="bpm"/></div><div>d<textarea id="words"></textarea></div></div>';
  page = document.getElementById('page')!;
  let y = 0;
  Object.defineProperty(page, 'scrollTop', { configurable: true, get: () => y, set: (v: number) => void (y = Math.max(0, v)) });
  Object.defineProperty(page, 'scrollHeight', { configurable: true, get: () => 3000 });
  Object.defineProperty(page, 'clientHeight', { configurable: true, get: () => viewH });
});
afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  vi.advanceTimersByTime(1000);
});

const type = (id: string) => {
  document.getElementById(id)!.focus();
  if (!up()) {
    window.dispatchEvent(new Event('keyboardWillShow'));
    viewH = OPEN_H;
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('keyboardDidShow'));
  }
  vi.advanceTimersByTime(500);
};
const down = () => window.dispatchEvent(new Event('keyboardWillHide'));

describe('laptop pose: the keyboard closes', () => {
  it('the field typed in comes down clear of the head', () => {
    type('title');
    expect(top('title')).toBeLessThan(HEAD);
    down();
    expect(top('title')).toBe(HEAD + 8);
  });

  it('scrolled away from the field to read something else: the page stays there', () => {
    type('title');
    page.scrollTop = 1800;
    down();
    expect(page.scrollTop).toBe(1800);
  });

  it('unfolded meanwhile, then another field typed in: never back to the first one', () => {
    type('title');
    pose.laptop = false;
    type('bpm');
    const was = page.scrollTop;
    down();
    expect(page.scrollTop).toBe(was);
  });

  it('a box taller than the room left: its last lines, where the person types, stay in sight', () => {
    type('words');
    page.scrollTop = 1060; // The end of the box just above the keyboard: 900 + 600 - 1060 = 440.
    down();
    const end = document.getElementById('words')!.getBoundingClientRect().bottom;
    expect(end).toBeGreaterThan(HEAD);
    expect(end).toBeLessThanOrEqual(FULL_H);
  });

  // A gig's page: its button and the line above it are taller than what the keyboard leaves of the Deck.
  it('a bar at the foot taller than the room over the keyboard is no head: nothing moves when it comes back', () => {
    document.getElementById('head')!.remove();
    const bar = Object.assign(document.createElement('div'), { id: 'bar' });
    bar.style.position = 'sticky';
    bar.getBoundingClientRect = () => (up() ? box(0, 0, 0) : box(viewH - OPEN_H - 20, viewH));
    page.append(bar);
    type('title');
    const was = page.scrollTop;
    down();
    expect(page.scrollTop).toBe(was);
  });
});
