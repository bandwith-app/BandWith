import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Block 7 wizard review (2054dd064, 94e7f0aef): H1 a Discard from navigation
// closes the wizard, M1 a device draft comes back only on a plain "New quote"
// and says so, M2 a discard from outside drops the draft, L1 the leave Save on
// an expired quote, L4 hotel plurals and cents, L5 the draft hint, L6 automatic
// options, L8 the draft keeps the band it was opened in. Made-up New York band.

const band = vi.hoisted(() => ({ current: { id: 'b1', name: 'Hudson Line', members: [] as unknown[] } }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band.current, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: band.current }),
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'u-me' } }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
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
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  localStorage.clear();
  band.current = { id: 'b1', name: 'Hudson Line', members: [] };
});

const settle = (ms = 50) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const writeDelay = () => settle(700);

async function openNew(props: Record<string, unknown> = {}) {
  const onClose = vi.fn();
  const onCreate = vi.fn();
  const utils = render(<QuoteCreationWizard onClose={onClose} onCreate={onCreate} {...(props as object)} />);
  await screen.findByText('New quote');
  await settle();
  return { onClose, onCreate, ...utils };
}
const draftKeys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) || '').filter((k) => k.includes('quote-new'));
const typeClient = (name: string) => fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: name } });
const clientValue = () => (screen.getByPlaceholderText('Client full name') as HTMLInputElement).value;
/** 2.0: one page; everything past who, when, where and the lineup is a row that opens on a tap. */
const unfold = async (row: string) => {
  fireEvent.click(within(screen.getByTestId(row)).getAllByRole('button')[0]);
  await settle();
};
const setBaseFee = (v: string) => fireEvent.change(screen.getByLabelText('Band fee'), { target: { value: v } });
const gross = (letter: string) => Number((screen.getByLabelText(`Gross fee for option ${letter}`) as HTMLInputElement).value);
const optionName = (letter: string) => (screen.getByLabelText(`Option ${letter} name`) as HTMLInputElement).value;

describe('H1: a Discard from navigation closes the wizard', () => {
  it('a notification or menu tap, then Discard: the next screen opens and the wizard closes', async () => {
    const { onClose } = await openNew();
    typeClient('Maya Chen');
    const go = vi.fn();
    act(() => runGuarded(go));
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    expect(go).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('M1: the device draft comes back only on a plain New quote, and says so', () => {
  const leaveADraft = async () => {
    const first = await openNew();
    typeClient('Maya Chen');
    await writeDelay();
    first.unmount();
  };

  it('a plain New quote: the draft comes back with "Continuing your draft from …" and Start over', async () => {
    await leaveADraft();
    await openNew();
    expect(clientValue()).toBe('Maya Chen');
    expect(screen.getByTestId('quote-draft-restored').textContent).toMatch(/^Continuing your draft from [A-Z][a-z]{2} \d{1,2}Start over$/);
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }));
    await settle();
    expect(clientValue()).toBe('');
    expect(screen.queryByTestId('quote-draft-restored')).toBeNull();
    cleanup();
    // Start over deleted nothing (4th review): the draft is still there next time.
    await openNew();
    expect(clientValue()).toBe('Maya Chen');
  });

  it('a quote started from a day in the calendar, or a client, never opens over the old draft', async () => {
    await leaveADraft();
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    expect(clientValue()).toBe('');
    expect(screen.queryByTestId('quote-draft-restored')).toBeNull();
    cleanup();
    await openNew({ initialClientName: 'Rachel Kim' });
    expect(clientValue()).toBe('Rachel Kim');
    expect(screen.queryByTestId('quote-draft-restored')).toBeNull();
  });
});

describe('M2: a discard from outside drops the draft kept on the device', () => {
  it('discardRef clears the draft, and the editor unmounting does not write it back', async () => {
    const discardRef = { current: null as (() => void) | null };
    const first = await openNew({ discardRef });
    typeClient('Maya Chen');
    await writeDelay();
    expect(draftKeys().length).toBe(1);
    act(() => discardRef.current!());
    first.unmount();
    expect(draftKeys()).toEqual([]);
  });
});

describe('L8: the draft keeps the band the quote was opened in', () => {
  it('a band switched with the quote open never writes it under the other band', async () => {
    const first = await openNew();
    typeClient('Maya Chen');
    band.current = { id: 'b2', name: 'Palisades Trio', members: [] };
    first.rerender(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await writeDelay();
    first.unmount();
    const keys = draftKeys();
    expect(keys.length).toBe(1);
    expect(keys[0]).toMatch(/:b1$/);
  });
});

describe('L5: the leave question promises a hold only for a quote with a date', () => {
  it('no date: the band is told nothing', async () => {
    await openNew();
    typeClient('Maya Chen');
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(await screen.findByText(/With no date yet, the band is told nothing\./)).toBeTruthy();
    expect(screen.queryByText(/hold card/)).toBeNull();
  });
  it('a date: members see the hold card', async () => {
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    typeClient('Maya Chen');
    fireEvent.click(screen.getAllByRole('button', { name: 'Back' })[0]);
    expect(await screen.findByText(/hold card with the day, time and place/)).toBeTruthy();
  });
});

describe('L3: the title has room at 320px', () => {
  it('when Save draft leaves the title no room, it goes whole on its own line', async () => {
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    const row = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(328);
    const seen = vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    // jsdom has no lines of text: the main button's words fit.
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    try {
      await openNew();
      const cls = screen.getByTestId('quote-wizard-title').className;
      expect(cls).toContain('basis-full');
      expect(cls).toContain('order-last');
      expect(cls).not.toContain('truncate');
    } finally {
      wide.mockRestore();
      row.mockRestore();
      seen.mockRestore();
    }
  });
});

describe('L1: the leave question’s Save on an expired quote', () => {
  it('Save opens the Renew sheet, and the question does not say "Not saved" beside it', async () => {
    const onCreate = vi.fn(async () => true);
    const onClose = vi.fn();
    render(
      <QuoteCreationWizard
        initialData={
          { id: 'q-exp', quoteNumber: 'Q-2026-0021', status: 'SENT', clientName: 'Maya Chen', eventName: 'Chen wedding', eventType: 'wedding', eventDate: '2027-06-12', currency: 'USD', baseFee: 3000, validUntil: '2026-11-01', updatedAt: '2026-10-01T15:00:00.000Z' } as never
        }
        onClose={onClose}
        onCreate={onCreate}
      />,
    );
    await screen.findByText('Editing');
    await settle();
    fireEvent.change(await screen.findByDisplayValue('Maya Chen'), { target: { value: 'Maya Chen-Park' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    const sheet = (await screen.findByText('Save your changes?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Renew this quote?')).toBeTruthy();
    await settle();
    expect(screen.queryByText('Not saved. Try again.')).toBeNull();
    // Keep the old date: it saves, and the question closes the editor.
    fireEvent.click(screen.getByRole('button', { name: 'Keep the old date' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});

describe('L4: the hotel line and its cents', () => {
  const saved = {
    id: 'q-hotel',
    quoteNumber: 'Q-2026-0022',
    status: 'DRAFT',
    clientName: 'Northwind Conferences',
    eventName: 'Year-end gala',
    eventType: 'corporate',
    eventDate: '2027-01-07',
    currency: 'USD',
    vatRate: 0,
    vatExempt: true,
    baseFee: 3800,
    validUntil: '2099-12-01',
    // An old lump sum: $1,000 for 3 rooms, 1 night.
    accommodationMode: 'separate',
    accommodationNeeded: true,
    accommodationFee: 1000,
    accommodationRooms: 3,
    accommodationNights: 1,
  };
  it('says "1 night", and more rooms never move the lump sum by a cent', async () => {
    render(<QuoteCreationWizard startAt="validity" initialData={saved as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('Editing');
    await settle();
    fireEvent.click(screen.getByTestId('quote-travel-sound').querySelector('h3 > button')!);
    await settle();
    const line = () => screen.getByTestId('quote-hotel-line').textContent;
    expect(line()).toContain('3 rooms × 1 night ×');
    expect(line()).not.toContain('1 nights');
    expect(line()).toContain('= $1,000');
    fireEvent.change(screen.getByLabelText('Rooms'), { target: { value: '4' } });
    expect(line()).toContain('4 rooms × 1 night ×');
    // 4 × $333.333… = $1,333.33 (with the rate rounded first it was $1,333.32).
    expect(line()).toContain('= $1,333.33');
    fireEvent.change(screen.getByLabelText('Rooms'), { target: { value: '1' } });
    expect(line()).toContain('1 room × 1 night ×');
  });
});

describe('L6: the options the app makes', () => {
  const withOptions = async () => {
    render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12' } as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('New quote');
    await settle();
    await unfold('quote-price');
    await unfold('quote-terms');
    setBaseFee('300');
    fireEvent.click(screen.getByLabelText('Multi-option proposal comparison table'));
    await settle();
  };

  it('renaming an automatic option keeps its fee following the quote, and its name', async () => {
    await withOptions();
    expect(gross('A')).toBe(300);
    fireEvent.change(screen.getByLabelText('Option A name'), { target: { value: 'Trio' } });
    setBaseFee('400');
    await settle();
    expect(gross('A')).toBe(400);
    expect(optionName('A')).toBe('Trio');
    // Typing its fee freezes it, as before.
    fireEvent.change(screen.getByLabelText('Gross fee for option A'), { target: { value: '999' } });
    setBaseFee('500');
    await settle();
    expect(gross('A')).toBe(999);
  });

  it('removing an option does not move the ones after it', async () => {
    await withOptions();
    // 300, 450, 600: removing B leaves C at its own place, 600 → 700 when the fee goes to 400.
    const cName = optionName('C');
    fireEvent.click(screen.getByLabelText('Remove option B'));
    expect(optionName('B')).toBe(cName);
    setBaseFee('400');
    await settle();
    expect(gross('A')).toBe(400);
    expect(gross('B')).toBe(700);
    expect(optionName('B')).toBe(cName);
  });
});

describe('L6: an option of an older quote that is exactly the app’s follows the quote', () => {
  it('options saved with no `auto` (made by the app) follow a new fee; one that differs stays', async () => {
    // Made by the app, saved, then stored without the flag (an older quote).
    const first = await openNew({ initialData: { eventDate: '2027-06-12' } });
    await unfold('quote-price');
    await unfold('quote-terms');
    setBaseFee('300');
    fireEvent.click(screen.getByLabelText('Multi-option proposal comparison table'));
    await settle();
    fireEvent.change(screen.getByLabelText('Gross fee for option C'), { target: { value: '900' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(first.onCreate).toHaveBeenCalledTimes(1));
    const made = (first.onCreate.mock.calls[0] as unknown[])[0] as Record<string, unknown>;
    const options = (made.quoteOptions as Record<string, unknown>[]).map(({ auto: _a, autoStep: _s, ...o }) => o);
    cleanup();

    render(
      <QuoteCreationWizard
        startAt="validity"
        initialData={{ ...made, id: 'q-old', quoteNumber: 'Q-2026-0030', status: 'DRAFT', quoteOptions: options } as never}
        onClose={vi.fn()}
        onCreate={vi.fn()}
      />,
    );
    await screen.findByText('Editing');
    await settle();
    await unfold('quote-price');
    setBaseFee('400');
    await settle();
    if (!screen.queryByLabelText('Gross fee for option A')) fireEvent.click(screen.getByTestId('quote-terms').querySelector('h3 > button')!);
    expect(gross('A')).toBe(400);
    expect(gross('B')).toBe(550);
    // C was typed (900, not the app's number): it stays.
    expect(gross('C')).toBe(900);
  });
});
