/** Fourth walk U2 and U4: a night changed on its own was listed twice, and last week's rehearsal not at all. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/app/hooks/usePastReceived', () => ({ paymentsKey: () => '', usePastReceived: () => ({ depositReceived: {}, otherReceived: {}, ownConfirmed: {}, ownClosed: {}, clientReceived: {} }) }));
vi.mock('@/app/components/academy/AcademyHelpButton', () => ({ AcademyHelpButton: () => null }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { PastEventsView } from '../PastEventsView';
import type { EventData } from '@/app/components/dashboard/EventCard';

const weekly = (over: Record<string, unknown> = {}) =>
  ({ id: 1, eventId: 's', band_id: 'b1', title: 'Weekly rehearsal', status: 'REHEARSAL', date: '2026-10-26', time: '19:00', location: 'Room 2', price: '0', members: [], color: '', is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 }, ...over }) as unknown as EventData;
const own = (date: string) =>
  ({ ...weekly(), id: 2, eventId: 'own', title: 'That night', date, is_recurring: false, recurrence_rule: undefined, parentEventId: 's' }) as unknown as EventData;
const rows = () => within(screen.getByTestId('past-events')).getAllByRole('button');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 10, 16, 10, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a series in Past events', () => {
  it('one row, under its latest night, saying how many; the nights are one tap, each opens', () => {
    const open = vi.fn();
    render(<PastEventsView onClose={() => {}} allEvents={[weekly()]} onEventClick={open} />);
    expect(screen.getAllByTestId('past-events')).toHaveLength(1);
    expect(rows()).toHaveLength(1);
    expect(rows()[0].closest('[data-testid="past-events"]')!.textContent).toMatch(/Every Monday|EVERY MONDAY/i);
    expect(screen.getByTestId('past-events').textContent).toContain('3 nights');
    fireEvent.click(rows()[0]);
    const nights = within(screen.getByTestId('past-nights')).getAllByRole('button');
    expect(nights.map((n) => n.textContent)).toEqual([expect.stringContaining('Nov 9'), expect.stringContaining('Nov 2'), expect.stringContaining('Oct 26')]);
    fireEvent.click(nights[0]);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ eventId: 's', date: '2026-11-09' }));
  });

  it('a night changed on its own, the first one too, is there once', () => {
    const open = vi.fn();
    render(<PastEventsView onClose={() => {}} allEvents={[weekly({ recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-10-26'] } }), own('2026-10-26')]} onEventClick={open} />);
    expect(screen.getByTestId('past-events').textContent).toContain('3 nights');
    fireEvent.click(rows()[0]);
    const nights = within(screen.getByTestId('past-nights')).getAllByRole('button');
    expect(nights).toHaveLength(3);
    fireEvent.click(nights[2]);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'own' }));
  });

  it('a first night alone and changed: that night only', () => {
    render(<PastEventsView onClose={() => {}} allEvents={[weekly({ date: '2026-11-09', recurrence_rule: { frequency: 'weekly', interval: 1, skip_dates: ['2026-11-09'] } }), own('2026-11-09')]} onEventClick={() => {}} />);
    expect(rows()).toHaveLength(1);
    expect(screen.getByTestId('past-events').textContent).toContain('That night');
  });
});
