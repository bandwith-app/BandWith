/**
 * Walk 9, G1: one date of a weekly rehearsal I can't make (355). The day's panel said nothing of it, and my row
 * counted it among the dates after this one ("then Jan 5, Jan 12").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: async () => new Set() }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';

const out = { goingCount: 1, bookedUserIds: ['other'], myAnswer: 'out' as const };
const weekly = {
  id: 'r', eventId: 'r', title: 'Weekly rehearsal', status: 'REHEARSAL', eventType: 'rehearsal', color: 'rehearsal', price: '0', members: ['ME', 'LM'], goingCount: 2,
  band_id: 'b1', band_name: 'Hudson Line', location: 'Blackbox Studios', date: '2026-12-01', time: '19:00', endTime: '22:00', myAnswer: 'in',
  is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 },
  onNight: { '2026-12-29': out, '2027-01-12': out },
} as unknown as EventData;

const view = (event: EventData = weekly) =>
  render(<EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]} allEvents={[event]} rawEvents={[event]} onEventClick={() => {}} currentUserId="me" isAdmin={false} />);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 28, 12, 0));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('a date of a weekly rehearsal I can’t make', () => {
  it('is not among the ones after it in my row: the next I can make are', () => {
    view();
    const row = screen.getByTestId('series-card');
    expect(row.getAttribute('data-date')).toBe('2026-12-29');
    expect(row.textContent).toContain('then Jan 5, Jan 19');
  });
  it('says so in the day’s panel, and in the name of its day', () => {
    view();
    const day = screen.getAllByRole('button', { name: /Tuesday, December 29/ })[0];
    expect(day.getAttribute('aria-label')).toContain("You can't make it");
    fireEvent.click(day);
    expect(within(screen.getByTestId('day-picker')).getByText("You can't make it")).toBeTruthy();
  });
  it('one I make says nothing of it', () => {
    view({ ...weekly, onNight: { '2027-01-12': out } } as EventData);
    fireEvent.click(screen.getAllByRole('button', { name: /Tuesday, December 29/ })[0]);
    expect(within(screen.getByTestId('day-picker')).queryByText(/You can't make it/)).toBeNull();
    expect(screen.getByTestId('series-card').textContent).toContain('then Jan 5, Jan 19');
  });
});
