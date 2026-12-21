/**
 * 12-20 feedback, Quotes list:
 * - #150: a card showed the day the quote was made, not the gig's; there was no
 *   search and no filter; an empty list had no button to create one.
 * - #155: the list counted accepted quotes as "deals" and added dollars and
 *   euros under one sign in the Pipeline.
 * - #126: Duplicate made a copy that did not open.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const Y = new Date().getFullYear();

const mocks = vi.hoisted(() => ({
  duplicateQuote: vi.fn(),
  updateQuote: vi.fn(),
  holdQuoteDate: vi.fn(),
  syncQuoteHoldEvent: vi.fn(),
  wizardPayload: null as any,
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  duplicateQuote: mocks.duplicateQuote,
  updateQuote: mocks.updateQuote,
  holdQuoteDate: mocks.holdQuoteDate,
  syncQuoteHoldEvent: mocks.syncQuoteHoldEvent,
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn().mockResolvedValue({ error: null }) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({
  QuoteCreationWizard: (p: { onCreate: (q: any) => void; initialData?: any }) => (
    <button type="button" data-quote-id={p.initialData?.id ?? 'new'} onClick={() => p.onCreate({ ...(p.initialData || {}), ...mocks.wizardPayload })}>
      wizard save
    </button>
  ),
}));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onDuplicate: (q: any) => void }) => (
    <button type="button" onClick={() => p.onDuplicate(p.quote)}>
      detail duplicate
    </button>
  ),
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

const quote = (n: number, extra: Record<string, unknown>) =>
  ({
    id: `22222222-2222-4222-8222-00000000000${n}`,
    band_id: BAND,
    quote_number: `Q-${Y}-001${n}`,
    currency: 'USD',
    created_at: `${Y}-01-05T15:00:00Z`,
    updated_at: `${Y}-01-05T15:00:00Z`,
    valid_until: `${Y + 1}-12-31`,
    ...extra,
  }) as unknown as DbQuote;

const DRAFT = quote(1, { status: 'draft', client_name: 'Rachel Kim', event_name: '40th birthday party', event_date: `${Y}-11-21`, total: 1900 });
const GALA = quote(2, {
  status: 'negotiating', client_name: 'Northwind Conferences', event_name: 'Year-End Gala', event_date: `${Y}-12-31`,
  sent_at: `${Y}-10-27T15:00:00Z`, total: 4700,
});
const WEDDING = quote(3, { status: 'accepted', client_name: 'Emma Parker', event_name: 'Hudson Valley Wedding', event_date: `${Y}-11-14`, sent_at: `${Y}-10-12T15:00:00Z`, total: 3600 });
const LYON = quote(4, { status: 'sent', client_name: 'Festival Lyon', event_name: 'Festival Lyon', currency: 'EUR', event_date: `${Y}-12-05`, sent_at: `${Y}-10-30T15:00:00Z`, total: 1000 });
const ALL = [DRAFT, GALA, WEDDING, LYON];

const renderList = (realQuotes: DbQuote[], extra: Record<string, unknown> = {}) =>
  render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={realQuotes} onShowToast={vi.fn()} {...extra} />);

/** Clicks, then lets the lazy wizard module load. */
const clickAndSettle = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 50));
  });
};

const card = (title: string) => screen.getByText(title).closest('button') as HTMLElement;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.wizardPayload = null;
});

describe('#150: the cards, search and filters', () => {
  it('a card shows the gig date and when it was sent, not the day it was made', () => {
    renderList(ALL);
    expect(within(card('Year-End Gala')).getByTestId('quote-card-dates').textContent).toBe('Gig Dec 31 · sent Oct 27');
    // A draft was never sent: the gig date only.
    expect(within(card('40th birthday party')).getByTestId('quote-card-dates').textContent).toBe('Gig Nov 21');
    expect(card('40th birthday party').textContent).not.toContain('Jan 5');
  });

  it('a search by client or by event keeps only the matching quotes', () => {
    renderList(ALL);
    const search = screen.getByRole('searchbox', { name: 'Search quotes' });
    fireEvent.change(search, { target: { value: 'parker' } });
    expect(screen.getByText('Hudson Valley Wedding')).toBeTruthy();
    expect(screen.queryByText('Year-End Gala')).toBeNull();
    fireEvent.change(search, { target: { value: 'gala' } });
    expect(screen.getByText('Year-End Gala')).toBeTruthy();
    expect(screen.queryByText('Hudson Valley Wedding')).toBeNull();
  });

  it('Sent shows the quotes out with the client, Accepted the accepted ones', () => {
    renderList(ALL);
    fireEvent.click(screen.getByRole('tab', { name: /^Sent/ }));
    expect(screen.getByText('Year-End Gala')).toBeTruthy();
    expect(screen.queryByText('Hudson Valley Wedding')).toBeNull();
    expect(screen.queryByText('40th birthday party')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^Accepted/ }));
    expect(screen.getByText('Hudson Valley Wedding')).toBeTruthy();
    expect(screen.queryByText('Year-End Gala')).toBeNull();
  });

  it('nothing found: says so, with a way back to every quote', () => {
    renderList(ALL);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search quotes' }), { target: { value: 'zzz' } });
    expect(screen.getByText('No quotes match your search.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all quotes' }));
    expect(screen.getByText('Year-End Gala')).toBeTruthy();
  });

  it('an empty list has a button to create the first quote', async () => {
    renderList([]);
    const create = within(screen.getByTestId('quotes-empty')).getByRole('button', { name: 'Create quote' });
    await clickAndSettle(create);
    expect(await screen.findByText('wizard save', undefined, { timeout: 10_000 })).toBeTruthy();
  });
});

describe('#155: one rule for the pipeline, one total per currency', () => {
  it('open quotes only (no accepted), dollars and euros apart', () => {
    renderList(ALL);
    const usd = screen.getByTestId('quotes-pipeline-USD');
    // Draft $1,900 + discussing $4,700; the accepted $3,600 and the euros are not in it.
    expect(within(usd).getByLabelText(/^Pipeline/).getAttribute('aria-label')).toBe('Pipeline $6,600');
    expect(usd.textContent).toContain('2 quotes');
    const eur = screen.getByTestId('quotes-pipeline-EUR');
    expect(within(eur).getByLabelText(/^Pipeline/).getAttribute('aria-label')).toBe('Pipeline €1,000');
    expect(eur.textContent).toContain('1 quote');
    expect(screen.getByTestId('quotes-pipeline').textContent).not.toMatch(/deals?/);
  });

  it('the chart tooltip shows each quote in its own currency', () => {
    renderList(ALL);
    const column = (name: RegExp) => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find((b) => name.test(b.getAttribute('aria-label') || ''))!;
    // Festival Lyon is in euros: its column reads €1.0k, not $1.0k.
    expect(column(/^Festival Lyon: /).querySelector('span')!.textContent).toBe('€1.0k');
    expect(column(/^Year-End Gala: /).querySelector('span')!.textContent).toBe('$4.7k');
  });

  it('an expired quote is not in the pipeline', () => {
    renderList([GALA, quote(5, { status: 'sent', client_name: 'Old Client', event_name: 'Old gig', valid_until: `${Y - 1}-01-01`, total: 900 })]);
    expect(within(screen.getByTestId('quotes-pipeline-USD')).getByLabelText(/^Pipeline/).getAttribute('aria-label')).toBe('Pipeline $4,700');
  });
});

describe('#126: Duplicate opens the copy', () => {
  const COPY = quote(9, {
    status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null,
    valid_until: `${Y + 1}-01-20`, total: 4700,
  });

  it('the copy opens at once in the editor', async () => {
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    const editor = await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    expect(editor.getAttribute('data-quote-id')).toBe(COPY.id);
    expect(screen.getAllByText('Year-End Gala (copy)').length).toBeGreaterThan(0);
  });

  it('the date picked for the copy is held, as a new quote’s', async () => {
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    mocks.updateQuote.mockResolvedValue({ data: { ...COPY, event_date: `${Y + 1}-02-14` }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    mocks.holdQuoteDate.mockResolvedValue({ data: '33333333-3333-4333-8333-333333333333', error: null });
    mocks.wizardPayload = { eventDate: `${Y + 1}-02-14` };
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn(), onCreateNew: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    expect(mocks.holdQuoteDate.mock.calls[0][0]).toBe(COPY.id);
    expect(mocks.holdQuoteDate.mock.calls[0][2]).toMatchObject({ eventDate: `${Y + 1}-02-14` });
  });
});
