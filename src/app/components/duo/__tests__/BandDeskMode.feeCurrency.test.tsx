/** Final review of 1.0.37: the Duo's band desk wrote a euro gig's fee with the dollar band's sign. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { setActiveCurrency } from '@/lib/currency';
import { GigPoster, type DeskGig } from '../modes/BandDeskMode';

beforeEach(() => setActiveCurrency('USD'));
afterEach(() => {
  cleanup();
  setActiveCurrency('EUR');
});
const gig = { id: 'lyon', title: 'Festival Lyon', date: '2027-01-16', kind: 'gig', lineup: [], fee: 2000 } as unknown as DeskGig;
const shown = (currency?: string | null) => {
  render(<GigPoster gig={{ ...gig, currency }} isAdmin onOpen={() => {}} />);
  const text = screen.getByRole('article').textContent;
  cleanup();
  return text;
};

it('the fee has the gig’s own sign; none saved, the band’s', () => {
  expect(shown('EUR')).toContain('€2,000');
  expect(shown(null)).toContain('$2,000');
});
