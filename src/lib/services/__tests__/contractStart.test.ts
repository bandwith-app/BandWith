/** Dec 22: the accepted quotes' terms by gig: the newest quote of each gig, and a failed read is an error, not "no quote". */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({ quotes: vi.fn(), priv: vi.fn() }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), getQuotes: h.quotes }));
vi.mock('@/lib/services/eventPrivate', async (orig) => ({ ...(await orig<typeof import('@/lib/services/eventPrivate')>()), getEventPrivate: h.priv }));
vi.mock('../acceptedVersion', () => ({ readAcceptedVersions: async () => ({}), acceptedView: async () => ({ patch: {}, apart: [] }) }));

import { fullDate } from '@/lib/contractForm';
import { todayLocal } from '@/lib/dates';
import { quoteTermsByGig } from '../contractStart';

const quote = (id: string, gig: string | null, total: number) => ({ id, band_id: 'b-1', converted_to_event_id: gig, status: 'accepted', total, currency: 'USD', deposit_required: true, deposit_percentage: 30, event_date: '2027-01-16', venue_name: 'Glenwood Manor' });

beforeEach(() => {
  h.quotes.mockReset();
  h.priv.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('quoteTermsByGig', () => {
  it('asks for the accepted ones; a gig’s newest quote counts, one with no gig is left out', async () => {
    h.quotes.mockResolvedValue({ data: [quote('q-3', 'g-1', 3600), quote('q-2', 'g-1', 2000), quote('q-1', null, 900)], error: null });
    const terms = await quoteTermsByGig('b-1');
    expect(h.quotes).toHaveBeenCalledWith('b-1', { status: 'accepted' });
    expect(Object.keys(terms)).toEqual(['g-1']);
    expect(terms['g-1'].fee).toBe('$3,600');
  });

  it('the deposit stated is the one agreed; what came in is a line of its own, with its day', async () => {
    h.quotes.mockResolvedValue({ data: [quote('q-1', 'g-1', 3600)], error: null });
    h.priv.mockResolvedValue({ data: [{ event_id: 'g-1', private: { deposit_paid: true, deposit_amount: 900 } }], error: null });
    const terms = (await quoteTermsByGig('b-1'))['g-1'];
    expect(terms.deposit).toBe('30% · $1,080');
    expect(terms.notes).toContain('A deposit of 30% ($1,080) confirms the booking; the balance of $2,520');
    expect(terms.notes).toContain(`Received as of ${fullDate(todayLocal())}: $900.`);
    // Only $720 of it came in, as an admin said.
    h.priv.mockResolvedValue({ data: [{ event_id: 'g-1', private: { deposit_paid: true, deposit_amount: 900, payment_status: 'partial', paid_amount: null, kept_amount: 720 } }], error: null });
    expect((await quoteTermsByGig('b-1'))['g-1'].notes).toContain(': $720.');
    // Nothing came in: no line.
    h.priv.mockResolvedValue({ data: [{ event_id: 'g-1', private: { deposit_paid: false, deposit_amount: 1080 } }], error: null });
    expect((await quoteTermsByGig('b-1'))['g-1'].notes).not.toContain('Received as of');
  });

  it('more than the deposit came in: only what is left is due, and no balance is asked once it is all there', async () => {
    h.quotes.mockResolvedValue({ data: [quote('q-1', 'g-1', 3600)], error: null });
    const with_ = async (amount: number) => {
      h.priv.mockResolvedValue({ data: [{ event_id: 'g-1', private: { deposit_paid: true, deposit_amount: amount } }], error: null });
      return (await quoteTermsByGig('b-1'))['g-1'].notes;
    };
    expect(await with_(2000)).toContain('A deposit of 30% ($1,080) confirms the booking; the balance of $1,600 is due');
    for (const all of [3600, 3800]) {
      const notes = await with_(all);
      expect(notes).toContain('A deposit of 30% ($1,080) confirms the booking.');
      expect(notes).not.toContain('balance');
    }
  });

  it('not read: it throws', async () => {
    h.quotes.mockResolvedValue({ data: null, error: new Error('offline') });
    await expect(quoteTermsByGig('b-1')).rejects.toThrow('offline');
  });
});
