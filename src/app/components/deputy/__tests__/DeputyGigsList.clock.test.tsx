/** Deputy gigs (people-deputy-gigs capture): times in the deputy's language clock. */
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { setLocalePref } from '@/lib/i18n';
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

/** One clock per language (U1.8): a deputy in English reads 5:30 PM, not 17:30. */
describe('deputy gig times', () => {
  it('English: load-in and show on the 12-hour clock', () => {
    render(<DeputyGigsList gigs={[gig({ load_in_time: '17:30:00' })]} onChanged={() => {}} />);
    expect(screen.getAllByText('5:30 PM').length).toBeGreaterThan(0);
    expect(screen.getAllByText('7 PM–11 PM').length).toBeGreaterThan(0);
    expect(screen.queryByText(/\b(17|19|23):\d\d\b/)).toBeNull();
  });

  it('other languages keep the 24-hour clock', () => {
    void setLocalePref('it');
    try {
      render(<DeputyGigsList gigs={[gig({ load_in_time: '17:30:00' })]} onChanged={() => {}} />);
      expect(screen.getAllByText('17:30').length).toBeGreaterThan(0);
    } finally {
      void setLocalePref('en');
    }
  });
});
