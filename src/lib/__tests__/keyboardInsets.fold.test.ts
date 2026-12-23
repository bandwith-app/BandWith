/**
 * Laptop pose, two halves (FoldSplit), the keyboard over the whole Deck: the
 * web view ends at the fold, so the Deck has no height and what was typed in it
 * went unseen (a quote's venue and distance, Dec 23). The half typed in takes
 * all the height left, the other steps aside, and both come back with the
 * keyboard down. Nothing is mounted again: the same field, focus and text.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const pose = vi.hoisted(() => ({ laptop: true }));
vi.mock('../posture', () => ({
  getPosture: () =>
    pose.laptop
      ? { posture: 'tabletop', fold: { orientation: 'horizontal' }, bands: { displayH: 455, deckTop: 495 } }
      : { posture: 'flat', fold: null, bands: null },
}));
import { installKeyboardInsets } from '../keyboardInsets';
import { setStatusBarTone } from '../systemBars';

const FULL_H = 951;
/** The half typed in starts under the clock (index.css). */
const HALF_TOP = 82;
let viewH = FULL_H;
let split: HTMLElement;
let deck: HTMLElement;
let y = 0;
let padding = 0;
/** Where each field is in its half, before scrolling: top and height. */
const at: Record<string, [number, number]> = { venue: [300, 56], last: [840, 56], notes: [500, 420], shown: [120, 56] };
const taken = () => split.getAttribute('data-typing');
const deckTop = () => (taken() === 'deck' ? HALF_TOP : 495);
const box = (top: number, bottom: number, width = 300) => ({ top, bottom, left: 0, right: width, width, height: bottom - top, x: 0, y: top, toJSON() {} }) as DOMRect;
const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect();

beforeAll(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => viewH });
  Object.defineProperty(document.documentElement, 'clientHeight', { configurable: true, get: () => viewH });
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this === deck) return box(deckTop(), Math.max(deckTop(), viewH));
    if (this.classList.contains('bw-fold-display')) return box(0, taken() === 'display' ? viewH : 455);
    if (at[this.id]) {
      const from = deck.contains(this) ? deckTop() - y : 0;
      return box(from + at[this.id][0], from + at[this.id][0] + at[this.id][1]);
    }
    if ((this as HTMLElement).style?.position === 'fixed') return box(viewH, viewH, 1);
    return box(0, 0, 0);
  });
  installKeyboardInsets();
});

beforeEach(() => {
  pose.laptop = true;
  viewH = FULL_H;
  y = 0;
  padding = 0;
  document.body.innerHTML = `<div class="bw-fold-split">
    <section class="bw-fold-display" style="overflow-y:auto"><label>a<input id="shown"/></label></section>
    <div class="bw-fold-band"></div>
    <section class="bw-fold-deck" style="overflow-y:auto"><label>b<input id="venue"/></label><label>c<textarea id="notes"></textarea></label><label>d<input id="last"/></label></section>
  </div>`;
  split = document.querySelector('.bw-fold-split')!;
  deck = document.querySelector('.bw-fold-deck')!;
  const max = () => Math.max(0, 920 + padding - deck.clientHeight);
  Object.defineProperty(deck, 'clientHeight', { configurable: true, get: () => Math.max(0, viewH - deckTop()) });
  Object.defineProperty(deck, 'scrollHeight', { configurable: true, get: () => 920 + (padding = parseFloat(deck.style.paddingBottom) || 0) });
  Object.defineProperty(deck, 'scrollTop', { configurable: true, get: () => y, set: (v: number) => void (y = Math.min(Math.max(0, v), ((padding = parseFloat(deck.style.paddingBottom) || 0), max()))) });
});
afterEach(() => {
  (document.activeElement as HTMLElement | null)?.blur();
  window.dispatchEvent(new Event('keyboardWillHide'));
  vi.advanceTimersByTime(1000);
});

const type = (id: string, view = 456) => {
  document.getElementById(id)!.focus();
  if (document.documentElement.getAttribute('data-keyboard') !== 'open') {
    window.dispatchEvent(new Event('keyboardWillShow'));
    viewH = view;
    window.dispatchEvent(new Event('resize'));
    window.dispatchEvent(new Event('keyboardDidShow'));
  }
  vi.advanceTimersByTime(500);
};
const down = () => {
  window.dispatchEvent(new Event('keyboardWillHide'));
  viewH = FULL_H;
  window.dispatchEvent(new Event('resize'));
  window.dispatchEvent(new Event('keyboardDidHide'));
};

describe('laptop pose: the keyboard covers the whole Deck', () => {
  it.each(['venue', 'last'])('the Deck takes the height left and %s shows, whole', (id) => {
    const field = document.getElementById(id) as HTMLInputElement;
    field.value = 'Corner Room';
    type(id);
    expect(taken()).toBe('deck');
    expect(rect(id).top).toBeGreaterThanOrEqual(HALF_TOP);
    expect(rect(id).bottom).toBeLessThanOrEqual(456);
    expect(document.activeElement).toBe(field);
    expect(document.getElementById(id)).toBe(field);
    expect(field.value).toBe('Corner Room');
  });

  it('stays while going from field to field, and goes with the keyboard', () => {
    type('venue');
    type('last');
    expect(taken()).toBe('deck');
    expect(rect('last').bottom).toBeLessThanOrEqual(456);
    down();
    expect(taken()).toBeNull();
  });

  it('a text box taller than the room left still gets the whole half', () => {
    const notes = document.getElementById('notes')!;
    const seen = vi.fn();
    notes.scrollIntoView = seen;
    type('notes');
    expect(taken()).toBe('deck');
    expect(seen).toHaveBeenCalled();
  });

  it('typing on the Display: the Display keeps its place, nothing to take', () => {
    type('shown');
    expect(taken()).toBeNull();
    expect(rect('shown').bottom).toBeLessThanOrEqual(455);
  });

  it('with the keyboard down the field comes back into sight on the Deck', () => {
    const last = document.getElementById('last')!;
    const seen = vi.fn();
    last.scrollIntoView = seen;
    type('last');
    seen.mockClear();
    down();
    // The Deck is lower and shorter again: what was typed in is past its end.
    y = 0;
    vi.advanceTimersByTime(500);
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }));
  });

  it('a page in a frame (the guide) gets the half too: its fields are not ours to see', () => {
    const frame = document.createElement('iframe');
    deck.appendChild(frame);
    frame.focus();
    window.dispatchEvent(new Event('keyboardWillShow'));
    window.dispatchEvent(new Event('keyboardDidShow'));
    // The iPhone's web view shrinks only now.
    vi.advanceTimersByTime(200);
    viewH = 456;
    window.dispatchEvent(new Event('resize'));
    expect(taken()).toBe('deck');
    down();
    expect(taken()).toBeNull();
    // Lower with no keyboard up (a split view): nothing to take.
    viewH = 456;
    window.dispatchEvent(new Event('resize'));
    expect(taken()).toBeNull();
  });

  it('a field already in sight when the halves come back is left where it is', () => {
    const venue = document.getElementById('venue')!;
    type('venue');
    y = 0;
    const seen = vi.fn();
    venue.scrollIntoView = seen;
    down();
    y = 0;
    vi.advanceTimersByTime(500);
    expect(seen).not.toHaveBeenCalled();
  });
});

it('the gig page, two halves of its own: the sheet takes the height, its cover steps aside', () => {
  split.className = 'bw-event-detail';
  split.querySelector('.bw-fold-display')!.className = 'bw-ed-hero';
  deck.className = 'bw-ed-sheet';
  type('venue');
  expect(taken()).toBe('deck');
  expect(rect('venue').bottom).toBeLessThanOrEqual(456);
  down();
  expect(taken()).toBeNull();
});

it('the clock is read on the half under it: light on the dark sheet, dark again on the lime cover', () => {
  const meta = document.createElement('meta');
  meta.name = 'theme-color';
  document.head.appendChild(meta);
  const giveBack = setStatusBarTone('light');
  deck.style.color = 'rgb(255, 255, 255)';
  type('venue');
  expect(meta.content).toBe('#313131');
  down();
  expect(meta.content).toBe('#E5E3E0');
  giveBack();
  meta.remove();
});

it('a strip of the Deck wide enough for the field (a foldable): both halves stay', () => {
  type('venue', 601);
  expect(taken()).toBeNull();
  expect(rect('venue').top).toBeGreaterThanOrEqual(495);
  expect(rect('venue').bottom).toBeLessThanOrEqual(601);
});

it('a strip with room to type (a foldable), a text box taller than it: both halves stay', () => {
  document.getElementById('notes')!.scrollIntoView = () => {};
  type('notes', 601);
  expect(taken()).toBeNull();
});

it('in another pose nothing is taken', () => {
  pose.laptop = false;
  document.getElementById('venue')!.scrollIntoView = () => {};
  type('venue');
  expect(taken()).toBeNull();
});
