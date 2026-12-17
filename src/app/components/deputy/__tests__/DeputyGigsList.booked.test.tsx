/** Sub gigs in the app (audit 12-15 D-13, D-16, migration 253): booked, covered, the gig's setlist. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { DeputyGigsList } from '../DeputyGigsList';
import type { DeputyGig } from '@/lib/services/deputies';

vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  answerDeputyGig: vi.fn(),
}));

const gig = (over: Partial<DeputyGig> = {}): DeputyGig => ({
  id: 'g1',
  token: 't1',
  status: 'pending',
  deputy_name: 'Sam Rivera',
  role: 'Bass',
  fee: 250,
  currency: 'USD',
  reply_note: null,
  responded_at: null,
  band_name: 'The Hudson Line',
  event_title: 'Wedding in Hoboken',
  event_type: 'gig',
  event_date: '2026-12-12',
  start_time: '19:00',
  end_time: '23:00',
  load_in_time: null,
  soundcheck_time: null,
  venue_name: 'Pier 13',
  venue_city: 'Hoboken',
  venue_address: null,
  event_cancelled: false,
  changes: [],
  before: {},
  closed: false,
  ...over,
});

describe('the first yes is booked (253)', () => {
  it('a booked sub reads "You\'re booked" and sees the gig\'s setlist, in its sets', () => {
    render(
      <DeputyGigsList
        gigs={[gig({ status: 'available', covered: false, setlist: [
          { title: 'Superstition', artist: 'Stevie Wonder', key: 'Ebm', bpm: 100, set: 1 },
          { title: 'September', artist: null, key: 'A', bpm: 126, set: 2 },
        ] })]}
        onChanged={() => {}}
      />,
    );
    expect(screen.getByText("You're booked")).toBeTruthy();
    const list = screen.getByRole('list', { name: 'Setlist' });
    expect(within(list).getByText('Superstition')).toBeTruthy();
    expect(within(list).getByText('Stevie Wonder · Ebm · 100 BPM')).toBeTruthy();
    expect(within(list).getByText('Set 2')).toBeTruthy();
  });

  it('a request another sub took first reads "Already covered", with no answers', () => {
    render(<DeputyGigsList gigs={[gig({ status: 'cancelled', closed: true, covered: true })]} onChanged={() => {}} />);
    expect(screen.getByText('Already covered')).toBeTruthy();
    expect(screen.queryByText('Request withdrawn')).toBeNull();
    expect(screen.queryByRole('list', { name: 'Setlist' })).toBeNull();
  });

  it('the question says the first yes gets the gig', () => {
    render(<DeputyGigsList gigs={[gig()]} onChanged={() => {}} />);
    expect(screen.getByText('The first sub to say yes gets the gig.')).toBeTruthy();
  });
});
