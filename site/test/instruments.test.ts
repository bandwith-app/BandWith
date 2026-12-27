// @vitest-environment jsdom
/**
 * The founders' piano and guitar on the home (look3d/instruments.ts): a held key stays down, the black keys are
 * keys of their own, a slide goes from key to key, two fingers hold two, a fast strum skips no string, and there
 * is no sound until the visitor turns it on.
 */
import { readFileSync } from 'fs';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN, initInstruments } from '../src/look3d/instruments';

let keys: HTMLElement, strings: HTMLElement, under: Element | null, notes: number[], duo: ReturnType<typeof initInstruments>;
const all = () => [...keys.querySelectorAll<HTMLElement>('i')];
const key = (semitone: number) => all().find((k) => k.dataset.s === String(semitone))!;
const down = () => all().filter((k) => k.classList.contains('on')).map((k) => Number(k.dataset.s));
/** jsdom has no PointerEvent: a mouse event with a pointer's fields. */
const send = (el: EventTarget, type: string, id: number, x = 0, y = 0, button = 0) =>
  el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: type !== 'pointerleave', cancelable: true, clientX: x, clientY: y, button }), { pointerId: id, pointerType: 'touch' }));
const press = (id: number, semitone: number) => { under = key(semitone); send(under, 'pointerdown', id); };
const slide = (id: number, to: Element | null) => { under = to; send(window, 'pointermove', id); };
const lift = (id: number) => { send(window, 'pointerup', id); vi.advanceTimersByTime(200); };
const hz = (semitone: number) => 261.63 * 2 ** (semitone / 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  document.body.innerHTML = '<div class="keys"></div><div class="str"></div>';
  keys = document.querySelector('.keys')!;
  strings = document.querySelector('.str')!;
  strings.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 200 }) as DOMRect;
  notes = [];
  under = null;
  duo = initInstruments({ keys, strings, note: (f) => { notes.push(f); }, at: () => under });
});
afterEach(() => { [1, 2, 3].forEach((id) => send(window, 'pointerup', id)); vi.useRealTimers(); });

describe('the piano', () => {
  it('two octaves: fourteen white keys and ten black ones, every semitone once, the black ones after C D F G A', () => {
    expect(all().filter((k) => !k.matches('.b'))).toHaveLength(14);
    expect(all().filter((k) => k.matches('.b')).map((k) => Number(k.dataset.s))).toEqual([1, 3, 6, 8, 10, 13, 15, 18, 20, 22]);
    expect(all().map((k) => Number(k.dataset.s)).sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i));
  });
  it('a held key stays down for as long as it is held, and comes up on release', () => {
    press(1, 4);
    vi.advanceTimersByTime(5000);
    expect(down()).toEqual([4]);
    lift(1);
    expect(down()).toEqual([]);
    expect(notes).toEqual([hz(4)]);
  });
  it('a quick tap still shows the key going down', () => {
    press(1, 0);
    send(window, 'pointerup', 1);
    expect(down()).toEqual([0]);
    vi.advanceTimersByTime(130);
    expect(down()).toEqual([]);
  });
  it('a black key plays its own note, not the white one beside it', () => {
    press(1, 1);
    expect(down()).toEqual([1]);
    expect(notes).toEqual([hz(1)]);
  });
  it('a slide goes from key to key, one note each, and off the keys lets go', () => {
    press(1, 0);
    for (const s of [0, 1, 2, 2, 3]) slide(1, key(s));
    vi.advanceTimersByTime(200);
    expect(down()).toEqual([3]);
    expect(notes).toEqual([0, 1, 2, 3].map(hz));
    slide(1, document.body);
    vi.advanceTimersByTime(200);
    expect(down()).toEqual([]);
    slide(1, key(5));
    expect(down()).toEqual([5]);
  });
  it('two fingers hold two keys; each lifts its own, and one key held by both stays down until the second', () => {
    press(1, 0);
    press(2, 7);
    expect(down().sort()).toEqual([0, 7]);
    lift(1);
    expect(down()).toEqual([7]);
    press(3, 7);
    lift(2);
    expect(down()).toEqual([7]);
    lift(3);
    expect(down()).toEqual([]);
  });
  it('a pointer passing over without pressing plays nothing; neither does the right button', () => {
    slide(1, key(0));
    under = key(2);
    send(under, 'pointerdown', 1, 0, 0, 2);
    expect([down(), notes]).toEqual([[], []]);
  });
  it('leaving the window, or a scroll that takes the finger over, lets every key go', () => {
    press(1, 0);
    press(2, 4);
    send(window, 'pointercancel', 1);
    window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(200);
    expect(down()).toEqual([]);
  });
  it('the little tune of the page lets go of its key by itself, and never of one that is held', () => {
    press(1, 0);
    duo.press(0);
    vi.advanceTimersByTime(600);
    expect(down()).toEqual([0]);
    lift(1);
    duo.press(3);
    vi.advanceTimersByTime(600);
    expect(down()).toEqual([]);
  });
});

describe('the guitar', () => {
  it('a tap on each string plucks that one', () => {
    OPEN.forEach((_, i) => { send(strings, 'pointerdown', 1, 300, 22 + i * 31 + 9); send(strings, 'pointerleave', 1); });
    expect(notes).toEqual(OPEN);
  });
  it('a strum in one jump plucks every string once, down and up', () => {
    send(strings, 'pointermove', 1, 300, 2);
    send(strings, 'pointermove', 1, 300, 198);
    expect(notes).toEqual(OPEN);
    send(strings, 'pointermove', 1, 300, 2);
    expect(notes).toHaveLength(12);
  });
  it('coming back over the strings after leaving them does not pluck what is in between', () => {
    send(strings, 'pointermove', 1, 300, 2);
    send(strings, 'pointerleave', 1);
    send(strings, 'pointermove', 1, 300, 198);
    expect(notes).toEqual([]);
  });
  it('a finger that trembles on the string it tapped plucks it once; coming back over it plucks it again', () => {
    send(strings, 'pointerdown', 1, 300, 53);
    for (const y of [52, 54, 51, 55]) send(strings, 'pointermove', 1, 300, y);
    expect(notes).toEqual([OPEN[1]]);
    send(strings, 'pointermove', 1, 300, 70);
    send(strings, 'pointermove', 1, 300, 40);
    expect(notes).toEqual([OPEN[1], OPEN[1]]);
  });
  it('two fingers strum apart from each other', () => {
    send(strings, 'pointerdown', 1, 100, 22);
    send(strings, 'pointerdown', 2, 500, 177);
    notes.length = 0;
    send(strings, 'pointermove', 1, 100, 60);
    send(strings, 'pointermove', 2, 500, 140);
    expect(notes).toEqual([OPEN[1], OPEN[4]]);
  });
  it('a string swings, dies away by the clock at any frame rate, and lies straight again', () => {
    const swing = (fps: number) => {
      duo.pluck(0);
      let n = 0, t = 100;
      duo.draw(t);
      duo.pluck(0);
      while (duo.moving && n < 5000) { n++; t += 1 / fps; duo.draw(t); }
      return n / fps;
    };
    const slow = swing(60), fast = swing(120);
    expect(slow).toBeGreaterThan(1);
    expect(Math.abs(slow - fast)).toBeLessThan(.05);
    duo.draw(200);
    expect(strings.querySelector('path')!.getAttribute('d')).toBe('M-10 22Q300 22 610 22');
  });
});

describe('the sound', () => {
  const main = readFileSync(path.resolve(__dirname, '../src/look3d/main.ts'), 'utf8');
  it('is off until the visitor turns it on: every note first asks if it is', () => {
    expect(main).toContain('let ac = null, on = false;');
    expect(main).toMatch(/const note = \(f, v, d\) => \{ if \(!on \|\| !ac\) return;/);
    expect(main).toMatch(/const play = i => \{ if \(!on\) return;/);
    expect(main.match(/(?<!const |, )\bon = .{4}/g)).toEqual(['on = !on;']); // one place turns it on: the button
    expect(main).toContain('snd.onclick = () => { on = !on;');
  });
});
