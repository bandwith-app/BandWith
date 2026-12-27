import { afterEach, describe, expect, it, vi } from 'vitest';
import { classifySwipe, EDGE_PX, isUnder, lockDirection, pedalStep, pedalTargetFree, sheetOverLive, sidewaysRoom, startUndo, undoLive, UNDO_MS, type SwipeInput } from './swipeNav';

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
  it('a screen covered by another isn’t the one seen; a message over it hides nothing', () => {
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    const under = dialog('<div aria-modal="true" data-bw-stage><i></i></div>');
    const over = dialog('<div aria-modal="true" data-regia-full><i></i></div>');
    const toast = dialog('<p>Saved</p>');
    document.elementsFromPoint = () => [toast, over.firstElementChild!, over, under.firstElementChild!, under];
    expect([isUnder(under.firstElementChild!), isUnder(over.firstElementChild!)]).toEqual([true, false]);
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
