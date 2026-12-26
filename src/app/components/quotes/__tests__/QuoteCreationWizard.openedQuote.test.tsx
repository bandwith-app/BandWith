import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

// Urgent 12-20. #293: a notification opened quote B over the open editor of
// quote A, and its "Edit quote" handed the editor B: the form kept A's fields
// under B's number and id, and Save wrote them onto B. The editor now keeps
// the quote it was opened on. #295: a quote saved before the editor kept a
// production type ("sound included" with a $900 sound fee in its total) lost
// the fee on any save. #125: a save moved "valid until" to today + validity.
// Made-up clients (New York area).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { clientQuoteItems } from '@/lib/services/quoteLinks';
import { pdfTravelTerms } from '@/lib/services/quotePdf';
import { localDatePlus } from '../quoteEditOpen';

afterEach(cleanup);

const gala = {
  id: 'q-gala',
  quoteNumber: 'Q-2026-0013',
  status: 'NEGOTIATING' as const,
  clientName: 'Northwind Conferences',
  clientEmail: 'ops@northwind.example',
  eventName: 'Year-end gala',
  eventType: 'corporate' as const,
  eventDate: '2027-01-07',
  eventTimeStart: '19:00',
  venueName: 'Liberty Hall',
  venueCity: 'Jersey City',
  currency: 'USD',
  vatRate: 0,
  vatExempt: true,
  baseFee: 3800,
  // Saved before the editor kept a production type: included, with a fee.
  soundIncluded: true,
  soundFee: 900,
  travelIncluded: true,
  travelFee: 0,
  validUntil: '2099-12-01',
  updatedAt: '2026-12-10T15:00:00.000Z',
};
const birthday = {
  ...gala,
  id: 'q-birthday',
  quoteNumber: 'Q-2026-0012',
  status: 'DRAFT' as const,
  clientName: 'Rachel Kim',
  clientEmail: 'rachel.kim@example.com',
  eventName: '40th birthday party',
  eventType: 'private' as const,
  baseFee: 1600,
  soundFee: 300,
};

const saveNow = async (onCreate: ReturnType<typeof vi.fn>) => {
  const buttons = screen.getAllByRole('button', { name: /^save$/i });
  fireEvent.click(buttons[buttons.length - 1]);
  await waitFor(() => expect(onCreate).toHaveBeenCalled());
  return onCreate.mock.calls[onCreate.mock.calls.length - 1][0] as Record<string, unknown>;
};

/** The title is under "Kind of event and details" (an edit is the page of a new quote). */
const titleField = async () => {
  await screen.findByText('Editing');
  const head = screen.getByTestId('quote-event').querySelector('h3 > button')!;
  if (head.getAttribute('aria-expanded') !== 'true') fireEvent.click(head);
  return screen.findByDisplayValue('Year-end gala');
};

describe('the editor keeps the quote it was opened on (#293)', () => {
  it('handed another quote while open, Save never writes the open fields under the other id', async () => {
    const onCreate = vi.fn();
    const { rerender } = render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'My edited title' } });

    rerender(<QuoteCreationWizard initialData={birthday as never} onClose={vi.fn()} onCreate={onCreate} />);
    // Still the gala, with its own number.
    expect(screen.getByText('Q-2026-0013')).toBeTruthy();
    expect(screen.queryByText('Q-2026-0012')).toBeNull();
    const saved = await saveNow(onCreate);
    expect(saved.id).toBe('q-gala');
    expect(saved.quoteNumber).toBe('Q-2026-0013');
    expect(saved.clientName).toBe('Northwind Conferences');
    expect(saved.eventName).toBe('My edited title');
  });
});

describe('a save that changes no price keeps the prices and the date (#295, #125)', () => {
  it('an older quote’s separate sound fee stays billed after a rename', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala 2027' } });
    const saved = await saveNow(onCreate);
    expect(saved.soundFee).toBe(900);
    expect(saved.baseFee).toBe(3800);
    expect(saved.subtotal).toBe(4700);
    expect(saved.total).toBe(4700);
  });

  it('"valid until" stays the saved date', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={gala as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala!' } });
    const saved = await saveNow(onCreate);
    expect(saved.validUntil).toBe('2099-12-01');
  });

  it('a date that has passed stays too, when the user keeps it (review #1 asks first)', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ ...gala, validUntil: '2020-01-01' } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala!' } });
    const buttons = screen.getAllByRole('button', { name: /^save$/i });
    fireEvent.click(buttons[buttons.length - 1]);
    // The client has it (Discussing): the update would go out expired, so the app asks.
    const sheet = (await screen.findByText(/This quote expired on/)).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: /keep the old date/i }));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect((onCreate.mock.calls[0][0] as { validUntil: string }).validUntil).toBe('2020-01-01');
  });
});

// Review 12-20 #5: a save changes nothing the client sees (page, PDF) unless
// the user changed it: the stored fees, and how they are shown, stay.
describe('a save keeps what the client page shows (#295, review #5)', () => {
  const legacy = {
    ...gala,
    // Saved before the editor kept a production type: no tier, sound "included" with a fee,
    // travel "included" with a fee (both counted in the stored total).
    productionTier: 'none' as const,
    soundIncluded: true,
    soundFee: 900,
    travelIncluded: true,
    travelMode: 'included' as const,
    travelFee: 150,
    musicians: [
      { id: 'u-leo', userId: 'u-leo', name: 'Leo M.', instrument: 'Vocals', fee: 250, isExternal: false },
      { id: 'u-marta', userId: 'u-marta', name: 'Marta C.', instrument: 'Drums', fee: 250, isExternal: false },
    ],
  };
  it('renamed, the quote’s client rows are the same as before', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={legacy as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala 2027' } });
    const saved = await saveNow(onCreate);
    const before = clientQuoteItems(legacy as never, 'en');
    const after = clientQuoteItems({ ...legacy, ...saved } as never, 'en');
    expect(after).toEqual(before);
    expect([saved.soundFee, saved.travelFee, saved.soundIncluded, saved.productionTier, saved.travelIncluded]).toEqual([900, 150, true, 'none', true]);
  });
  // Second review LOW 4: saved before travelMode existed, travel not included, with a fee.
  // The PDF read "Complete travel expenses included" (no mode); a rename saved 'separate'
  // and the PDF turned it into "Travel expenses: $150".
  it('renamed, a quote saved without a travel mode keeps its PDF travel line', async () => {
    const old = { ...legacy, travelMode: undefined, travelIncluded: false, travelFee: 150 };
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={old as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala 2027' } });
    const saved = await saveNow(onCreate);
    const before = pdfTravelTerms(old as never, 'en', '$');
    expect(before).toBe('Complete travel expenses included');
    expect(pdfTravelTerms({ ...old, ...saved } as never, 'en', '$')).toBe(before);
  });
});

// Review 12-20 #9: a quote saved without a start time keeps none (its date on
// hold is not moved to 8 PM); a new quote still starts at 8 PM.
describe('a quote without a start time (review #9)', () => {
  it('edited, it is saved without one', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ ...gala, eventTimeStart: '' } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala!' } });
    const saved = await saveNow(onCreate);
    expect(saved.eventTimeStart || null).toBeNull();
  });
  // Final audit 12-20, LOW: the end time too. An unrelated edit wrote 11:30 PM
  // and pushed it to the date on hold.
  it('a quote saved without an end time is saved without one', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ ...gala, eventTimeEnd: undefined } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala!' } });
    const saved = await saveNow(onCreate);
    expect(saved.eventTimeEnd || null).toBeNull();
    expect(saved.eventTimeStart).toBe('19:00');
  });
  it('a saved end time stays as it is', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ ...gala, eventTimeEnd: '22:45' } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.change(await titleField(), { target: { value: 'Year-end gala!' } });
    expect((await saveNow(onCreate)).eventTimeEnd).toBe('22:45');
  });
});

// Review 12-20 #1: an expired quote is not sent as it is without a word: the
// app offers to renew it first, and the saved date can be renewed by hand.
describe('an expired quote, sent or renewed (review #1)', () => {
  const expired = { ...gala, validUntil: '2020-01-01', validityDays: 30 };
  it('Save & share asks to renew it; Renew counts the validity from today', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={expired as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.click(screen.getAllByRole('button', { name: /save & share/i })[0]);
    const sheet = (await screen.findByText(/This quote expired on Jan 1, 2020\. Renew it for 30 days\?/)).closest('[role="dialog"]') as HTMLElement;
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: /^renew/i }));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect((onCreate.mock.calls[0][0] as { validUntil: string }).validUntil).toBe(localDatePlus(new Date(), 30));
  });
  // Second review LOW 2: the app's own rule (quoteExpiry, 099) calls a quote expired only
  // once its date is more than a day past; the day after it, the client still has it.
  it('the day after its date it is not expired yet: Save & share saves without asking', async () => {
    const onCreate = vi.fn();
    const yesterday = localDatePlus(new Date(), -1);
    render(<QuoteCreationWizard initialData={{ ...expired, validUntil: yesterday } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.click(screen.getAllByRole('button', { name: /save & share/i })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(screen.queryByText(/Renew it for/)).toBeNull();
    expect((onCreate.mock.calls[0][0] as { validUntil: string }).validUntil).toBe(yesterday);
  });
  it('"Renew from today" counts the shown validity from today', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={expired as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('Editing');
    fireEvent.click(screen.getByTestId('quote-terms').querySelector('h3 > button')!);
    fireEvent.click(await screen.findByRole('button', { name: /renew from today/i }));
    const saved = await saveNow(onCreate);
    expect(saved.validUntil).toBe(localDatePlus(new Date(), 30));
  });
});

describe('what a saved quote leaves out is said as missing, never as a number (Dec 26)', () => {
  it('no lineup, no hours: "Who plays" and "Time", no "0 musicians", no length, no "0 custom items"', async () => {
    render(<QuoteCreationWizard initialData={{ ...gala, eventTimeStart: undefined, eventTimeEnd: undefined } as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('Editing');
    expect(screen.getByTestId('quote-lineup').textContent).toContain('Who plays');
    const page = document.body.textContent!;
    expect(page).not.toMatch(/\b0 musicians/);
    expect(page).not.toMatch(/0 custom items/);
    expect(page).not.toMatch(/Select time/);
    expect(page).not.toMatch(/Ends45m/i);
  });
});
