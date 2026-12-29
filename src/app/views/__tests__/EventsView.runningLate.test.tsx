/** Walk 7, F1: at 12:50 AM the Calendar's Upcoming still has last night's gig, and a weekly rehearsal's late night. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: async () => new Set() }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';

const ev = (id: string, title: string, over: Record<string, unknown>) =>
  ({ id, eventId: id, title, status: 'CONFIRMED', time: '20:30', endTime: '00:30', location: '', price: '0', members: [], color: 'gig', band_id: 'b1', band_name: 'Hudson Line', ...over }) as unknown as EventData;
const gig = ev('g', 'Barn Wedding', { date: '2099-03-01' });
const weekly = ev('r', 'Basement Jam', { date: '2099-02-15', is_recurring: true, recurrence_rule: { frequency: 'weekly' }, event_type: 'rehearsal', status: 'REHEARSAL', color: 'rehearsal' });

const view = (jam = weekly) =>
  render(<EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]} allEvents={[gig, jam]} rawEvents={[gig, jam]} onEventClick={() => {}} currentUserId="me" isAdmin />);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Upcoming while the night runs late', () => {
  it('keeps both until three hours past their end', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 0, 50));
    view();
    expect(screen.getAllByText('Barn Wedding').length).toBe(1);
    // Last night's and next week's.
    expect(screen.getAllByText('Basement Jam').length).toBe(2);
  });
  it('after that the gig is gone, and the rehearsal is only next week’s', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 3, 40));
    view();
    expect(screen.queryByText('Barn Wedding')).toBeNull();
    expect(screen.getAllByText('Basement Jam').length).toBe(1);
  });
  it('355: last night’s says who couldn’t make that night, next week’s that everyone is in', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2099, 2, 2, 0, 50));
    view({ ...weekly, members: ['ME', 'LM'], goingCount: 2, onNight: { '2099-03-01': { goingCount: 1, bookedUserIds: ['me'], myAnswer: 'in' } } } as EventData);
    expect(screen.getAllByTestId('date-going').map((x) => x.textContent?.match(/\d/)?.[0])).toEqual(['1', '2']);
  });
});
