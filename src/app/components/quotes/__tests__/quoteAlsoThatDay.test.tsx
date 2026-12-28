/** F3: a quote for a night the band is booked already says so: on the form, before Send, beside Accepted. New York. */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, act, renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ rows: [] as object[], asked: [] as unknown[][] }));
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/supabase', () => ({
  getSafeUser: vi.fn(),
  supabase: {
    rpc: vi.fn(async () => ({ data: null, error: null })),
    from: (table: string) => {
      const q: any = new Proxy({}, {
        get: (_t, p) =>
          p === 'then'
            ? (ok: (v: unknown) => void) => ok({ data: table === 'events' ? h.rows : null, error: null })
            : (...a: unknown[]) => (p === 'eq' && table === 'events' && h.asked.push(a), q),
      });
      return q;
    },
  },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, bands: [], refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  return { ...real, getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' })) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('../QuoteClientLink', () => ({ QuoteClientLink: (p: { answeredElsewhere?: React.ReactNode }) => <>{p.answeredElsewhere}</> }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
vi.setConfig({ testTimeout: 30_000 });

import { useAlsoThatDay } from '@/app/components/event/useAlsoThatDay';
import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { QuoteDetailModal } from '../QuoteDetailModal';

const wedding = { id: 'w1', title: 'Hudson Valley Wedding', event_date: '2027-01-02', start_time: '20:30:00', status: 'confirmed', event_type: 'wedding' };
const said = 'Also that day: Hudson Valley Wedding · 8:30 PM';
const quote = { id: '33333333-3333-4333-8333-333333333333', bandId: 'b1', quoteNumber: 'Q-2027-0001', status: 'SENT', clientName: 'Sarah Miller', eventTitle: 'Winter Party', eventDate: '2027-01-02', currency: 'USD', total: 3500, musicians: [], convertedToEventId: '44444444-4444-4444-8444-444444444444' } as any;

beforeEach(() => {
  h.rows = [wedding];
  h.asked = [];
});
afterEach(cleanup);

describe('the night is taken', () => {
  it('on the form, under the date', async () => {
    render(<QuoteCreationWizard initialData={{ ...quote, id: 'q1', status: 'DRAFT' }} onClose={vi.fn()} onCreate={vi.fn()} />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 60))));
    expect((await screen.findByTestId('quote-also-that-day')).textContent).toBe(said);
    expect(h.asked).toEqual(expect.arrayContaining([['band_id', 'b1'], ['event_date', '2027-01-02']]));
  });
  it.each([
    ['SENT', 'quote-answer-also-that-day'],
    ['DRAFT', 'quote-send-also-that-day'],
  ])('on the quote, %s', async (status, id) => {
    render(<QuoteDetailModal quote={{ ...quote, status }} onClose={vi.fn()} onSetOutcome={vi.fn()} onSend={vi.fn()} />);
    expect((await screen.findByTestId(id)).textContent).toBe(said);
  });
  it('answered: nothing left to warn about', async () => {
    render(<QuoteDetailModal quote={{ ...quote, status: 'ACCEPTED' }} onClose={vi.fn()} onSetOutcome={vi.fn()} />);
    await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
    expect(screen.queryByText(said)).toBeNull();
  });
});

describe('what counts as taken', () => {
  const read = async (rows: object[], own?: string) => {
    h.rows = rows;
    const { result } = renderHook(() => useAlsoThatDay('b1', '2027-01-02', own));
    await waitFor(() => expect(h.asked.length).toBeGreaterThan(0));
    await act(async () => void (await new Promise((r) => setTimeout(r, 0))));
    return result.current;
  };
  it('a booked gig', async () => expect(await read([wedding])).toBe('Hudson Valley Wedding · 8:30 PM'));
  it.each([
    ['its own gig', [wedding], 'w1'],
    ['a canceled one', [{ ...wedding, status: 'cancelled' }], undefined],
    ['another offer, not booked', [{ ...wedding, status: 'tentative' }], undefined],
    ['a rehearsal', [{ ...wedding, event_type: 'rehearsal' }], undefined],
  ])('not %s', async (_n, rows, own) => expect(await read(rows, own)).toBeUndefined());
});
