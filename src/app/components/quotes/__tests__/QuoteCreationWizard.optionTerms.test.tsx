import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Codex delta 12-17. B2: an option keeps the tax and deposit of when it was
// made; the quote saved VAT exempt with no deposit must not carry options
// that still add tax and ask a deposit (the client's page would show them).
// B1: an option with no price is never saved. Made-up client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const pricing = vi.hoisted(() => ({ load: null as null | (() => Promise<unknown>) }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return { ...real, getBandPricing: vi.fn(async () => (pricing.load ? pricing.load() : real.DEFAULT_BAND_PRICING)) };
});
// The time wheel: its value settles from scrolling, with no input event.
const picker = vi.hoisted(() => ({ props: [] as Array<{ value: string; onChange: (v: string) => void }> }));
vi.mock('@/app/components/ui/TimePicker', () => ({
  TimePicker: (p: { value: string; onChange: (v: string) => void }) => {
    picker.props.push(p);
    return null;
  },
}));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { handleBackFromStack } from '@/lib/backStack';
import type { QuotePackageOption } from '@/app/data/quotes';

afterEach(cleanup);

const option = (id: string, grossFee: number): QuotePackageOption => ({
  id, name: `${id} lineup`, label: `${id} lineup`, lineupLabel: '5 Musicians', musiciansCount: 5,
  instrumentsSummary: '', instrumentsDetail: '', instrumentsText: '',
  // Priced earlier with 20% tax and a 30% deposit.
  grossFee, discountPercent: 0, discountAmount: 0, netSubtotal: grossFee, vatRate: 20, vatAmount: grossFee * 0.2,
  totalWithVat: grossFee * 1.2, depositPercentage: 30, depositAmount: grossFee * 1.2 * 0.3,
});

const quote = (options: QuotePackageOption[], more: Record<string, unknown> = {}) => ({
  id: 'q1', quoteNumber: 'Q-2026-0042', status: 'DRAFT' as const,
  clientName: 'Maya Chen', clientEmail: 'maya@example.com', eventName: 'Chen wedding', eventType: 'wedding' as const,
  eventDate: '2027-06-12', eventTimeStart: '19:00', venueName: 'The Loft, Brooklyn', venueCity: 'Brooklyn', guestCount: 120,
  // The quote now: VAT exempt, no deposit.
  vatRate: 20, vatExempt: true, depositRequired: false, depositPercentage: 30,
  includeProposalSummary: true, quoteOptions: options, ...more,
});

/** Edit the client's name, then Back → Save (the editor's save path). */
const saveEdited = async (options: QuotePackageOption[], more: Record<string, unknown> = {}, edit?: () => void, bandMembers?: unknown[]) => {
  const onCreate = vi.fn();
  render(<QuoteCreationWizard initialData={quote(options, more) as never} bandMembers={bandMembers as never} onClose={vi.fn()} onCreate={onCreate} />);
  await screen.findByText('Editing', undefined, { timeout: 10_000 });
  fireEvent.change(await screen.findByDisplayValue('Maya Chen'), { target: { value: 'Maya Chen-Park' } });
  if (edit) {
    if (!screen.queryByText('Add option C')) fireEvent.click(screen.getByTestId('quote-terms').querySelector('h3 > button')!);
    await screen.findByText('Add option C');
    edit();
  }
  act(() => {
    handleBackFromStack();
  });
  const sheet = (await screen.findByText('Save your changes?')).closest('[role="dialog"]') as HTMLElement;
  fireEvent.click(within(sheet).getByRole('button', { name: /^save/i }));
  return onCreate;
};

describe('quote options follow the quote’s tax and deposit (Codex delta 12-17 B2)', () => {
  it('an option priced with tax and a deposit is saved without them on a VAT-exempt quote with no deposit', async () => {
    const onCreate = await saveEdited([option('opt-1', 2000), option('opt-2', 2500)]);
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = (onCreate.mock.calls[0][0] as { quoteOptions: QuotePackageOption[] }).quoteOptions;
    expect(saved.map((o) => [o.vatRate, o.vatAmount, o.totalWithVat, o.depositPercentage, o.depositAmount])).toEqual([
      [0, 0, 2000, 0, 0],
      [0, 0, 2500, 0, 0],
    ]);
    // Its own words stay.
    expect(saved[1]).toMatchObject({ id: 'opt-2', name: 'opt-2 lineup', lineupLabel: '5 Musicians', grossFee: 2500 });
  }, 20_000);
});

describe('an option with no price is not saved (Codex delta 12-17 B1)', () => {
  it('Save stops and names the option', async () => {
    const onCreate = await saveEdited([option('opt-1', 2000), option('opt-2', 0)]);
    // Block 7: the question stays open and says why (Try again), the form says it too.
    const sheet = screen.getByText('Save your changes?').closest('[role="dialog"]') as HTMLElement;
    expect(await within(sheet).findByText('Option B has no price. Enter its fee to save.')).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Try again' })).toBeTruthy();
    await new Promise((r) => setTimeout(r, 50));
    expect(onCreate).not.toHaveBeenCalled();
  }, 20_000);
});

describe('the band size and the sets saved are the ones the client reads (Dec 22)', () => {
  it('a count with nobody named is kept, never the band’s usual size; the options follow the quote’s sets', async () => {
    const onCreate = await saveEdited(
      [{ ...option('opt-1', 2000), setsCount: 3, setDurationMinutes: 45 }, option('opt-2', 2500)],
      { musicianCount: 6, musicians: [], baseFee: 2000, numberOfSets: 2, setDuration: 60 },
    );
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = onCreate.mock.calls[0][0] as { musicianCount: number; quoteOptions: QuotePackageOption[] };
    expect(saved.musicianCount).toBe(6);
    expect(saved.quoteOptions.map((o) => [o.setsCount, o.setDurationMinutes])).toEqual([[2, 60], [2, 60]]);
  }, 20_000);

  it('the options the app makes start from the quote’s count', async () => {
    const onCreate = await saveEdited([{ ...option('opt-1', 2000), auto: true, autoStep: 0 }, { ...option('opt-2', 2500), auto: true, autoStep: 1 }],
      { musicianCount: 6, musicians: [], baseFee: 2000 }, () => fireEvent.click(screen.getAllByRole('button', { name: /add option/i })[0]));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = onCreate.mock.calls[0][0] as { quoteOptions: QuotePackageOption[] };
    expect(saved.quoteOptions[2]).toMatchObject({ musiciansCount: 8, name: '8pc Lineup' });
  }, 20_000);

  it('an option’s size changed by hand: the words the app wrote follow, the band’s own stay', async () => {
    const own = (id: string, name: string, words: string) => ({ ...option(id, 2000), name, label: name, instrumentsText: words, instrumentsDetail: words, instrumentsSummary: words });
    const onCreate = await saveEdited([own('opt-1', '5pc Lineup', '5 Musicians (+ Guest / Horn)'), own('opt-2', '5th Avenue set', '5 Musicians and a DJ')], {}, () => {
      for (const field of screen.getAllByDisplayValue('5')) fireEvent.change(field, { target: { value: '8' } });
    });
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = onCreate.mock.calls[0][0] as { quoteOptions: QuotePackageOption[] };
    expect(saved.quoteOptions.map((o) => [o.musiciansCount, o.name, o.instrumentsText])).toEqual([
      [8, '8pc Lineup', '8 Musicians (+ Guest / Horn)'],
      [8, '5th Avenue set', '5 Musicians and a DJ'],
    ]);
  }, 20_000);

  const named = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, name: `Player ${i}`, instrument: 'Trumpet', fee: 0 }));
  it.each([
    ['larger than the names', 5, 1, 5],
    ['as large as the names', 5, 5, 5],
    ['smaller than the names', 4, 5, 5],
  ])('an edit keeps the size sold with the package: %s', async (_, count, names, size) => {
    const onCreate = await saveEdited([option('opt-1', 2000), option('opt-2', 2500)], { musicianCount: count, musicians: named(names), baseFee: 2000 });
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = onCreate.mock.calls[0][0] as { musicianCount: number; musicians: unknown[] };
    expect(saved.musicianCount).toBe(size);
    expect(saved.musicians).toHaveLength(names);
  }, 20_000);

  // Two people taken out while editing.
  it.each([
    ['packages, sold as five with four named: still five', 'flat_packages', 5, 4, 5],
    ['packages now, but the five were the names: the three left', 'flat_packages', 5, 5, 3],
    ['paid by the musician: the two left', 'per_musician', 5, 4, 2],
  ])('people taken out: %s', async (_, mode, count, names, size) => {
    const { DEFAULT_BAND_PRICING } = await import('@/lib/services/pricing');
    // One object, as the app keeps it: the mocked band is new on every render, so its list is asked again each time.
    const settings = { ...DEFAULT_BAND_PRICING, pricing_mode: mode };
    pricing.load = async () => settings;
    try {
      const onCreate = await saveEdited([option('opt-1', 2000), option('opt-2', 2500)], { musicianCount: count, musicians: named(names), baseFee: 2000 }, () => {
        if (!screen.queryByText('Customize')) fireEvent.click(screen.getByTestId('quote-lineup').querySelector('h3 > button')!);
        fireEvent.click(screen.getAllByText('Customize')[0]);
        for (const who of ['Player 0', 'Player 1']) fireEvent.click(screen.getByRole('checkbox', { name: new RegExp(who) }));
      }, named(6).map((m) => ({ ...m, user_id: m.id })));
      await waitFor(() => expect(onCreate).toHaveBeenCalled());
      const saved = onCreate.mock.calls[0][0] as { musicianCount: number; musicians: unknown[] };
      expect(saved.musicians).toHaveLength(names - 2);
      expect(saved.musicianCount).toBe(size);
    } finally {
      pricing.load = null;
    }
  }, 20_000);
});
