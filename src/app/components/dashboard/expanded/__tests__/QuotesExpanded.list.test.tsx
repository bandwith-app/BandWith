/**
 * 12-20 feedback, Quotes list:
 * - #150: a card showed the day the quote was made, not the gig's; there was no
 *   search and no filter; an empty list had no button to create one.
 * - #155: the list counted accepted quotes as "deals" and added dollars and
 *   euros under one sign in the Pipeline.
 * - #126: Duplicate made a copy that did not open.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const Y = new Date().getFullYear();

const mocks = vi.hoisted(() => ({
  duplicateQuote: vi.fn(),
  updateQuote: vi.fn(),
  holdQuoteDate: vi.fn(),
  syncQuoteHoldEvent: vi.fn(),
  deleteQuote: vi.fn().mockResolvedValue({ error: null, eventError: null }),
  markQuoteOutcome: vi.fn(),
  undoQuoteOutcome: vi.fn(),
  putQuoteLineupOnGig: vi.fn(),
  gigFromAcceptedQuote: vi.fn(),
  wizardPayload: null as any,
}));
const pose = vi.hoisted(() => ({ laptop: false }));
const news = vi.hoisted(() => ({ signals: null as Record<string, unknown> | null }));
vi.mock('@/lib/services/quoteSignals', async (orig) => {
  const real = await orig<typeof import('@/lib/services/quoteSignals')>();
  return { ...real, getQuoteSignals: async (...a: Parameters<typeof real.getQuoteSignals>) => (news.signals as never) ?? real.getQuoteSignals(...a) };
});
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => pose.laptop }));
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
  deleteQuote: mocks.deleteQuote,
  markQuoteOutcome: mocks.markQuoteOutcome,
  undoQuoteOutcome: mocks.undoQuoteOutcome,
  putQuoteLineupOnGig: mocks.putQuoteLineupOnGig,
  gigFromAcceptedQuote: mocks.gigFromAcceptedQuote,
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn().mockResolvedValue({ error: null }) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({
  QuoteCreationWizard: (p: { onCreate: (q: any) => void; onClose: () => void; onAnswerSeen?: (q: any) => void; initialData?: any }) => (
    <>
      <button type="button" data-quote-id={p.initialData?.id ?? 'new'} onClick={() => p.onCreate({ ...(p.initialData || {}), ...mocks.wizardPayload })}>
        wizard save
      </button>
      <button type="button" onClick={p.onClose}>
        wizard close
      </button>
      <button type="button" onClick={() => p.onAnswerSeen?.({ id: p.initialData?.id, status: 'ACCEPTED', total: 6200 })}>
        wizard sees the answer
      </button>
    </>
  ),
}));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; start?: string; onDuplicate: (q: any) => void; onEdit: (q: any) => void; onSetOutcome: (q: any, o: string) => void; onUndoOutcome?: () => void; onRetryGig?: (q: any) => void }) => (
    <>
      <button type="button" data-start={p.start ?? ''} onClick={() => p.onDuplicate(p.quote)}>
        detail duplicate
      </button>
      <button type="button" onClick={() => p.onEdit(p.quote)}>
        detail edit
      </button>
      <button type="button" onClick={() => p.onSetOutcome(p.quote, 'ACCEPTED')}>
        detail accept
      </button>
      <button type="button" onClick={() => p.onRetryGig?.(p.quote)}>
        detail retry gig
      </button>
      {p.onUndoOutcome && (
        <button type="button" onClick={p.onUndoOutcome}>
          detail undo
        </button>
      )}
    </>
  ),
}));
const columns = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => { const now = real.useRailLayout(); return columns.on ? { ...now, wide: true, rail: false, twoPane: true, navDock: 'left' as const } : now; } };
});
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({ QuoteShareModal: (p: { quote?: { id: string } | null; kind?: string; initialKind?: string }) => (p.quote ? <div data-testid="share">{p.quote.id}</div> : null) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { setActiveCurrency } from '@/lib/currency';
import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';
import { LINEUP_BY_HAND, lineupOwed, quoteHoldFailed } from '@/lib/quoteHoldFailed';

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

/** As the app opens it: the quote to focus is let go once it is open (left on, it is opened again behind the editor). */
const OpenedQuotes = ({ focusQuoteId, onFocusConsumed, ...props }: React.ComponentProps<typeof QuotesExpanded>) => {
  const [focus, setFocus] = React.useState(focusQuoteId);
  return (
    <QuotesExpanded
      {...props}
      focusQuoteId={focus}
      onFocusConsumed={() => {
        setFocus(undefined);
        onFocusConsumed?.();
      }}
    />
  );
};

const renderList = (realQuotes: DbQuote[], extra: Record<string, unknown> = {}) =>
  render(<OpenedQuotes bandId={BAND} onClose={vi.fn()} realQuotes={realQuotes} onShowToast={vi.fn()} {...extra} />);

/** Clicks, then lets the lazy wizard module load. */
const clickAndSettle = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 50));
  });
};

// The pipeline drops quotes whose gig is past: the fixtures' dates (Nov, Dec of this year)
// are in the future of this fixed day, whenever the test runs.
beforeAll(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${Y}-01-10T12:00:00`));
});
afterAll(() => vi.useRealTimers());

const card = (title: string) => screen.getByText(title).closest('button') as HTMLElement;

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
  mocks.wizardPayload = null;
});

/** 2.0: search and filters are behind the magnifying glass. */
const openSearch = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Search quotes' }));
  return screen.getByRole('searchbox', { name: 'Search quotes' });
};
const openTotal = (currency: string) => screen.getByTestId(`quotes-pipeline-${currency}`).lastElementChild!.textContent;

describe('#150: the cards, search and filters', () => {
  it('a card shows the gig date and when it was sent, not the day it was made', () => {
    renderList(ALL);
    expect(within(card('Year-End Gala')).getByTestId('quote-card-dates').textContent).toBe('Dec31');
    expect(card('Year-End Gala').textContent).toContain('sent Oct 27');
    // A draft was never sent: the gig date only.
    expect(within(card('40th birthday party')).getByTestId('quote-card-dates').textContent).toBe('Nov21');
    expect(card('40th birthday party').textContent).not.toMatch(/sent \w{3} \d/);
    expect(card('40th birthday party').textContent).not.toContain('Jan 5');
  });

  it('a search by client or by event keeps only the matching quotes', () => {
    renderList(ALL);
    const search = openSearch();
    fireEvent.change(search, { target: { value: 'parker' } });
    expect(screen.getByText('Hudson Valley Wedding')).toBeTruthy();
    expect(screen.queryByText('Year-End Gala')).toBeNull();
    fireEvent.change(search, { target: { value: 'gala' } });
    expect(screen.getByText('Year-End Gala')).toBeTruthy();
    expect(screen.queryByText('Hudson Valley Wedding')).toBeNull();
  });

  it('Sent shows the quotes out with the client, Accepted the accepted ones', () => {
    renderList(ALL);
    openSearch();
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
    fireEvent.change(openSearch(), { target: { value: 'zzz' } });
    expect(screen.getByText('No match for “zzz”')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByText('Year-End Gala')).toBeTruthy();
  });

  it('an empty list has a button to create the first quote', async () => {
    renderList([]);
    // One way to it: the page's main button, at its foot. The + in the header is back with the first quote.
    const create = screen.getByRole('button', { name: 'New quote' });
    expect(create.closest('[data-page-action]')).toBeTruthy();
    expect(within(screen.getByTestId('quotes-empty')).queryByRole('button')).toBeNull();
    await clickAndSettle(create);
    expect(await screen.findByText('wizard save', undefined, { timeout: 10_000 })).toBeTruthy();
  });
});

describe('#155: one rule for the pipeline, one total per currency', () => {
  it('open quotes only (no accepted), dollars and euros apart', () => {
    renderList(ALL);
    const usd = screen.getByTestId('quotes-pipeline-USD');
    // Draft $1,900 + discussing $4,700; the accepted $3,600 and the euros are not in it.
    expect(usd.textContent).toBe('2 open quotes·$6,600');
    const eur = screen.getByTestId('quotes-pipeline-EUR');
    expect(eur.textContent).toBe('1 open quote·€1,000');
    expect(screen.getByTestId('quotes-pipeline').textContent).not.toMatch(/deals?/);
  });

  it('on the Duo as a laptop the total is big on the upright half, with the open quotes drawn under it', () => {
    pose.laptop = true;
    // The band's own currency is the first, big one.
    setActiveCurrency('USD', BAND, true);
    renderList(ALL);
    pose.laptop = false;
    setActiveCurrency('EUR', BAND, true);
    const head = screen.getByRole('heading', { level: 1, name: 'Quotes' }).closest('header')!;
    const up = within(head).getByTestId('quotes-pipeline');
    expect(up.textContent).toContain('2 open quotes');
    expect(within(up).getByRole('img', { name: '$6,600' })).toBeTruthy();
    expect(up.textContent).toContain('€1,000');
    // Nothing to unfold: they are there, each with its amount and its day.
    expect(up.closest('section')!.querySelector('[aria-expanded]')).toBeNull();
    expect(within(head).getByRole('button', { name: /^Year-End Gala: / }).textContent).toBe('$4.7kDec 31');
  });

  // The black display is for music only (setlist, Live).
  it('the chart is a light card, dots in ink; the quote waiting for you has the lime mark, like its row', async () => {
    news.signals = { [GALA.id]: { question: 'Could you add a DJ set?', replied: false, changed: false, newClient: false, linkOff: false, gig: 'none' } };
    for (const laptop of [false, true]) {
      pose.laptop = laptop;
      renderList(ALL);
      pose.laptop = false;
      if (!laptop) fireEvent.click(screen.getByTestId('quotes-pipeline').closest('button')!);
      const chart = screen.getByTestId('quotes-chart');
      expect(chart.closest('.dark, .bg-sheet')).toBeNull();
      expect(chart.className).toContain('bg-card');
      expect(chart.innerHTML).toContain('var(--dot-on)');
      expect(chart.innerHTML).not.toContain('--sheet-fg');
      // Marked here when the list has it under "Your turn", and said to who can't see the mark.
      expect((await screen.findByTestId('quotes-turn')).textContent).toContain('Year-End Gala');
      const marked = [...chart.querySelectorAll('button')].filter((b) => b.querySelector('.bg-accent'));
      expect(marked).toHaveLength(1);
      expect(marked[0].getAttribute('aria-label')).toBe('Year-End Gala: $4,700 · Asked you a question');
      cleanup();
    }
    news.signals = null;
  });

  it('the chart tooltip shows each quote in its own currency', () => {
    renderList(ALL);
    // The chart opens under the total.
    fireEvent.click(screen.getByTestId('quotes-pipeline').closest('button')!);
    const column = (name: RegExp) => [...document.querySelectorAll<HTMLButtonElement>('button[aria-label]')].find((b) => name.test(b.getAttribute('aria-label') || ''))!;
    // Festival Lyon is in euros: its column reads €1.0k, not $1.0k.
    expect(column(/^Festival Lyon: /).querySelector('span')!.textContent).toBe('€1.0k');
    expect(column(/^Year-End Gala: /).querySelector('span')!.textContent).toBe('$4.7k');
  });

  it('an expired quote is not in the pipeline', () => {
    renderList([GALA, quote(5, { status: 'sent', client_name: 'Old Client', event_name: 'Old gig', valid_until: `${Y - 1}-01-01`, total: 900 })]);
    expect(openTotal('USD')).toBe('$4,700');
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

describe('review H1: the copy’s date is held on the save after a failed try', () => {
  const HELD = '33333333-3333-4333-8333-333333333333';
  // The first try failed after the quote's date was saved: it has its date and no event.
  const COPY_WITH_DATE = quote(8, {
    status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: `${Y + 1}-02-14`,
    valid_until: `${Y + 1}-01-20`, total: 4700,
  });
  const open = async (extra: Record<string, unknown> = {}) => {
    mocks.updateQuote.mockResolvedValue({ data: COPY_WITH_DATE, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    renderList([COPY_WITH_DATE], { onCreateNew: vi.fn(), onShowToast: extra.onShowToast ?? vi.fn(), focusQuoteId: COPY_WITH_DATE.id, onFocusConsumed: vi.fn() });
    return screen;
  };
  const edit = async () => {
    // The detail's Edit is not mocked: the list's own card opens the editor through the detail mock.
    await clickAndSettle(await screen.findByText('detail duplicate'));
  };

  it('a quote that already has its date (and no event) is held again', async () => {
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null });
    mocks.duplicateQuote.mockResolvedValue({ data: COPY_WITH_DATE, error: null });
    await open();
    await edit();
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    expect(mocks.holdQuoteDate.mock.calls[0][0]).toBe(COPY_WITH_DATE.id);
  });

  it('the lineup failing says so, apart from the date', async () => {
    const toast = vi.fn();
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null, lineupError: new Error('lineup refused') });
    mocks.duplicateQuote.mockResolvedValue({ data: COPY_WITH_DATE, error: null });
    await open({ onShowToast: toast });
    await edit();
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith('Quote updated and its date held, but the lineup was not added to the gig. Save the quote again to add it.', 'error'),
    );
  });
});

describe('review H2 + L5: Duplicate', () => {
  const COPY = quote(9, {
    status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null,
    valid_until: `${Y + 1}-01-20`, total: 4700,
  });
  const duplicate = async () => {
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    mocks.deleteQuote.mockResolvedValue({ error: null, eventError: null });
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    return screen.findByText('wizard save', undefined, { timeout: 10_000 });
  };

  it('a copy whose editor is closed without saving is deleted and leaves the list', async () => {
    await duplicate();
    expect(screen.getAllByText('Year-End Gala (copy)').length).toBeGreaterThan(0);
    await clickAndSettle(screen.getByText('wizard close'));
    expect(mocks.deleteQuote).toHaveBeenCalledWith(COPY.id);
    await waitFor(() => expect(screen.queryByText('Year-End Gala (copy)')).toBeNull());
  });

  it('a copy that was saved stays when the editor closes', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...COPY, client_name: 'Northwind' }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    await duplicate();
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
  });

  it('the detail stays open while the copy is made, and after a failure', async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.duplicateQuote.mockReturnValue(new Promise((res) => (finish = res)));
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    // Nothing closed beneath while the network call runs.
    expect(screen.getByText('detail duplicate')).toBeTruthy();
    await act(async () => finish({ data: null, error: new Error('offline') }));
    expect(screen.getByText('detail duplicate')).toBeTruthy();
    expect(screen.queryByText('wizard save')).toBeNull();
  });

  it('the detail closes only once the copy’s editor is open', async () => {
    await duplicate();
    expect(screen.queryByText('detail duplicate')).toBeNull();
  });
});

describe('review 2 M2: the date is held only when it is due', () => {
  const HELD = '33333333-3333-4333-8333-333333333333';
  // A draft with a date whose event the user removed on purpose: date, no event.
  const REMOVED = quote(7, { status: 'draft', client_name: 'Rachel Kim', event_name: 'Garden party', event_date: `${Y}-11-21`, total: 900 });
  const save = async () => {
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
  };
  const openEdit = async () => {
    await clickAndSettle(card('Garden party'));
    await clickAndSettle(await screen.findByText('detail edit'));
  };
  const setup = () => {
    mocks.updateQuote.mockResolvedValue({ data: REMOVED, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    renderList([REMOVED], { onCreateNew: vi.fn() });
  };

  it('a draft whose date did not change, and whose event was removed, is not held again', async () => {
    setup();
    mocks.wizardPayload = { clientName: 'Rachel K.' };
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.holdQuoteDate).not.toHaveBeenCalled();
  });

  it('a save that changes the date holds it', async () => {
    setup();
    mocks.updateQuote.mockResolvedValue({ data: { ...REMOVED, event_date: `${Y}-12-02` }, error: null });
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
  });

  it('a hold that failed earlier is tried again on the next save, once, with the date as it is', async () => {
    setup();
    mocks.updateQuote.mockResolvedValue({ data: { ...REMOVED, event_date: `${Y}-12-02` }, error: null });
    mocks.holdQuoteDate.mockResolvedValueOnce({ data: null, error: new Error('offline') }).mockResolvedValue({ data: HELD, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    // Same date this time (the editor opens on the saved quote): held because the first try failed.
    mocks.updateQuote.mockResolvedValue({ data: { ...REMOVED, event_date: `${Y}-12-02` }, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02`, clientName: 'Rachel K.' };
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    // Held now: a third save with the same date does not hold again.
    await openEdit();
    await save();
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(2);
  });
});

describe('a quote saved without a date, dated later: the date is held then', () => {
  const HELD = '33333333-3333-4333-8333-333333333333';
  const DATED = `${Y + 1}-05-08`;
  const undated = (status: string) => quote(6, { status, client_name: 'Rachel Kim', event_name: 'Garden party', event_date: null, total: 900 });
  const save = async () => {
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
  };
  const openEdit = async () => {
    await clickAndSettle(card('Garden party'));
    await clickAndSettle(await screen.findByText('detail edit'));
  };
  const setup = (row: ReturnType<typeof undated>, eventDate = DATED) => {
    mocks.updateQuote.mockResolvedValue({ data: { ...row, event_date: eventDate }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    mocks.wizardPayload = { eventDate };
    renderList([row], { onCreateNew: vi.fn() });
  };

  it.each(['draft', 'sent', 'viewed', 'negotiating'])('%s', async (status) => {
    setup(undated(status));
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    expect(mocks.holdQuoteDate.mock.calls[0][2]).toMatchObject({ eventDate: DATED });
  });

  it('a sent quote whose hold failed: the next save holds it, with the date as it is', async () => {
    setup(undated('sent'));
    mocks.holdQuoteDate.mockResolvedValueOnce({ data: null, error: new Error('offline') }).mockResolvedValue({ data: HELD, error: null });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(2));
  });

  it('a sent quote that had a date and whose event was removed is not held again by a new date', async () => {
    setup({ ...undated('sent'), event_date: `${Y + 1}-04-01` });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.holdQuoteDate).not.toHaveBeenCalled();
  });
});

describe('review 2 L3-L5: a copy and the lineup retry', () => {
  const COPY = quote(9, {
    status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null,
    valid_until: `${Y + 1}-01-20`, total: 4700,
  });
  const HELD = '33333333-3333-4333-8333-333333333333';
  const duplicate = async (extra: Record<string, unknown> = {}) => {
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    const view = renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn(), ...extra });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    return view;
  };

  it('L3: a copy whose delete failed offline stays out of the list and the pipeline, and is deleted once online', async () => {
    mocks.deleteQuote.mockResolvedValueOnce({ error: new Error('offline'), eventError: null });
    const view = await duplicate();
    await clickAndSettle(screen.getByText('wizard close'));
    expect(mocks.deleteQuote).toHaveBeenCalledTimes(1);
    // The list refetches and still has the copy (the delete never reached the server): it is not shown.
    view.rerender(<OpenedQuotes bandId={BAND} onClose={vi.fn()} realQuotes={[COPY, GALA]} onShowToast={vi.fn()} />);
    expect(screen.queryByText('Year-End Gala (copy)')).toBeNull();
    expect(openTotal('USD')).toBe('$4,700');
    mocks.deleteQuote.mockResolvedValue({ error: null, eventError: null });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(mocks.deleteQuote).toHaveBeenCalledTimes(2));
    expect(mocks.deleteQuote).toHaveBeenLastCalledWith(COPY.id);
  });

  it('L4: closing the editor while the copy’s save runs does not delete it', async () => {
    let land: (v: unknown) => void = () => {};
    mocks.updateQuote.mockReturnValue(new Promise((res) => (land = res)));
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    await duplicate();
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await clickAndSettle(screen.getByText('wizard close'));
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    await act(async () => land({ data: { ...COPY, client_name: 'Northwind' }, error: null }));
    await waitFor(() => expect(mocks.syncQuoteHoldEvent).toHaveBeenCalled());
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    expect(screen.getAllByText('Year-End Gala (copy)').length).toBeGreaterThan(0);
  });

  it('the editor of a copy closed without saving goes back to the list, never to the copy it deleted', async () => {
    const view = await duplicate();
    // The notification that opened the original is let go, as the app does.
    view.rerender(<OpenedQuotes bandId={BAND} onClose={vi.fn()} realQuotes={[COPY, GALA]} onShowToast={vi.fn()} />);
    await clickAndSettle(screen.getByText('wizard close'));
    expect(mocks.deleteQuote).toHaveBeenCalledWith(COPY.id);
    await waitFor(() => expect(screen.queryByText('wizard close')).toBeNull());
    await act(async () => { await new Promise((r) => setTimeout(r, 300)); });
    expect(screen.queryByText('detail edit')).toBeNull();
  });

  it('leaving Quotes with the copy still in the editor deletes it', async () => {
    const view = await duplicate();
    view.unmount();
    await waitFor(() => expect(mocks.deleteQuote).toHaveBeenCalledWith(COPY.id));
  });

  it('L5/L6: a gig whose lineup failed gets it on the next save; not once the quote is accepted', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...COPY, event_date: `${Y + 1}-02-14` }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null, lineupError: new Error('lineup refused') });
    mocks.markQuoteOutcome.mockResolvedValue({ data: { quote: { ...COPY, status: 'accepted', event_date: `${Y + 1}-02-14` }, gig: { eventId: HELD, confirmed: true }, undo: null }, error: null });
    mocks.wizardPayload = { eventDate: `${Y + 1}-02-14` };
    await duplicate({ onCreateNew: vi.fn() });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    // The next save (same date) puts the lineup on.
    const edit = async () => {
      await clickAndSettle(card('Year-End Gala (copy)'));
      await clickAndSettle(await screen.findByText('detail edit'));
      await act(async () => {
        fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
      });
      await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    };
    // As stored now: the quote points at its gig.
    mocks.updateQuote.mockResolvedValue({ data: { ...COPY, event_date: `${Y + 1}-02-14`, converted_to_event_id: HELD }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: HELD, error: null });
    // Sixth review Q2: a lineup done by hand in the gig stays, and is said at the step that confirms it: still owed.
    mocks.putQuoteLineupOnGig.mockResolvedValueOnce(LINEUP_BY_HAND);
    await edit();
    expect(lineupOwed(COPY.id)).toBe(true);
    mocks.putQuoteLineupOnGig.mockClear();
    mocks.putQuoteLineupOnGig.mockResolvedValue(null);
    await edit();
    expect(mocks.putQuoteLineupOnGig).toHaveBeenCalledWith(HELD, expect.any(Array));
    // Confirmed since (accepted): nothing left to put on it.
    mocks.putQuoteLineupOnGig.mockClear();
    await clickAndSettle(card('Year-End Gala (copy)'));
    await clickAndSettle(await screen.findByText('detail accept'));
    await waitFor(() => expect(mocks.markQuoteOutcome).toHaveBeenCalled());
    await edit();
    expect(mocks.putQuoteLineupOnGig).not.toHaveBeenCalled();
  });

  // The lineup still owed goes on before the step that confirms the gig (quoteAnswerSteps.test.ts);
  // refused again, the person is told.
  describe('second review (9): the gig is confirmed without its lineup', () => {
    const SENT = quote(5, { status: 'sent', client_name: 'Dana Ruiz', event_name: 'Harbor gala', event_date: `${Y + 1}-02-14`, total: 1000, converted_to_event_id: HELD });
    const accepted = { ...SENT, status: 'accepted' };
    const without = 'The gig is confirmed, but its lineup was not added. Add the musicians in the gig.';
    const press = async (button: string) => {
      await clickAndSettle(card('Harbor gala'));
      await clickAndSettle(await screen.findByText(button));
    };
    const said = (toast: ReturnType<typeof vi.fn>) => toast.mock.calls.map(([m]) => m);

    it.each([[true, without], [undefined, 'Quote accepted. The gig is confirmed.']])('the answer (lineup missing: %s)', async (lineupError, words) => {
      const onShowToast = vi.fn();
      mocks.markQuoteOutcome.mockResolvedValue({ data: { quote: accepted, gig: { eventId: HELD, confirmed: true }, undo: null, lineupError }, error: null });
      renderList([SENT], { onShowToast });
      await press('detail accept');
      expect(said(onShowToast)).toContain(words);
    });

    it.each([[true, without], [undefined, 'Gig confirmed']])('Try again (lineup missing: %s)', async (lineupError, words) => {
      const onShowToast = vi.fn();
      mocks.markQuoteOutcome.mockResolvedValue({ data: { quote: accepted, gig: { eventId: HELD, confirmed: false }, undo: null }, error: null });
      mocks.gigFromAcceptedQuote.mockResolvedValue({ data: { eventId: HELD, created: false, confirmed: true, lineupError }, error: null });
      renderList([SENT], { onShowToast });
      await press('detail accept');
      await press('detail retry gig');
      expect(said(onShowToast)).toContain(words);
    });
  });
});

describe('review of the merged branch (F2, F4)', () => {
  const HELD = '33333333-3333-4333-8333-333333333333';
  const SENT = quote(6, { status: 'sent', client_name: 'Maya Chen', event_name: 'Chen wedding', event_date: `${Y + 1}-02-14`, total: 4700, converted_to_event_id: HELD });
  const editIt = async () => {
    await clickAndSettle(card('Chen wedding'));
    await clickAndSettle(await screen.findByText('detail edit'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
  };

  it('F2: answered while it is open in the editor, closed without saving: the list says Accepted', async () => {
    const onQuotesChanged = vi.fn();
    renderList([SENT], { onQuotesChanged });
    await editIt();
    await clickAndSettle(screen.getByText('wizard sees the answer'));
    expect(onQuotesChanged).toHaveBeenCalled();
    await clickAndSettle(screen.getByText('wizard close'));
    expect(within(card('Chen wedding')).getByText('Accepted')).toBeTruthy();
    expect(mocks.updateQuote).not.toHaveBeenCalled();
  });
});

describe('review 3 M3 + L5', () => {
  const HELD = '33333333-3333-4333-8333-333333333333';
  const REMOVED = quote(7, { status: 'draft', client_name: 'Rachel Kim', event_name: 'Garden party', event_date: `${Y}-11-21`, total: 900 });
  const save = async () => {
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
  };
  const openEdit = async () => {
    await clickAndSettle(card('Garden party'));
    await clickAndSettle(await screen.findByText('detail edit'));
  };

  it('M3: a failed hold survives Quotes closing and opening: the next save with the same date holds it', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...REMOVED, event_date: `${Y}-12-02` }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    mocks.holdQuoteDate.mockResolvedValueOnce({ data: null, error: new Error('offline') }).mockResolvedValue({ data: HELD, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    const first = renderList([REMOVED], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    // Quotes is closed and opened again (the quote still shows the date, no event).
    first.unmount();
    cleanup();
    const again = { ...REMOVED, event_date: `${Y}-12-02` } as DbQuote;
    renderList([again], { onCreateNew: vi.fn() });
    mocks.updateQuote.mockResolvedValue({ data: again, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02`, clientName: 'Rachel K.' };
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(2));
  });

  it('review 4 M2: a failed sync of an existing gig does not make the next save hold the date again (a removed gig stays removed)', async () => {
    mocks.updateQuote.mockResolvedValue({ data: REMOVED, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: new Error('offline') });
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null });
    mocks.wizardPayload = { clientName: 'Rachel K.' };
    const first = renderList([REMOVED], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    first.unmount();
    cleanup();
    // The gig was deleted meanwhile: the sync finds none, and the date (unchanged) is not held again.
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    renderList([REMOVED], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.holdQuoteDate).not.toHaveBeenCalled();
  });

  it('review 4 H1: a copy closed mid-save and saved must not leave a flag that deletes the next copy whose first save fails', async () => {
    const COPY_A = quote(9, { status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null, valid_until: `${Y + 1}-01-20`, total: 4700 });
    const COPY_B = quote(8, { status: 'draft', client_name: 'Northwind Conferences', event_name: 'Gala second (copy)', event_date: null, valid_until: `${Y + 1}-01-20`, total: 4700 });
    mocks.duplicateQuote.mockResolvedValueOnce({ data: COPY_A, error: null }).mockResolvedValueOnce({ data: COPY_B, error: null });
    mocks.deleteQuote.mockResolvedValue({ error: null, eventError: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: null });
    let landA: (v: unknown) => void = () => {};
    mocks.updateQuote.mockReturnValueOnce(new Promise((res) => (landA = res)));
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    // A: editor closed while its save runs; the save works.
    await clickAndSettle(screen.getByText('wizard close'));
    await act(async () => landA({ data: { ...COPY_A, client_name: 'Northwind' }, error: null }));
    await waitFor(() => expect(mocks.syncQuoteHoldEvent).toHaveBeenCalled());
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    // B: a second copy; its first save fails while its editor is open.
    await clickAndSettle(card('Year-End Gala'));
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    mocks.updateQuote.mockResolvedValue({ data: null, error: new Error('offline') });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalledTimes(2));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    expect(screen.getAllByText('Gala second (copy)').length).toBeGreaterThan(0);
  });

  it('L5: a copy whose first save fails after its editor was closed is discarded', async () => {
    const COPY = quote(9, { status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null, valid_until: `${Y + 1}-01-20`, total: 4700 });
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    mocks.deleteQuote.mockResolvedValue({ error: null, eventError: null });
    let land: (v: unknown) => void = () => {};
    mocks.updateQuote.mockReturnValue(new Promise((res) => (land = res)));
    renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await clickAndSettle(screen.getByText('wizard close'));
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    await act(async () => land({ data: null, error: new Error('offline') }));
    await waitFor(() => expect(mocks.deleteQuote).toHaveBeenCalledWith(COPY.id));
    expect(screen.queryByText('Year-End Gala (copy)')).toBeNull();
  });

  it('review 5 H: a hold that was due is tried on the next save when the sync itself failed first', async () => {
    const DATELESS = { ...REMOVED, event_date: null } as unknown as DbQuote;
    const dated = { ...REMOVED, event_date: `${Y}-12-02` } as DbQuote;
    mocks.updateQuote.mockResolvedValue({ data: dated, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValueOnce({ data: null, error: new Error('offline') }).mockResolvedValue({ data: null, error: null });
    mocks.holdQuoteDate.mockResolvedValue({ data: HELD, error: null });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    renderList([DATELESS], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(mocks.holdQuoteDate).not.toHaveBeenCalled();
    // The date is as saved now; it was never held.
    await openEdit();
    await save();
    await waitFor(() => expect(mocks.holdQuoteDate).toHaveBeenCalledTimes(1));
  });

  it('review 5 H: a new date whose sync failed on a quote with its gig is not a hold to make later', async () => {
    const linked = { ...REMOVED, converted_to_event_id: HELD } as unknown as DbQuote;
    mocks.updateQuote.mockResolvedValue({ data: { ...linked, event_date: `${Y}-12-02` }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: new Error('offline') });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    renderList([linked], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(quoteHoldFailed(REMOVED.id)).toBe(false);
  });

  it('review 6 M1: nor is one whose old gig (linked only by quote_id) was found before the sync failed', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...REMOVED, event_date: `${Y}-12-02` }, error: null });
    mocks.syncQuoteHoldEvent.mockResolvedValue({ data: null, error: new Error('offline'), gigFound: true });
    mocks.wizardPayload = { eventDate: `${Y}-12-02` };
    renderList([REMOVED], { onCreateNew: vi.fn() });
    await openEdit();
    await save();
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
    expect(quoteHoldFailed(REMOVED.id)).toBe(false);
  });

  it('review 5 M: a copy whose first save fails after Quotes was left is discarded', async () => {
    const COPY = quote(9, { status: 'draft', client_name: 'Northwind Conferences', event_name: 'Year-End Gala (copy)', event_date: null, valid_until: `${Y + 1}-01-20`, total: 4700 });
    mocks.duplicateQuote.mockResolvedValue({ data: COPY, error: null });
    mocks.deleteQuote.mockResolvedValue({ error: null, eventError: null });
    let land: (v: unknown) => void = () => {};
    mocks.updateQuote.mockReturnValue(new Promise((res) => (land = res)));
    const view = renderList([GALA], { focusQuoteId: GALA.id, onFocusConsumed: vi.fn() });
    await clickAndSettle(await screen.findByText('detail duplicate'));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    view.unmount();
    expect(mocks.deleteQuote).not.toHaveBeenCalled();
    await act(async () => land({ data: null, error: new Error('offline') }));
    await waitFor(() => expect(mocks.deleteQuote).toHaveBeenCalledWith(COPY.id));
  });

  it('audit M1: quotes that did not load say so, with Try again, never "No quotes yet"', async () => {
    const onRetryLoad = vi.fn();
    renderList(null as unknown as DbQuote[], { loadFailed: true, loading: false, onRetryLoad });
    expect(screen.getByText('Couldn’t load your quotes')).toBeTruthy();
    expect(screen.queryByText('No quotes yet')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetryLoad).toHaveBeenCalled();
  });

  it('audit M1: another band whose quotes did not load never shows the first band’s', async () => {
    const view = renderList([GALA]);
    expect(await screen.findByText(/Year-End Gala/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Year-End Gala/));
    expect(await screen.findByText('detail duplicate')).toBeTruthy();
    view.rerender(<OpenedQuotes bandId="b-other" onClose={vi.fn()} realQuotes={null} loadFailed onRetryLoad={vi.fn()} onShowToast={vi.fn()} />);
    await waitFor(() => expect(screen.queryByText('detail duplicate')).toBeNull());
    expect(screen.queryByText(/Year-End Gala/)).toBeNull();
    expect(screen.getByText('Couldn’t load your quotes')).toBeTruthy();
  });
});

// Two-day walk, Dec 25: "Dana Whitfield / DANA WHITFIELD", and "Sent today / sent Nov 16".
describe('a quote with no title of its own', () => {
  it('says its client once', () => {
    renderList([quote(9, { status: 'draft', client_name: 'Dana Whitfield', event_name: 'Dana Whitfield', event_date: `${Y}-11-28`, total: 1300 })]);
    expect(card('Dana Whitfield').textContent!.match(/Dana Whitfield/g)).toHaveLength(1);
  });
});

// Dec 26: from Home every one of these only opened the quote: "Reply" and "Open balance" did less than here.
describe('opened from Home’s row: what the same button does here', () => {
  const from = (q: DbQuote, turn: { state: string; step: string }) => {
    mocks.gigFromAcceptedQuote.mockResolvedValue({ data: { eventId: 'e1', confirmed: true, created: false }, error: null });
    renderList(ALL, { focusQuoteId: q.id, focusTurn: { group: 'turn', ...turn } });
  };
  it.each([
    ['reply', GALA, 'question'],
    ['balance', WEDDING, 'balance_due'],
  ])('%s: the quote, on it', async (step, q, state) => {
    from(q, { state, step });
    expect((await screen.findByRole('button', { name: 'detail duplicate' })).dataset.start).toBe(step);
  });
  it.each(['send', 'update', 'remind'])('%s: the sheet that sends it', async (step) => {
    from(LYON, { state: 'changed', step });
    expect((await screen.findByTestId('share')).textContent).toBe(LYON.id);
  });
  it('a new date: the editor', async () => {
    from(LYON, { state: 'expired', step: 'renew' });
    expect((await screen.findByRole('button', { name: 'wizard save' })).dataset.quoteId).toBe(LYON.id);
  });
  it('the gig: made, once', async () => {
    from(WEDDING, { state: 'gig_waiting', step: 'gig' });
    await waitFor(() => expect(mocks.gigFromAcceptedQuote).toHaveBeenCalledWith(WEDDING.id));
    await act(async () => {});
    expect(mocks.gigFromAcceptedQuote).toHaveBeenCalledTimes(1);
  });
  it('no step (its notice): the quote', async () => {
    renderList(ALL, { focusQuoteId: GALA.id });
    expect((await screen.findByRole('button', { name: 'detail duplicate' })).dataset.start).toBe('');
  });
});

describe('the right side says what the list knows', () => {
  it('a filter or a search that shows none: no quote is offered to tap', async () => {
    columns.on = true;
    renderList([DRAFT]);
    const right = await screen.findByTestId('quotes-start');
    expect(right.textContent).toContain('Tap a quote');
    fireEvent.click(screen.getByRole('button', { name: 'Search quotes' }));
    fireEvent.change(await screen.findByPlaceholderText('Client or event'), { target: { value: 'zither' } });
    await waitFor(() => expect(screen.getByTestId('quotes-start').textContent).not.toContain('Tap a quote'));
    columns.on = false;
  });
});
