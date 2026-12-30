/** The gig on its day (2.0): what the big line says is always true. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { GigDayCard } from '../GigDayCard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const CLOCK: Record<string, string> = { '17:00': '5 PM', '18:30': '6:30 PM', '21:00': '9 PM', '23:30': '11:30 PM' };
const card = (times: React.ComponentProps<typeof GigDayCard>['times']) =>
  render(<GigDayCard date="2026-11-16" times={times} formatTime={(x) => CLOCK[x]} venue={{ name: 'Aurora Rooftop' }} onDirections={() => {}} />);
const at = (h: number, m = 0) => vi.setSystemTime(new Date(2026, 10, 16, h, m));
const big = () => screen.getByRole('heading', { level: 2 }).textContent;

beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the big line of the day', () => {
  it('a time stays in one piece', () => {
    at(18, 25);
    card({ loadIn: '17:00', soundcheck: '18:30', show: '21:00', end: '23:30' });
    expect(big()).toBe('SOUNDCHECK 6:30\u00a0PM, in 5 min');
  });
  it('past the end: the time it was due to end, never that it ended', () => {
    at(23, 45);
    card({ show: '21:00', end: '23:30' });
    expect(screen.getByText('Planned end')).toBeTruthy();
    expect(big()).toBe('Planned end 11:30\u00a0PM');
    expect(screen.queryByText(/Ended/)).toBeNull();
  });
  it('only a load-in set, and it has passed: the load-in, never an end nobody set', () => {
    at(19);
    card({ loadIn: '17:00' });
    expect(big()).toBe('LOAD-IN 5\u00a0PM');
    expect(screen.queryByText('Planned end')).toBeNull();
  });
  it('while it is on: "On stage now" for a band, "Now" for a personal gig, as on Home', () => {
    at(22);
    card({ show: '21:00', end: '23:30' });
    expect(big()).toMatch(/^On stage now/);
    cleanup();
    render(<GigDayCard personal date="2026-11-16" times={{ show: '21:00', end: '23:30' }} formatTime={(x) => CLOCK[x]} venue={null} onDirections={() => {}} />);
    expect(big()).toMatch(/^Now/);
  });
});
