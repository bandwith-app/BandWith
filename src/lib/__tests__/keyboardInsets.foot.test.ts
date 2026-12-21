/**
 * Case 37 (shot check, 12-21): on a short screen (Duo closed, the laptop pose,
 * a phone in landscape) the chord picker opened over the word just tapped.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { showAboveFoot } from '../keyboardInsets';

const place = (el: Element, top: number, bottom: number) =>
  vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON() {} } as DOMRect);

function screenWith(word: [number, number], foot: [number, number]) {
  document.body.innerHTML = '<div id="s" style="overflow-y:auto"><span id="w"></span><div id="f" style="position:sticky"></div></div>';
  const [s, w, f] = ['s', 'w', 'f'].map((id) => document.getElementById(id)!);
  place(s, 0, 600);
  place(w, ...word);
  place(f, ...foot);
  const by = vi.fn();
  (s as unknown as { scrollBy: unknown }).scrollBy = by;
  showAboveFoot(w, f);
  return by.mock.calls.map(([o]) => (o as { top: number }).top);
}

afterEach(() => vi.restoreAllMocks());

describe('showAboveFoot', () => {
  it('a word under the picker comes up just above it', () => {
    expect(screenWith([420, 460], [300, 600])).toEqual([172]);
  });
  it('a word that shows whole stays where it is', () => {
    expect(screenWith([200, 240], [300, 600])).toEqual([]);
  });
  it('a word cut by the top comes down', () => {
    expect(screenWith([-20, 20], [300, 600])).toEqual([-32]);
  });
  it('hardly any room: centered in it, never pushed past the top', () => {
    expect(screenWith([420, 460], [48, 600])).toEqual([416]);
  });
});
