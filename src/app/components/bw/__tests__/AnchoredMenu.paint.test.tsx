/**
 * Release gate 12-03, round 2 (Android WebView): with the "…" menu open, a
 * copy of its last item showed under the menu's box. The menu was a composited
 * layer twice over: a scale animation (transform) and a scroller
 * (overflow-y: auto) even when everything fit. The menu now fades in without
 * any transform and only scrolls when the screen is too short for it.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, act } from '@testing-library/react';
import { AnchoredMenu } from '../AnchoredMenu';

const anchorAt = (top: number) => {
  const b = document.createElement('button');
  document.body.appendChild(b);
  b.getBoundingClientRect = () => ({ top, bottom: top + 44, left: 300, right: 400, width: 100, height: 44, x: 300, y: top, toJSON: () => ({}) }) as DOMRect;
  return b;
};

const items = (
  <>
    <button role="menuitem">View</button>
    <button role="menuitem">Edit</button>
  </>
);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('AnchoredMenu paint', () => {
  it('opens with a fade only: no transform, no will-change on the menu', async () => {
    render(
      <AnchoredMenu anchor={anchorAt(100)} onClose={() => {}}>
        {items}
      </AnchoredMenu>,
    );
    await act(async () => {});
    const menu = screen.getByRole('menu', { hidden: true });
    for (const v of [menu.style.transform, menu.style.willChange]) expect(v === '' || v === 'none' || v === 'auto', `got "${v}"`).toBe(true);
  });

  it('is not a scroller when it fits on screen', async () => {
    render(
      <AnchoredMenu anchor={anchorAt(100)} onClose={() => {}}>
        {items}
      </AnchoredMenu>,
    );
    await act(async () => {});
    const menu = screen.getByRole('menu', { hidden: true });
    expect(menu.className).not.toMatch(/overflow-y-auto/);
    expect(menu.style.overflowY === '' || menu.style.overflowY === 'visible').toBe(true);
  });

  it('scrolls only when the screen is too short for it', async () => {
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(5000);
    render(
      <AnchoredMenu anchor={anchorAt(100)} onClose={() => {}}>
        {items}
      </AnchoredMenu>,
    );
    await act(async () => {});
    const menu = screen.getByRole('menu', { hidden: true });
    expect(menu.className).toMatch(/overflow-y-auto/);
  });
});
