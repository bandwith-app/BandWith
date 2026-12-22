/**
 * Block 7 wizard review, the editor's host:
 * - M2: a new quote discarded because another quote opens over it drops its device draft.
 * - M5: after "Reload the quote" in the editor, the save compares with the quote as reloaded.
 * - 2nd review M2: a quote saved without its lineup answers false (the leave question stays) and moves the baseline.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({
  updateQuote: vi.fn(),
  saveQuoteLineup: vi.fn(),
  discard: vi.fn(),
  result: [] as unknown[],
  payload: null as any,
  fresh: null as any,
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
  updateQuote: mocks.updateQuote,
  saveQuoteLineup: mocks.saveQuoteLineup,
  saveQuoteWithLineup: async (id: string, updates: unknown, lineup: { musicians: unknown; base: unknown }) => {
    const q = await mocks.updateQuote(id, updates);
    if (q.error || !q.data) return { data: null, lineup: null, error: q.error };
    const l = await mocks.saveQuoteLineup(id, lineup.musicians, lineup.base);
    return { data: q.data, lineup: l.data, error: null, lineupError: l.error };
  },
  syncQuoteHoldEvent: vi.fn().mockResolvedValue({ data: null, error: null }),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: vi.fn().mockResolvedValue({ error: null }) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
// The wizard: buttons that act as the editor does.
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({
  QuoteCreationWizard: (p: { onCreate: (q: any, o?: any) => any; initialData?: any; discardRef?: { current: (() => void) | null }; onReloaded?: (q: any) => void; onDraftTasks?: (tasks: unknown[]) => void }) => {
    if (p.discardRef) p.discardRef.current = mocks.discard;
    return (
      <>
        <button type="button" onClick={async () => mocks.result.push(await p.onCreate({ ...(p.initialData || {}), ...mocks.payload }, {}))}>
          wizard save
        </button>
        <button type="button" onClick={async () => mocks.result.push(await p.onCreate({ ...mocks.payload }, { openSavedDraft: true }))}>
          wizard save and open draft
        </button>
        <button type="button" onClick={() => p.onDraftTasks?.([{ title: 'Book the PA' }])}>
          wizard draft list
        </button>
        <button type="button" onClick={() => p.onReloaded?.(mocks.fresh)}>
          wizard reload
        </button>
      </>
    );
  },
}));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onEdit: (q: any) => void }) => (
    <button type="button" onClick={() => p.onEdit(p.quote)}>
      detail edit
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
import { dbQuoteToAppQuote, type Quote as DbQuote } from '@/lib/services/quotes';

const row = {
  id: QUOTE,
  band_id: BAND,
  quote_number: 'Q-2027-0007',
  status: 'sent',
  client_name: 'Jordan Lee',
  event_name: 'Rooftop wedding',
  event_date: '2027-06-12',
  venue_name: '230 Fifth',
  venue_city: 'New York',
  currency: 'USD',
  total: 2400,
  updated_at: '2026-12-01T10:00:00Z',
  musicians: [{ id: 'm-1', quote_id: QUOTE, name: 'Maya Brooks', instrument: 'Vocals', fee: 400, is_external: false, is_available: true }],
} as unknown as DbQuote;

const clickAndSettle = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
    await new Promise((r) => setTimeout(r, 50));
  });
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.result.length = 0;
  mocks.payload = null;
  mocks.fresh = null;
});

describe('M2: another quote opens over a new one', () => {
  it('Discard drops the new quote’s draft on the device first', async () => {
    const props = { bandId: BAND, onClose: vi.fn(), realQuotes: [row], onShowToast: vi.fn(), onCreateNew: vi.fn() };
    const view = render(<QuotesExpanded {...props} />);
    await clickAndSettle(screen.getByRole('button', { name: 'New quote' }));
    await screen.findByText('wizard save', undefined, { timeout: 10_000 });
    view.rerender(<QuotesExpanded {...props} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await screen.findByText('Open another quote?');
    expect(mocks.discard).not.toHaveBeenCalled();
    await clickAndSettle(screen.getByRole('button', { name: 'Discard' }));
    expect(mocks.discard).toHaveBeenCalledTimes(1);
  });
});

describe('M5: Reload the quote moves the baseline', () => {
  it('after a reload the save sends only what changed since it, against the reloaded quote', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...row, client_name: 'Jordan Lee-Park', total: 3000, status: 'accepted' }, error: null });
    // The quote as saved now: the client accepted, the total moved.
    mocks.fresh = dbQuoteToAppQuote({ ...row, total: 3000, status: 'accepted', venue_name: 'The Loft', updated_at: '2026-12-02T09:00:00Z' } as DbQuote);
    mocks.payload = {};
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await clickAndSettle(await screen.findByText('detail edit'));
    await clickAndSettle(await screen.findByText('wizard reload', undefined, { timeout: 10_000 }));
    // The reloaded editor saves its own fields: the quote as reloaded, plus the change.
    mocks.payload = { ...mocks.fresh, clientName: 'Jordan Lee-Park' };
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save'));
    });
    await waitFor(() => expect(mocks.updateQuote).toHaveBeenCalledTimes(1));
    const updates = mocks.updateQuote.mock.calls[0][1] as Record<string, unknown>;
    expect(updates.client_name).toBe('Jordan Lee-Park');
    // The venue the client's answer came with is not "changed" by this save, and the stale-edit
    // check reads the quote as reloaded (its updated_at), not as first opened.
    expect(updates).not.toHaveProperty('venue_name');
    expect(updates.edit_base_at).toBe('2026-12-02T09:00:00Z');
  });
});

describe('2nd review M2: a quote saved without its lineup keeps the leave question open', () => {
  it('the save answers false (the typed lineup is not lost), and the next save retries only the lineup', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...row, event_name: 'Rooftop wedding 2' }, error: null });
    mocks.saveQuoteLineup.mockResolvedValueOnce({ data: null, error: new Error('lineup failed') });
    mocks.payload = { eventName: 'Rooftop wedding 2', musicians: [{ id: 'x', name: 'Sam Ortiz', instrument: 'Bass', fee: 350, isExternal: true }] };
    const onShowToast = vi.fn();
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={onShowToast} focusQuoteId={QUOTE} onFocusConsumed={vi.fn()} />);
    await clickAndSettle(await screen.findByText('detail edit'));
    await act(async () => {
      fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
    });
    await waitFor(() => expect(mocks.result.length).toBe(1));
    expect(mocks.result[0]).toBe(false);
    expect(JSON.stringify(onShowToast.mock.calls)).toContain('Quote saved, but the lineup was not');
    // The editor is still there with what was typed, and the device draft was not cleared.
    expect(screen.getByText('wizard save')).toBeTruthy();
    expect(mocks.discard).not.toHaveBeenCalled();
    // Save again: the baseline is the saved quote, so only the lineup is sent again.
    mocks.saveQuoteLineup.mockResolvedValueOnce({ data: { musicians: [], confirmed: false, synced: false }, error: null });
    await act(async () => {
      fireEvent.click(screen.getByText('wizard save'));
    });
    await waitFor(() => expect(mocks.saveQuoteLineup).toHaveBeenCalledTimes(2));
    const second = mocks.updateQuote.mock.calls[1][1] as Record<string, unknown>;
    expect(second).not.toHaveProperty('event_name');
  });
});

describe('3rd review M1: saved on the way to a waiting draft', () => {
  it('the editor stays open for the draft; a plain save still closes it', async () => {
    mocks.payload = { clientName: 'Rachel Kim' };
    const onCreateNew = vi.fn(async (_q: unknown, _o: unknown, close: () => void) => {
      close();
      return true;
    });
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} onCreateNew={onCreateNew} />);
    await clickAndSettle(screen.getByRole('button', { name: 'New quote' }));
    await clickAndSettle(await screen.findByText('wizard save and open draft', undefined, { timeout: 10_000 }));
    expect(mocks.result).toEqual([true]);
    expect(screen.queryByText('wizard save')).toBeTruthy();
    await clickAndSettle(screen.getByText('wizard save'));
    await waitFor(() => expect(screen.queryByText('wizard save')).toBeNull());
  });
});

describe('4th review Low 1: a draft’s to-do list reaches the app’s save', () => {
  it('New quote from Quotes: the list of the restored or opened draft goes with the save', async () => {
    mocks.payload = { clientName: 'Rachel Kim' };
    const onCreateNew = vi.fn(async (..._args: unknown[]) => true);
    render(<QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={[row]} onShowToast={vi.fn()} onCreateNew={onCreateNew} />);
    await clickAndSettle(screen.getByRole('button', { name: 'New quote' }));
    await clickAndSettle(await screen.findByText('wizard draft list', undefined, { timeout: 10_000 }));
    await clickAndSettle(screen.getByText('wizard save'));
    expect(onCreateNew.mock.calls[0][4]).toEqual([{ title: 'Book the PA' }]);
  });
});
