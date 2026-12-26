import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

// Review 12-20 of the urgent quote fixes (#294, #129): the lineup of a saved
// quote and its fee. Made-up band (New York area).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// The band's own list (not the app's defaults): $250 a musician, the roster's
// own fees not used (a fee typed in the quote still is).
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  // One answer, always the same object (a new one each time reloads the list without end).
  const list = {
    ...real.DEFAULT_BAND_PRICING,
    pricing_mode: 'per_musician',
    base_musician_rate: 250,
    core_member_rate: 250,
    use_roster_member_fees: false,
    band_markup_type: 'none',
    band_markup_value: 0,
    seasonal_pricing_enabled: false,
  };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';

afterEach(cleanup);

const U = { leo: 'a0000000-0000-4000-8000-000000000001', marta: 'a0000000-0000-4000-8000-000000000002', ava: 'a0000000-0000-4000-8000-000000000009' };
const roster = [
  { id: 'bm-leo', user_id: U.leo, name: 'Leo M.', instrument: 'Vocals', fee: '' },
  { id: 'bm-marta', user_id: U.marta, name: 'Marta C.', instrument: 'Drums', fee: '' },
];
type SavedRow = { id: string; userId?: string; name: string; fee?: number | null; isExternal?: boolean };
const saved = (musicians: SavedRow[], baseFee: number) => ({
  id: 'q-gala',
  quoteNumber: 'Q-2026-0013',
  status: 'DRAFT' as const,
  clientName: 'Northwind Conferences',
  eventName: 'Year-end gala',
  eventType: 'corporate' as const,
  eventDate: '2027-01-07',
  eventTimeStart: '19:00',
  venueName: 'Liberty Hall',
  venueCity: 'Jersey City',
  currency: 'USD',
  vatRate: 0,
  vatExempt: true,
  baseFee,
  validUntil: '2027-01-30',
  musicians: musicians.map((m) => ({ instrument: 'Drums', isExternal: false, ...m })),
});

const openLineup = async (quote: object) => {
  render(<QuoteCreationWizard initialData={quote as never} bandMembers={roster as never} onClose={vi.fn()} onCreate={vi.fn()} />);
  await screen.findByText('Editing');
  fireEvent.click(screen.getAllByRole('button', { name: /^Lineup & extra sets/ })[0]);
  // The roster's fees come from the band's list: Customize waits for it.
  const customize = await screen.findByRole('button', { name: /customize/i });
  await vi.waitFor(() => expect((customize as HTMLButtonElement).disabled).toBe(false));
  return customize;
};
const recalcRow = () => screen.queryByTestId('quote-fee-recalculate');

describe('a quote saved with someone twice (review #3)', () => {
  it('reopened, the copy is gone and the fee it inflated offers Recalculate', async () => {
    const marta = { id: U.marta, userId: U.marta, name: 'Marta C.', fee: 250 };
    await openLineup(saved([{ id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 }, marta, marta], 750));
    const row = await vi.waitFor(() => {
      const r = recalcRow();
      if (!r) throw new Error('no Recalculate row');
      return r;
    });
    expect(row.textContent).toContain('$500');
  });
});

describe('Recalculate prices the lineup as the automatic fee does (review #4)', () => {
  it('a musician fee typed in the quote counts in the price it offers', async () => {
    const customize = await openLineup(
      saved([{ id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 }, { id: U.marta, userId: U.marta, name: 'Marta C.', fee: 250 }], 3800),
    );
    fireEvent.click(customize);
    fireEvent.change(await screen.findByLabelText('Fee for Marta C.'), { target: { value: '400' } });
    const row = await vi.waitFor(() => {
      const r = recalcRow();
      if (!r) throw new Error('no Recalculate row');
      return r;
    });
    // Leo $250 + Marta $400, as the fee follows a typed musician fee without a fee set by hand.
    expect(row.textContent).toContain('$650');
  });
});

describe('someone who left the band (review #8)', () => {
  it('is in the list, ticked, and a tap takes them out of the quote', async () => {
    const customize = await openLineup(
      saved([{ id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 }, { id: U.ava, userId: U.ava, name: 'Ava K.', fee: 250 }], 500),
    );
    expect(screen.getByText('2 of 3 selected')).toBeTruthy();
    fireEvent.click(customize);
    const list = screen.getByRole('list');
    const ava = within(list).getByRole('checkbox', { name: /Ava K\./ });
    expect(ava.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(ava);
    expect(within(list).queryByRole('checkbox', { name: /Ava K\./ })).toBeNull();
    expect(screen.getByText('1 of 2 selected')).toBeTruthy();
  });
});

// Second review LOW 5: a musician fee typed in an earlier session (saved, not the
// automatic one) still counts in Recalculate when the quote is reopened.
describe('a quote reopened with a musician fee typed before (second review #5)', () => {
  it('Recalculate prices the lineup with the saved typed fee', async () => {
    const customize = await openLineup(
      // Third review: the saved fee followed the typed fees (Leo $250 + Marta $400).
      saved([{ id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 }, { id: U.marta, userId: U.marta, name: 'Marta C.', fee: 400 }], 650),
    );
    fireEvent.click(customize);
    fireEvent.click(within(screen.getByRole('list')).getByRole('checkbox', { name: /Leo M\./ }));
    const row = await vi.waitFor(() => {
      const r = recalcRow();
      if (!r) throw new Error('no Recalculate row');
      return r;
    });
    // Marta alone, at the $400 typed in the earlier session (not the list's $250).
    expect(row.textContent).toContain('$400');
  });
});

// Third review of the check above: only fees that were really typed count.
describe('saved musician fees that were not typed (third review)', () => {
  const recalcAfter = async (quote: object, tap: RegExp) => {
    const customize = await openLineup(quote);
    fireEvent.click(customize);
    fireEvent.click(within(screen.getByRole('list')).getByRole('checkbox', { name: tap }));
    return vi.waitFor(() => {
      const r = recalcRow();
      if (!r) throw new Error('no Recalculate row');
      return r.textContent || '';
    });
  };
  // MEDIUM: a saved row without a fee (none, null, 0) is not a typed fee.
  it('rows saved without a fee: Recalculate prices the lineup at the list rate', async () => {
    const text = await recalcAfter(
      saved([
        { id: U.leo, userId: U.leo, name: 'Leo M.', fee: undefined },
        { id: U.ava, userId: U.ava, name: 'Ava K.', fee: 0 },
      ], 3800),
      /Marta C\./,
    );
    // Leo, Ava and Marta at $250 each.
    expect(text).toContain('$750');
  });
  // LOW 1: fees saved at an older rate ($200, now $250) under a fee set by hand were
  // never typed: the saved fee did not follow them.
  it('fees saved at an older rate under a fee set by hand: Recalculate uses the current rate', async () => {
    const text = await recalcAfter(
      saved([
        { id: U.leo, userId: U.leo, name: 'Leo M.', fee: 200 },
        { id: U.ava, userId: U.ava, name: 'Ava K.', fee: 200 },
      ], 3800),
      /Marta C\./,
    );
    expect(text).toContain('$750');
  });
  // LOW 2: an external musician is not in the lineup's price, so it never decides whether
  // the members' saved fees were typed.
  it('an external musician does not make the members\u2019 saved fees count as typed', async () => {
    const text = await recalcAfter(
      saved([
        { id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 },
        { id: U.marta, userId: U.marta, name: 'Marta C.', fee: 400 },
        { id: 'ext-joe', name: 'Joe R.', fee: 300, isExternal: true },
      ], 950),
      /Leo M\./,
    );
    // Marta alone at the list's $250: $950 never followed the lineup (Leo + Marta).
    expect(text).toContain('$250');
  });
});

// Block 7 (known low "older rate fees count as typed"): the quote saves whether a
// musician fee was typed; a reopened quote goes by that, never by a guess.
describe('the saved "fees typed" flag decides, not the guess', () => {
  const recalcAfter = async (quote: object, tap: RegExp) => {
    const customize = await openLineup(quote);
    fireEvent.click(customize);
    fireEvent.click(within(screen.getByRole('list')).getByRole('checkbox', { name: tap }));
    return vi.waitFor(() => {
      const r = recalcRow();
      if (!r) throw new Error('no Recalculate row');
      return r.textContent || '';
    });
  };
  it('typed: fees under a fee set by hand still price the lineup', async () => {
    const text = await recalcAfter(
      {
        ...saved([
          { id: U.leo, userId: U.leo, name: 'Leo M.', fee: 200 },
          { id: U.ava, userId: U.ava, name: 'Ava K.', fee: 200 },
        ], 3800),
        musicianFeesTyped: true,
      },
      /Marta C\./,
    );
    // Leo $200 and Ava $200 as typed, Marta at the list's $250.
    expect(text).toContain('$650');
  });
  it('not typed: fees the saved fee followed are the list’s, priced at today’s rate', async () => {
    const text = await recalcAfter(
      {
        ...saved([
          { id: U.leo, userId: U.leo, name: 'Leo M.', fee: 250 },
          { id: U.marta, userId: U.marta, name: 'Marta C.', fee: 400 },
        ], 650),
        musicianFeesTyped: false,
      },
      /Leo M\./,
    );
    // Marta alone at the list's $250, not the $400 saved at an older rate.
    expect(text).toContain('$250');
    expect(text).not.toContain('$400');
  });
});
