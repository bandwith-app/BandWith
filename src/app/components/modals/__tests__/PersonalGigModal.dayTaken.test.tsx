import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, fireEvent, act, waitFor, screen } from '@testing-library/react';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

// 12-26: the form said nothing about a day already taken, while every other date picker does.
// Told to the person alone, from their own dates: a gig of any band, a yes as a sub, another personal date.
const m = vi.hoisted(() => ({ create: vi.fn(), update: vi.fn(), enqueue: vi.fn() }));
vi.mock('@/lib/services/events', () => ({ createPersonalGig: m.create, updatePersonalGig: m.update }));
vi.mock('@/lib/offline/syncQueue', () => ({ enqueueMutation: m.enqueue, eventChangeWaiting: async () => false, OFFLINE_SAVE_FAILED: 'BW_NOT_STORED_ON_DEVICE' }));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));

import { PersonalGigModal } from '../PersonalGigModal';
import { subClashes } from '@/lib/subHome';
import type { DeputyGig } from '@/lib/services/deputies';

const gig = { eventId: 'g1', band_id: 'b1', date: '2099-01-10', status: 'CONFIRMED', title: 'Rooftop Party' };
const own = { eventId: 'p1', date: '2099-01-11', status: 'CONFIRMED', title: 'Wedding duo' };
const asSub = subClashes([{
  id: 'q1', token: 't', status: 'available', deputy_name: 'Leo M.', role: 'Vocals', fee: 150, currency: 'USD', reply_note: null, responded_at: null,
  band_name: 'The Late Shift', event_title: 'Jazz Brunch', event_type: 'gig', event_date: '2099-01-12', start_time: '12:00:00', end_time: '15:00:00',
  load_in_time: null, soundcheck_time: null, venue_name: 'Harbor House Hotel', venue_city: 'Jersey City', venue_address: null,
  event_cancelled: false, changes: [], before: {}, closed: false,
} as DeputyGig]);
const taken = [gig, own, ...asSub] as never;
const open = (initialData: object, events = taken) =>
  render(<PersonalGigModal isOpen onClose={vi.fn()} userId="u1" existingEvents={events} initialData={initialData as never} />);

beforeEach(() => {
  m.create.mockReset().mockResolvedValue({ data: { id: 'n1' }, error: null });
});
afterEach(cleanup);

describe('New personal gig: what the day holds already, under its date', () => {
  it.each([
    ['a gig of a band', '2099-01-10', 'Jan 10 has a gig — Jan 13 is free.'],
    ['another personal date', '2099-01-11', 'Jan 11 has a personal event — Jan 13 is free.'],
    ['a yes as a sub', '2099-01-12', 'Jan 12 has a gig — Jan 13 is free.'],
  ])('%s', (_, eventDate, words) => {
    open({ title: 'Solo set', eventDate });
    expect(screen.getByRole('status').textContent).toBe(words);
  });

  it('nothing on a day with nothing, nor for the gig itself being changed', () => {
    const { unmount } = open({ title: 'Solo set', eventDate: '2099-01-20' });
    expect(screen.queryByRole('status')).toBeNull();
    unmount();
    open({ id: 'p1', title: 'Wedding duo', eventDate: '2099-01-11' });
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('a gig being changed is told of the other dates, and the free day is one tap away', () => {
    open({ id: 'p1', title: 'Wedding duo', eventDate: '2099-01-10' });
    fireEvent.click(screen.getByRole('button', { name: 'Jan 11' }));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('it only tells: the gig is saved on that day all the same', async () => {
    const { container } = open({ title: 'Solo set', eventDate: '2099-01-10' });
    expect(screen.getByRole('status')).toBeTruthy();
    await act(async () => {
      fireEvent.submit(container.ownerDocument.querySelector('form')!);
    });
    await waitFor(() => expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ eventDate: '2099-01-10' })));
  });

  it('the app hands it the person’s own dates, the same the other forms get', () => {
    const app = appSource;
    const at = app.indexOf('<PersonalGigModal ');
    expect(app.slice(at, app.indexOf('/>', at))).toContain('existingEvents={myTakenDates}');
  });
});

describe('B11: "Create a free band"', () => {
  it('only for who has none', () => {
    const { rerender } = render(<PersonalGigModal isOpen onClose={vi.fn()} userId="u1" onCreateBand={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Create a free band' })).toBeTruthy();
    rerender(<PersonalGigModal isOpen onClose={vi.fn()} userId="u1" />);
    expect(screen.queryByText(/Want to invite bandmates/)).toBeNull();
    expect(appSource).toMatch(/onCreateBand=\{uiBands\.length > 0 \? undefined : handleRequestCreateBand\}/);
  });
});
