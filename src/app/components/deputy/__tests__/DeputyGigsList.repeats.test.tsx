/**
 * Review of the #743 fixes, M1: the sub's list in the app says a rehearsal
 * repeats, says it is a new date, and never adds a series as one date.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DeputyGigCard } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: vi.fn(),
}));
vi.mock('@/lib/services/rehearsalSubs', () => ({
  getRehearsalExtras: async () => ({ data: null }),
  listSubPolls: async () => ({ data: [] }),
  answerSubPoll: vi.fn(),
}));

const gig = (over: Partial<DeputyGig> = {}): DeputyGig => ({
  id: 'r1', token: 't1', status: 'pending', deputy_name: 'Sam Rivera', role: 'Bass', fee: null, currency: 'USD', reply_note: null,
  responded_at: null, band_name: 'The Hudson Line', event_title: 'Rehearsal', event_type: 'rehearsal', event_date: '2027-01-05',
  start_time: '19:00', end_time: '21:00', load_in_time: null, soundcheck_time: null, venue_name: 'Blackbox Studios', venue_city: 'Queens',
  venue_address: null, event_cancelled: false, changes: [], before: {}, closed: false, for_title: 'Rooftop Session', setlist: [],
  ...over,
});
const show = (g: DeputyGig) => render(<DeputyGigCard gig={g} onChanged={() => {}} />);

describe('a repeating rehearsal in the sub’s list', () => {
  it('says how often and until when', () => {
    show(gig({ repeats: { freq: 'weekly', every: 1, until: '2027-03-12' } }));
    expect(screen.getByText('Repeats')).toBeTruthy();
    expect(screen.getByText('Every week until Friday, March 12')).toBeTruthy();
  });

  it('every two weeks and every month, with no end', () => {
    show(gig({ repeats: { freq: 'weekly', every: 2, until: null } }));
    expect(screen.getByText('Every 2 weeks')).toBeTruthy();
    show(gig({ id: 'r2', repeats: { freq: 'monthly', every: 1, until: null } }));
    expect(screen.getByText('Every month')).toBeTruthy();
  });

  it('says it is a new date while the answer is open', () => {
    show(gig({ new_date: true }));
    expect(screen.getByText('This is a new date. Can you make this one?')).toBeTruthy();
  });

  it('a gig moved after their yes asks again, and says why (walk B2)', () => {
    show(gig({ event_type: 'gig', new_date: true }));
    expect(screen.getByText('This is a new date. Can you make this one?')).toBeTruthy();
    show(gig({ id: 'r2', event_type: 'gig', new_time: true }));
    expect(screen.getByText('The time changed. Can you still make it?')).toBeTruthy();
    show(gig({ id: 'r3', event_type: 'gig', new_date: true, status: 'available' }));
    expect(screen.getAllByText('This is a new date. Can you make this one?')).toHaveLength(1);
  });

  it('offers no one-date Google Calendar entry for a series, and keeps the file', () => {
    show(gig({ status: 'available', repeats: { freq: 'weekly', every: 1, until: null }, gig_calendar_token: 'a'.repeat(64) }));
    expect(screen.queryByRole('button', { name: 'Google Calendar' })).toBeNull();
  });

  it('keeps it for one date, with no repeat row', () => {
    show(gig({ status: 'available' }));
    expect(screen.getByRole('button', { name: 'Google Calendar' })).toBeTruthy();
    expect(screen.queryByText('Repeats')).toBeNull();
  });
});
