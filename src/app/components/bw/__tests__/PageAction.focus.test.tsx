/** What Tab reaches is never left behind the bar at the page's foot. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { PageAction } from '../PageAction';

const rect = (top: number, bottom: number) => ({ top, bottom, height: bottom - top, left: 0, right: 320, width: 320, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
const page = (top: number, bottom: number) => {
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => { f(0); return 1; });
  render(
    <div data-testid="page" style={{ overflowY: 'auto' }}>
      <button>Paste code</button>
      <PageAction wholeScreen><button>Join band</button></PageAction>
    </div>,
  );
  const scroller = screen.getByTestId('page');
  Object.defineProperty(scroller, 'scrollHeight', { value: 900 });
  Object.defineProperty(scroller, 'clientHeight', { value: 480 });
  const target = screen.getByRole('button', { name: 'Paste code' });
  target.getBoundingClientRect = () => rect(top, bottom);
  (document.querySelector('[data-page-action]') as HTMLElement).getBoundingClientRect = () => rect(400, 480);
  return { scroller, target };
};
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('the bar at the foot and the keyboard', () => {
  it('a button reached under it comes up above it', () => {
    const { scroller, target } = page(410, 454);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    target.focus();
    expect(scroller.scrollTop).toBe(454 + 8 - 400);
  });
  it('half under it is under it', () => {
    const { scroller, target } = page(370, 414);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    target.focus();
    expect(scroller.scrollTop).toBe(22);
  });
  it('one in view stays where it is; the bar’s own button and a tap move nothing', () => {
    const seen = page(300, 344);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    seen.target.focus();
    screen.getByRole('button', { name: 'Join band' }).focus();
    expect(seen.scroller.scrollTop).toBe(0);
    cleanup();
    const tapped = page(410, 454);
    fireEvent.keyDown(document.body, { key: 'Tab' });
    fireEvent.pointerDown(tapped.target);
    tapped.target.focus();
    expect(tapped.scroller.scrollTop).toBe(0);
  });
});
