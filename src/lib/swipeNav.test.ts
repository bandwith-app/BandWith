import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifySwipe, EDGE_PX, isUnder, lockDirection, pedalStep, pedalTargetFree, restPedals, sheetOverLive, sidewaysRoom, startUndo, undoLive, UNDO_MS, type SwipeInput } from './swipeNav';

const swipe = (over: Partial<SwipeInput>): SwipeInput => ({ x0: 200, y0: 300, x1: 100, y1: 300, ms: 250, width: 400, ...over });

describe('swipe = next / previous song (plan L6)', () => {
  it('left = next, right = previous', () => {
    expect(classifySwipe(swipe({}))).toBe(1);
    expect(classifySwipe(swipe({ x1: 300 }))).toBe(-1);
  });

  it('only when clearly horizontal (≤ 25°)', () => {
    expect(classifySwipe(swipe({ y1: 300 + 40 }))).toBe(1); // ~22°
    expect(classifySwipe(swipe({ y1: 300 + 60 }))).toBeNull(); // ~31°
    expect(classifySwipe(swipe({ x1: 200, y1: 100 }))).toBeNull();
  });

  it('long enough, or a quick flick; slow short drags are reading', () => {
    expect(classifySwipe(swipe({ x1: 150, ms: 400 }))).toBeNull(); // 50 px, slow
    expect(classifySwipe(swipe({ x1: 160, ms: 60 }))).toBe(1); // 40 px flick
    expect(classifySwipe(swipe({ x1: 130, ms: 600 }))).toBe(1); // 70 px
    // On a narrow pane 22% of the width is enough.
    expect(classifySwipe(swipe({ x0: 150, x1: 85, width: 280, ms: 600 }))).toBe(1);
    expect(classifySwipe(swipe({ ms: 2_000 }))).toBeNull();
  });

  it('never from the screen edge (the system back gesture), never with two fingers', () => {
    expect(classifySwipe(swipe({ x0: EDGE_PX - 1, x1: 200 }))).toBeNull();
    expect(classifySwipe(swipe({ x0: 400 - EDGE_PX + 1, x1: 200 }))).toBeNull();
    expect(classifySwipe(swipe({ multi: true }))).toBeNull();
  });

  it('inside a sideways chord chart: only once it is at its end that way', () => {
    expect(classifySwipe(swipe({ scroller: { left: 0, right: 300 } }))).toBeNull();
    expect(classifySwipe(swipe({ scroller: { left: 300, right: 0 } }))).toBe(1);
    expect(classifySwipe(swipe({ x1: 300, scroller: { left: 300, right: 0 } }))).toBeNull();
    expect(classifySwipe(swipe({ x1: 300, scroller: { left: 0, right: 300 } }))).toBe(-1);
  });

  it('bad numbers are no swipe', () => {
    expect(classifySwipe(swipe({ x1: Number.NaN }))).toBeNull();
    expect(classifySwipe(swipe({ width: 0 }))).toBeNull();
  });

  it('locks the direction once the finger has moved 10 px', () => {
    expect(lockDirection(4, 3)).toBeNull();
    expect(lockDirection(20, 5)).toBe('x');
    expect(lockDirection(5, 20)).toBe('y');
  });
});

describe('the leader’s Undo (plan L6)', () => {
  it('lasts 3 s, and only while the band is still where the swipe took it', () => {
    const u = startUndo(3, 4, 1_000);
    expect(u).toEqual({ from: 3, to: 4, until: 1_000 + UNDO_MS });
    expect(undoLive(u, 3_999, 4)).toBe(true);
    expect(undoLive(u, 4_000, 4)).toBe(false);
    expect(undoLive(u, 2_000, 5)).toBe(false);
    expect(undoLive(null, 0, 0)).toBe(false);
  });
});

describe('pedals (plan L6)', () => {
  const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, ...mods });

  it('← → and Page Up / Down step; Up / Down / Space stay scrolling; shortcuts are left alone', () => {
    expect(pedalStep(key('ArrowRight'))).toBe(1);
    expect(pedalStep(key('PageDown'))).toBe(1);
    expect(pedalStep(key('ArrowLeft'))).toBe(-1);
    expect(pedalStep(key('PageUp'))).toBe(-1);
    expect(pedalStep(key('ArrowDown'))).toBeNull();
    expect(pedalStep(key(' '))).toBeNull();
    expect(pedalStep(key('ArrowRight', { metaKey: true }))).toBeNull();
  });

  it('not while typing, nor in a sheet on top (the live screen’s own dialog is fine)', () => {
    const input = document.createElement('input');
    expect(pedalTargetFree(input)).toBe(false);
    const sheet = document.createElement('div');
    sheet.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    sheet.appendChild(button);
    expect(pedalTargetFree(button)).toBe(false);
    // A page announced as a dialog (lib/pageLayers) is no sheet: its own keys work as before.
    sheet.setAttribute('data-bw-page', 'added');
    expect(pedalTargetFree(button)).toBe(true);
    sheet.removeAttribute('data-bw-page');
    sheet.setAttribute('data-bw-stage', '');
    expect(pedalTargetFree(button)).toBe(true);
    expect(pedalTargetFree(null)).toBe(true);
  });
});

describe('what is over Live', () => {
  const dialog = (html: string) => (document.body.insertAdjacentHTML('beforeend', html), document.body.lastElementChild!);
  afterEach(() => {
    document.body.innerHTML = '';
    vi.restoreAllMocks();
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });
  it('one of its own screens, or the page it is in, is no sheet; Options, a confirm are, till they are gone', () => {
    const rects = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    expect(sheetOverLive()).toBe(false);
    dialog('<div aria-modal="true" data-bw-stage></div>');
    dialog('<div aria-modal="true" data-regia-full></div>');
    dialog('<div aria-modal="true" class="bw-song-only"></div>');
    expect(sheetOverLive()).toBe(false);
    const sheet = dialog('<div role="alertdialog" aria-modal="true"></div>');
    expect(sheetOverLive()).toBe(true);
    // On its way out, or hidden: nobody sees it.
    rects.mockImplementation(function (this: Element) { return (this === sheet ? [] : [{}]) as unknown as DOMRectList; });
    expect(sheetOverLive()).toBe(false);
  });
  /** Layers from the bottom up, each over the whole screen or a part of it, as the browser sees them. */
  const drawn = (...layers: [html: string, box?: [number, number, number, number]][]) => {
    const els = layers.map(([html]) => dialog(html));
    const boxOf = (el: Element) => layers[els.findIndex((x) => x.contains(el))]?.[1] ?? [0, 0, window.innerWidth, window.innerHeight];
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const [x, y, w, h] = boxOf(this);
      return { left: x, top: y, right: x + w, bottom: y + h, width: w, height: h } as DOMRect;
    });
    document.elementsFromPoint = (x, y) => [...els].reverse().filter((e) => { const [l, t, w, h] = boxOf(e); return x >= l && x <= l + w && y >= t && y <= t + h; }).flatMap((e) => (e.firstElementChild ? [e.firstElementChild, e] : [e]));
    return els.map((e) => isUnder(e.firstElementChild ?? e));
  };
  const FIXED = 'style="position:fixed"';
  const STAGE = `<div ${FIXED} aria-modal="true" data-bw-stage><i></i></div>`;
  it('a screen covered by another isn’t the one seen; a message over it hides nothing', () => {
    expect(drawn([STAGE], [`<div ${FIXED} aria-modal="true" data-regia-full><i></i></div>`], ['<p>Saved</p>', [100, 100, 200, 40]]).slice(0, 2)).toEqual([true, false]);
  });
  it('Laptop pose: the two halves say they are no dialog, and are what is read all the same', () => {
    expect(drawn([STAGE], [`<div ${FIXED} class="bw-fold-split"><i></i></div>`])).toEqual([true, false]);
  });
  it('a sheet over the lower half keeps the pedal, wherever it came from', () => {
    const { innerWidth: w, innerHeight: h } = window;
    expect(drawn([STAGE], [`<div ${FIXED} class="bw-fold-split"><i></i></div>`], [`<div ${FIXED} aria-modal="true"><i></i></div>`, [0, h / 2, w, h / 2]])).toEqual([true, true, false]);
  });
  it('a pedal that rests reaches nobody; a field and a button’s Space keep their keys', () => {
    const got = vi.fn();
    window.addEventListener('keydown', got);
    const send = (key: string, on: Element = document.body) => {
      const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      on.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const [a, b] = [restPedals(), restPedals()];
    expect([send('PageDown'), send('ArrowLeft'), send(' ')]).toEqual([true, true, true]);
    expect(got).not.toHaveBeenCalled();
    expect([send('ArrowLeft', dialog('<input>')), send(' ', dialog('<button></button>')), send('Escape')]).toEqual([false, false, false]);
    a();
    a();
    expect(send('PageDown')).toBe(true);
    b();
    expect(send('PageDown')).toBe(false);
    expect(got).toHaveBeenCalledTimes(4);
    window.removeEventListener('keydown', got);
  });
});

describe('sideways room', () => {
  it('finds the scroller the touch is in and how far it can go each way', () => {
    const root = document.createElement('div');
    const wide = document.createElement('div');
    wide.style.overflowX = 'auto';
    const cell = document.createElement('span');
    wide.appendChild(cell);
    root.appendChild(wide);
    document.body.appendChild(root);
    Object.defineProperty(wide, 'scrollWidth', { value: 900 });
    Object.defineProperty(wide, 'clientWidth', { value: 300 });
    wide.scrollLeft = 100;
    expect(sidewaysRoom(cell, root)).toEqual({ left: 100, right: 500 });
    expect(sidewaysRoom(root, root)).toBeNull();
    root.remove();
  });
});
