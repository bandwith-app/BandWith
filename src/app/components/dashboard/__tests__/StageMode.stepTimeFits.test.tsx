/**
 * Release check 12-02: on the Duo closed on its side (678×466) "11:30 PM" was
 * wider than its run-of-show tile and spilled past its border. The time may
 * wrap (PM under the digits); the measured check is e2e/specs/release-cosmetics-1202.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { StageMode, type StageStep } from '../StageMode';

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
  { label: 'End', time: '23:30', display: '11:30 PM' },
];

describe('Live run of show', () => {
  it('a time wider than its tile wraps instead of spilling', () => {
    render(<StageMode title="Rooftop Session" dateLabel="Nov 16" steps={steps} songs={[]} onClose={vi.fn()} />);
    const run = screen.getByRole('list', { name: 'Run of show' });
    const time = within(run).getByText('11:30 PM');
    expect(time.className).not.toMatch(/whitespace-nowrap/);
    expect(time.className.split(/\s+/)).toContain('min-w-0');
  });
});
