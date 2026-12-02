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

/** The nowrap span that holds `word`, if any (the title keeps it on one line). */
const nowrapHolding = (heading: HTMLElement, word: string) =>
  Array.from(heading.querySelectorAll('span')).find((s) => s.textContent === word && s.className.includes('whitespace-nowrap'));

describe('a hyphenated word in a title stays on one line', () => {
  // On a closed Duo the sheet title read "EXPORTS & YEAR-" / "END".
  it('in a sheet title', () => {
    render(
      <BwSheet open onClose={() => {}} title="Exports & year-end">
        <p>Body</p>
      </BwSheet>,
    );
    const h = screen.getByRole('heading', { name: 'Exports & year-end' });
    expect(nowrapHolding(h, 'year-end')).toBeTruthy();
    // The other words still wrap normally.
    expect(nowrapHolding(h, 'Exports')).toBeUndefined();
  });

  it('in a screen title', () => {
    render(<ScreenHeader title="Set-list & sound-check" />);
    const h = screen.getByRole('heading', { name: 'Set-list & sound-check' });
    expect(nowrapHolding(h, 'Set-list')).toBeTruthy();
    expect(nowrapHolding(h, 'sound-check')).toBeTruthy();
  });

  it('leaves a title without hyphens and a non-string title untouched', () => {
    render(<ScreenHeader title="Money" />);
    expect(screen.getByRole('heading', { name: 'Money' }).querySelector('span')).toBeNull();
    cleanup();
    render(<ScreenHeader title={<em>Live - now</em>} />);
    expect(screen.getByRole('heading', { name: 'Live - now' }).querySelector('span')).toBeNull();
  });
});
