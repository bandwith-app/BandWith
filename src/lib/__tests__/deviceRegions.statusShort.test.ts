/**
 * The Duo's clock as a block (closed or open flat, portrait) or as a full
 * column (book): screens that hide the rail (live v2) use the free column
 * below / above a block, never a full one.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { installDuoLayout } from '../deviceRegions';

function layout(vw: number, vh: number, status: { x: number; y: number; w: number; h: number; edge: 'right' | 'top' | 'bottom' }) {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: vw });
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: vh });
  window.__bwRegions = { status, division: null, viewport: { w: vw, h: vh }, hinge: { status: 'closed' } };
  installDuoLayout();
  return document.documentElement.getAttribute('data-bw-status-short');
}

afterEach(() => {
  delete window.__bwRegions;
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-bw-status-short');
});

describe('Duo clock: a block or a full column', () => {
  it('closed in portrait: a block at the top', () => {
    expect(layout(466, 678, { x: 382, y: 0, w: 84, h: 82, edge: 'right' })).toBe('top');
  });
  it('closed and turned over in landscape: a block at the bottom', () => {
    expect(layout(678, 466, { x: 594, y: 384, w: 84, h: 82, edge: 'right' })).toBe('bottom');
  });
  it('a full-height column (book): not a block', () => {
    expect(layout(951, 669, { x: 881, y: 0, w: 70, h: 669, edge: 'right' })).toBeNull();
  });
});
