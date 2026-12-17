import { describe, it, expect, vi, beforeEach } from 'vitest';

const from = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: vi.fn(), from: (t: string) => from(t) },
  getSafeUser: async () => ({ data: { user: { id: 'me' } } }),
}));

import { createEvent } from '../events';
import { setActiveCurrency } from '@/lib/currency';

/** Chainable query stub that records insert payloads. */
const inserts: unknown[] = [];
const query = (result: unknown) => {
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void) => res(result);
      return (...args: unknown[]) => {
        if (prop === 'insert') inserts.push(args[0]);
        return q;
      };
    },
  });
  return q;
};

beforeEach(() => {
  from.mockReset();
  inserts.length = 0;
  setActiveCurrency(null, null, true);
  from.mockImplementation(() => query({ data: { id: 'e1' }, error: null }));
});

describe('createEvent payload', () => {
  it('keeps "Fee TBD" from the wizard', async () => {
    await createEvent({ band_id: 'b1', title: 'Wedding', event_type: 'wedding', payment_status: 'tbd' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', event_type: 'wedding', payment_status: 'tbd' });
  });

  it('leaves payment_status to the column default when not set', async () => {
    await createEvent({ band_id: 'b1', title: 'Club night' });
    expect(inserts[0]).not.toHaveProperty('payment_status');
  });

  // Codex 11-22: the date on hold made with a USD quote was created in the
  // column's default (EUR) until the quote was edited: the currency its
  // caller passes was dropped here.
  it('sends the currency it is given (a USD quote’s date on hold is in USD)', async () => {
    await createEvent({ band_id: 'b1', title: 'Rooftop wedding', status: 'tentative', fee: 4200, currency: 'USD' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', status: 'tentative', fee: 4200, currency: 'USD' });
  });

  // Hub 12-17: every event of a USD band was stored in the column's default
  // (EUR), so its fee notices read "250,00 €". A gig is in its band's currency.
  it('a gig with no currency named is in its band’s currency', async () => {
    setActiveCurrency('USD', 'b1', true);
    await createEvent({ band_id: 'b1', title: 'Club night', fee: 250 });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', currency: 'USD' });
    await createEvent({ band_id: 'b1', title: 'Rehearsal', event_type: 'rehearsal', currency: '' });
    expect(inserts[1]).toMatchObject({ currency: 'USD' });
    // A currency its caller names (a quote's) still wins.
    await createEvent({ band_id: 'b1', title: 'Rooftop wedding', currency: 'GBP' });
    expect(inserts[2]).toMatchObject({ currency: 'GBP' });
  });

  it('another band than the one on screen (a queued create): left to the server, which knows that band', async () => {
    setActiveCurrency('USD', 'b1', true);
    await createEvent({ band_id: 'b2', title: 'Club night' });
    expect(inserts[0]).not.toHaveProperty('currency');
    setActiveCurrency(null, null, true);
    await createEvent({ band_id: 'b1', title: 'Club night', currency: '' });
    expect(inserts[1]).not.toHaveProperty('currency');
  });

  // 258: "Only this date" without 195 (rehearsalSkip's fallback, the demo)
  // made a copy that didn't name its series, so it was a stray one-off.
  it('sends the series a one-date copy belongs to', async () => {
    await createEvent({ band_id: 'b1', title: 'Weekly rehearsal', event_type: 'rehearsal', parent_event_id: 'series-1' });
    expect(inserts[0]).toMatchObject({ band_id: 'b1', parent_event_id: 'series-1' });
    await createEvent({ band_id: 'b1', title: 'Club night' });
    expect(inserts[1]).not.toHaveProperty('parent_event_id');
  });
});
