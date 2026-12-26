import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BwSheet, ScreenHeader } from '../Screen';

afterEach(cleanup);

/** The box that holds `word`, if any: it moves to the next line whole, and breaks only when wider than a line ("Equipment-Kit" at 200% text, 320 px, ran off the screen). */
const boxHolding = (heading: HTMLElement, word: string) =>
  Array.from(heading.querySelectorAll('span')).find((s) => s.textContent === word && /\binline-block\b.*\bmax-w-full\b/.test(s.className));

describe('a hyphenated word in a title stays on one line', () => {
  // On a closed Duo the sheet title read "EXPORTS & YEAR-" / "END".
  it('in a sheet title', () => {
    render(
      <BwSheet open onClose={() => {}} title="Exports & year-end">
        <p>Body</p>
      </BwSheet>,
    );
    const h = screen.getByRole('heading', { name: 'Exports & year-end' });
    expect(boxHolding(h, 'year-end')).toBeTruthy();
    // The other words still wrap normally.
    expect(boxHolding(h, 'Exports')).toBeUndefined();
  });

  it('in a screen title', () => {
    render(<ScreenHeader title="Set-list & sound-check" />);
    const h = screen.getByRole('heading', { name: 'Set-list & sound-check' });
    expect(boxHolding(h, 'Set-list')).toBeTruthy();
    expect(boxHolding(h, 'sound-check')).toBeTruthy();
  });

  it('leaves a title without hyphens and a non-string title untouched', () => {
    render(<ScreenHeader title="Money" />);
    expect(screen.getByRole('heading', { name: 'Money' }).querySelector('span')).toBeNull();
    cleanup();
    render(<ScreenHeader title={<em>Live - now</em>} />);
    expect(screen.getByRole('heading', { name: 'Live - now' }).querySelector('span')).toBeNull();
  });
});
