import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Dec 20 feedback, writing the quote: 128 (options follow the quote, no $500
// floor), 149 (every detail has a field), 151 (hotel = rooms × nights × rate),
// 152 (the band's validity is in the list), 153 (the country is the band's),
// and the leave guard on a quote opened to edit (from Quotes or its gig).
// Made-up New York band and client.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// A New York band: dollars, no sales tax by default, its quotes valid 21 days.
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = {
    ...real.DEFAULT_BAND_PRICING,
    country: 'US',
    currency: 'USD',
    default_vat_rate: 0,
    default_validity_days: 21,
    seasonal_pricing_enabled: false,
    external_sub_rate: 150,
  };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
}));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: false, landscape: false }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { getBandPricing } from '@/lib/services/pricing';
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 50));
  });

// A new quote started from a day in the calendar: the whole form on one page.
async function openNew() {
  const onCreate = vi.fn();
  render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12' } as never} onClose={vi.fn()} onCreate={onCreate} />);
  await screen.findByText('New quote');
  await settle();
  return onCreate;
}
/** 2.0: one page; everything past who, when, where and the lineup is a row that opens on a tap. */
const unfold = async (row: string) => {
  fireEvent.click(within(screen.getByTestId(row)).getAllByRole('button')[0]);
  await settle();
};
const setBaseFee = (v: string) => fireEvent.change(screen.getByLabelText('Band fee'), { target: { value: v } });
const gross = (letter: string) => Number((screen.getByLabelText(`Gross fee for option ${letter}`) as HTMLInputElement).value);

describe('128: the options follow the quote', () => {
  it('start from the quote (no $500 floor), move with it, and one typed by hand stays', async () => {
    await openNew();
    await unfold('quote-price');
    await unfold('quote-terms');
    setBaseFee('300');
    fireEvent.click(screen.getByLabelText('Multi-option proposal comparison table'));
    await settle();
    expect(gross('A')).toBe(300);

    // Typed by hand: option C stays.
    fireEvent.change(screen.getByLabelText('Gross fee for option C'), { target: { value: '900' } });
    setBaseFee('400');
    await settle();
    expect(gross('A')).toBe(400);
    expect(gross('B')).toBe(550);
    expect(gross('C')).toBe(900);
    expect(screen.getAllByTestId('quote-option-typed')).toHaveLength(1);
  });
});

describe('149: every detail of the quote has a field', () => {
  it('company, indoor or outdoor, special requests, meals and internal notes are saved', async () => {
    const onCreate = await openNew();
    await unfold('quote-event');
    const more = screen.getByTestId('quote-event');
    fireEvent.change(within(more).getByLabelText('Company'), { target: { value: 'Northwind' } });
    fireEvent.click(within(more).getByRole('radio', { name: 'Outdoor' }));
    fireEvent.change(within(more).getByLabelText('Special requests'), { target: { value: 'First dance: At Last' } });
    fireEvent.click(within(more).getByRole('button', { name: 'Separate fee' }));
    fireEvent.change(within(more).getByLabelText('Meals fee'), { target: { value: '75' } });
    fireEvent.change(within(more).getByLabelText('Internal notes'), { target: { value: 'Ask about parking' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0]).toMatchObject({
      clientCompany: 'Northwind',
      indoorOutdoor: 'outdoor',
      specialRequests: 'First dance: At Last',
      mealsMode: 'separate',
      mealsIncluded: false,
      mealsFee: 75,
      internalNotes: 'Ask about parking',
      // Block 7: saved, so a reopened quote never guesses it.
      musicianFeesTyped: false,
    });
  });
});

describe('151: the hotel is rooms × nights × rate', () => {
  it('5 rooms × 3 nights at $40 adds $600 to the total', async () => {
    const onCreate = await openNew();
    await unfold('quote-travel-sound');
    fireEvent.click(screen.getByRole('button', { name: 'Separate fee' }));
    fireEvent.change(screen.getByLabelText('Rooms'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Nights'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Per room, per night'), { target: { value: '40' } });
    expect(screen.getByTestId('quote-hotel-line').textContent).toBe('5 rooms × 3 nights × $40 = $600');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0]).toMatchObject({ accommodationFee: 600, accommodationRooms: 5, accommodationNights: 3 });
  });

  it('Included or client hotel: said in words, never "Not needed"', async () => {
    await openNew();
    await unfold('quote-travel-sound');
    fireEvent.click(screen.getByRole('button', { name: 'Client hotel' }));
    expect(screen.getByTestId('quote-hotel-line').textContent).toBe('Hotel paid by the client');
  });
});

describe('152: the band’s validity is in the list', () => {
  it('21 days, marked as the band’s, and chosen', async () => {
    await openNew();
    await unfold('quote-terms');
    const select = screen.getByLabelText(/^Quote validity/) as HTMLSelectElement;
    expect(select.value).toBe('21');
    expect(select.options[select.selectedIndex].textContent).toBe('21 days · yours');
  });
});

describe('153: the country is the band’s', () => {
  it('a venue typed by hand: the quote shows and saves the band’s country', async () => {
    const onCreate = await openNew();
    await unfold('quote-event');
    const country = screen.getByLabelText('Country') as HTMLSelectElement;
    expect(country.value).toBe('US');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0]).toMatchObject({ venueCountry: 'US', billingCountry: 'US' });
  });
});

// Case 126 (Duplicate): the copy of a quote has no date. Opened, it shows no date
// (never today) and opens where the date is picked.
describe('126: a quote opened with no date', () => {
  const copy = { clientName: 'Maya Chen', eventName: 'Chen wedding', eventType: 'wedding' };
  it('saved (edit): the same page as a new quote, its date empty and in sight', async () => {
    render(<QuoteCreationWizard initialData={{ ...copy, id: 'q2', quoteNumber: 'Q-2026-0014', status: 'DRAFT' } as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('Editing');
    await settle();
    expect(within(screen.getByTestId('quote-row-date')).getByText('Pick a date')).toBeTruthy();
    expect((screen.getByLabelText('Client') as HTMLInputElement).value).toBe('Maya Chen');
    for (const old of ['Client & occasion', 'Date & venue', 'Lineup & extra sets', 'Pricing, logistics & billing']) expect(screen.queryByText(old)).toBeNull();
    expect(screen.getByTestId('quote-extras')).toBeTruthy();
  });
  it('a new copy: it has no date, and says one is needed to send it', async () => {
    render(<QuoteCreationWizard initialData={copy as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    expect(screen.getByText('Pick a date')).toBeTruthy();
    expect(screen.getByTestId('quote-date-needed').textContent).toBe('Pick the date to send it. You can save it as a draft without one.');
    expect((screen.getByLabelText('Client') as HTMLInputElement).value).toBe('Maya Chen');
  });
});

// Case 156: "Send with a new date" on an expired quote opens the editor on its validity.
describe('156: startAt validity', () => {
  it('opens Terms and options, on the Validity field', async () => {
    render(
      <QuoteCreationWizard
        startAt="validity"
        initialData={{ id: 'q3', quoteNumber: 'Q-2026-0015', status: 'SENT', clientName: 'Maya Chen', eventName: 'Chen wedding', eventDate: '2027-06-12', validUntil: '2026-12-01' } as never}
        onClose={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    await screen.findByText('Editing');
    await settle();
    expect(screen.getByTestId('quote-validity')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('quote-validity')), { timeout: 3000 });
  });
});

// Hub fix: no venue (or TBD picked) is saved empty, never the word "TBD".
describe('no venue: saved empty, not "TBD"', () => {
  it('nothing typed, or TBD picked: the venue saved is empty', async () => {
    const onCreate = await openNew();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].venueName).toBe('');
    cleanup();

    const again = await openNew();
    fireEvent.click(screen.getByRole('button', { name: 'TBD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(again).toHaveBeenCalledTimes(1));
    expect(again.mock.calls[0][0].venueName).toBe('');
  });
});

describe('leave guard on a quote opened to edit (from Quotes or its gig)', () => {
  it('a change, then a notification or menu tap: it asks first', async () => {
    render(
      <QuoteCreationWizard
        initialData={{ id: 'q1', quoteNumber: 'Q-2026-0012', status: 'DRAFT', clientName: 'Maya Chen', eventDate: '2027-06-12', eventName: 'Chen wedding' } as never}
        onClose={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    await screen.findByText('Editing');
    await settle();
    fireEvent.change(await screen.findByDisplayValue('Maya Chen'), { target: { value: 'Maya Chen-Park' } });
    const go = vi.fn();
    act(() => runGuarded(go));
    expect(go).not.toHaveBeenCalled();
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
  });
});

describe('an event date that has already passed', () => {
  it('is said on a new quote, and does not block it', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ eventDate: '2020-06-12' } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('New quote');
    await settle();
    expect(screen.getByTestId('quote-date-past').textContent).toBe('This date has already passed.');
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  });

  it('is never sent as an offer: Preview & send says why and stays on the page', async () => {
    render(<QuoteCreationWizard initialData={{ eventDate: '2020-06-12', clientName: 'Dana Whitfield' } as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Preview & send' }));
    await settle();
    expect(screen.getByRole('alert').textContent).toBe('This date has already passed. Change it to send the quote.');
    expect(screen.queryByText('As the client sees it')).toBeNull();
  });

  it('a date to come says nothing', async () => {
    await openNew();
    expect(screen.getByTestId('quote-row-date')).toBeTruthy();
    expect(screen.queryByTestId('quote-date-past')).toBeNull();
  });
});

// Two-day walk, Dec 25: a new quote was a wedding by default, and four of a band of five.
describe('a new quote says only what somebody chose', () => {
  const five = ['Leo M.', 'Marta C.', 'Jonah R.', 'Lena P.', 'Sam O.'].map((name, i) => ({ id: `m${i}`, user_id: `u${i}`, name, role: 'member', instrument: 'Guitar', fee: '250' }));
  const saved = async (kind?: string) => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12' } as never} bandMembers={five} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('New quote');
    await settle();
    fireEvent.change(screen.getByLabelText('Client'), { target: { value: 'Dana Whitfield' } });
    if (kind) {
      await unfold('quote-event');
      for (const k of kind.split('+')) fireEvent.click(screen.getByRole('button', { name: k }));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    return onCreate.mock.calls[0][0];
  };
  it('no kind picked: none in the title, none saved', async () => {
    const q = await saved();
    expect([q.eventName, q.eventType]).toEqual(['Dana Whitfield', '']);
  });
  it('a kind picked is said; a second tap takes it back', async () => {
    const q = await saved('Wedding');
    expect([q.eventName, q.eventType]).toEqual(['Wedding - Dana Whitfield', 'wedding']);
    cleanup();
    localStorage.clear();
    const back = await saved('Wedding+Wedding');
    expect([back.eventName, back.eventType]).toEqual(['Dana Whitfield', '']);
  });
  it('a band of five plays with five, until its price list says how many', async () => {
    const q = await saved();
    expect([q.musicians.length, q.musicianCount]).toEqual([5, 5]);
    cleanup();
    localStorage.clear();
    const list = await vi.mocked(getBandPricing)('b1');
    vi.mocked(getBandPricing).mockResolvedValue({ ...list, core_members_count: 4, core_members_chosen: true });
    try {
      expect((await saved()).musicianCount).toBe(4);
    } finally {
      vi.mocked(getBandPricing).mockResolvedValue(list);
    }
  });
});
