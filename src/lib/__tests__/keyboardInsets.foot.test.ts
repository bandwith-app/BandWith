/**
 * Case 37 (shot check, 12-21): on a short screen (Duo closed, the laptop pose,
 * a phone in landscape) the chord picker opened over the word just tapped.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showAboveFoot } from '../keyboardInsets';

const place = (el: Element, top: number, bottom: number) =>
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} } as DOMRect);

function screenWith(word: [number, number], foot: [number, number], times = 1) {
  document.body.innerHTML = '<div id="s" style="overflow-y:auto"><span id="w"></span><div id="f" style="position:sticky"></div></div>';
  const [s, w, f] = ['s', 'w', 'f'].map((id) => document.getElementById(id)!);
  place(s, 0, 600);
  place(w, ...word);
  place(f, ...foot);
  s.scrollTop = 1000;
  // As the browser does: a second scrollBy during a smooth scroll adds to where that one is going.
  let going = 1000;
  Object.assign(s, {
    scrollBy: (o: { top: number }) => void (going += o.top),
    scrollTo: (o: { top: number }) => void (going = o.top),
  });
  for (let i = 0; i < times; i++) showAboveFoot(w, f);
  return going - 1000;
}

afterEach(() => vi.restoreAllMocks());

describe('showAboveFoot', () => {
  it('a word under the picker comes up just above it', () => {
    expect(screenWith([420, 460], [300, 600])).toBe(172);
  });
  it('asked again while it still scrolls (a chord put right after the pick): no further than once', () => {
    expect(screenWith([420, 460], [300, 600], 2)).toBe(172);
  });
  it('a word that shows whole stays where it is', () => {
    expect(screenWith([200, 240], [300, 600])).toBe(0);
  });
  it('a word cut by the top comes down', () => {
    expect(screenWith([-20, 20], [300, 600])).toBe(-32);
  });
  it('hardly any room: centered in it, never pushed past the top', () => {
    expect(screenWith([420, 460], [48, 600])).toBe(416);
  });
});
