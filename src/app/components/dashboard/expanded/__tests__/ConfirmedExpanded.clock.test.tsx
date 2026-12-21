import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { ConfirmedExpanded } from '../ConfirmedExpanded';

afterEach(cleanup);

const gig = {
  id: '10000259-0000-4000-8000-000000000701',
  title: 'Hudson Valley Wedding',
  date: '2099-12-05',
  time: '20:30',
  load_in_time: '15:00',
  soundcheck_time: '16:30',
  venue_name: 'Glenwood Manor',
};

/**
 * Part U · U1.8: Home's confirmed gigs card shows its Load in / Soundcheck / Show
 * tiles as the gig page does, the digits with AM/PM in its own small label (a
 * one-line "11:30 PM" was cut to "11:30…" in a narrow tile).
 */
describe('Confirmed gigs card: time tiles', () => {
  it('English: the digits and AM/PM apart', () => {
    render(<ConfirmedExpanded bandId="band-1" onClose={vi.fn()} events={[gig as never]} />);
    for (const digits of ['3:00', '4:30', '8:30']) {
      const value = screen.getAllByText(digits, { exact: true })[0];
      expect(value.nextElementSibling?.textContent).toBe('PM');
      // Text readers (and axe's label-content-name-mismatch) read "8:30 PM", not "8:30PM".
      expect(value.parentElement?.textContent).toBe(`${digits} PM`);
    }
  });
});

// Review M4 (180): "Booked" added a gig saved in euros into the dollars, and its row read "$2,100".
describe('Confirmed gigs card: one total per currency', () => {
  it('Booked is the dollars; the euro gig is apart and reads in euros', async () => {
    const { setActiveCurrency } = await import('@/lib/currency');
    setActiveCurrency('USD', 'band-1', true);
    const events = [
      { ...gig, fee: 800, currency: 'USD' },
      { ...gig, id: '10000259-0000-4000-8000-000000000702', title: 'Festival Lyon', date: '2099-12-12', fee: 2100, currency: 'EUR' },
    ];
    render(<ConfirmedExpanded bandId="band-1" onClose={vi.fn()} events={events as never} />);
    expect(screen.getByRole('img', { name: /^Booked: / }).getAttribute('aria-label')).toBe('Booked: $800');
    expect(screen.getByTestId('confirmed-booked-other').textContent).toBe('Also on gigs in other currencies: €2,100');
    expect(screen.getByText('€2,100')).toBeTruthy();
  });
});

