import { describe, it, expect, afterEach } from 'vitest';
import { renderHook, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { useDockAway } from '../useDockAway';

const flag = () => document.documentElement.hasAttribute('data-bw-form-open');

describe('useDockAway', () => {
  afterEach(() => cleanup());

  it('marks the page while a form is open and clears it when the form closes', () => {
    const { rerender, unmount } = renderHook(({ on }) => useDockAway(on), { initialProps: { on: false } });
    expect(flag()).toBe(false);
    rerender({ on: true });
    expect(flag()).toBe(true);
    rerender({ on: false });
    expect(flag()).toBe(false);
    rerender({ on: true });
    unmount();
    expect(flag()).toBe(false);
  });

  it('keeps the dock away until the last open form closes', () => {
    const a = renderHook(() => useDockAway(true));
    const b = renderHook(() => useDockAway(true));
    a.unmount();
    expect(flag()).toBe(true);
    b.unmount();
    expect(flag()).toBe(false);
  });

  it('has its rule in the stylesheet: the tab bar on a phone, the Deck bar in Laptop pose', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/index.css'), 'utf8');
    expect(css).toContain(':root[data-bw-form-open]:not([data-bw-wide]) .bw-nav-bar');
    expect(css).toContain(':root[data-bw-form-open][data-bw-posture="tabletop"] .bw-duo-rail');
  });
});
