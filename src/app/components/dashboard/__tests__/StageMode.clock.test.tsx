import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageStep } from '../StageMode';
import { setLocalePref } from '@/lib/i18n';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const steps: StageStep[] = [
  { label: 'Load in', time: '17:00', display: '5 PM' },
  { label: 'Soundcheck', time: '18:30', display: '6:30 PM' },
  { label: 'Show', time: '21:00', display: '9 PM' },
];

/** One clock per language (U1.8): the run of show in Live too, as on the event page. */
describe('Live run of show clock', () => {
  it('English reads the 12-hour clock', () => {
    render(<StageMode title="Aurora Rooftop, Brooklyn" dateLabel="Mon, Nov 30" steps={steps} songs={[]} onClose={vi.fn()} />);
    for (const time of ['5 PM', '6:30 PM', '9 PM']) expect(screen.getAllByText(time).length).toBeGreaterThan(0);
    expect(screen.queryByText('17:00')).toBeNull();
  });

  it('other languages keep the 24-hour clock', async () => {
    await setLocalePref('it');
    try {
      render(<StageMode title="Aurora Rooftop, Brooklyn" dateLabel="lun 30 nov" steps={steps} songs={[]} onClose={vi.fn()} />);
      expect(screen.getAllByText('18:30').length).toBeGreaterThan(0);
    } finally {
      await setLocalePref('en');
    }
  });
});
