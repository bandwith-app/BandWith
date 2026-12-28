/**
 * Point 10 (owner, Dec 15): after saving changes to a quote the client
 * already has, the next step is clear: the update sheet ("Send the update"),
 * which emails it by itself when Send to client was pressed. It opens once
 * the client's page shows the new version (never racing that publish).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const BAND = '11111111-1111-4111-8111-111111111111';
const QUOTE = '22222222-2222-4222-8222-222222222222';

const mocks = vi.hoisted(() => ({
  updateQuote: vi.fn(),
  republish: vi.fn(),
  share: vi.fn(),
  saveOpts: {} as Record<string, unknown>,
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
  syncQuoteHoldEvent: vi.fn().mockResolvedValue({ data: null, error: null }),
}));
vi.mock('@/lib/services/quoteLinks', () => ({ republishClientQuote: mocks.republish }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: BAND, name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('@/app/components/quotes/QuoteCreationWizard', () => ({
  QuoteCreationWizard: (p: { onCreate: (q: any, o?: any) => void; initialData?: any }) => (
    <button type="button" onClick={() => p.onCreate({ ...(p.initialData || {}), total: 4800 }, mocks.saveOpts)}>
      wizard save
    </button>
  ),
}));
vi.mock('@/app/components/quotes/QuoteDetailModal', () => ({
  QuoteDetailModal: (p: { quote: any; onEdit: (q: any) => void }) => (
    <button type="button" onClick={() => p.onEdit(p.quote)}>
      detail edit
      <span data-testid="open-status">{p.quote.status}</span>
    </button>
  ),
}));
vi.mock('@/app/components/quotes/QuoteShareModal', () => ({
  QuoteShareModal: (p: { kind?: string; autoSendEmail?: boolean; quote: { id: string }; onSent: (id: string, status: string) => void }) => {
    mocks.share(p);
    return <div onClick={() => p.onSent(p.quote.id, 'SENT')} data-testid="share" data-kind={p.kind ?? 'sent'} data-auto={String(!!p.autoSendEmail)} />;
  },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuotesExpanded } from '../QuotesExpanded';
import type { Quote as DbQuote } from '@/lib/services/quotes';

const row = {
  id: QUOTE, band_id: BAND, quote_number: 'Q-2027-0007', status: 'sent', client_name: 'Jordan Lee',
  client_email: 'jordan@brooklynevents.example', event_name: 'Rooftop wedding', event_date: '2027-06-12',
  currency: 'USD', total: 4200, musicians: [],
} as unknown as DbQuote;

const rows = [row];
/** As the app does it: the quote asked for is asked once. */
const Page = () => {
  const [focus, setFocus] = React.useState<string | null>(QUOTE);
  return <QuotesExpanded bandId={BAND} onClose={vi.fn()} realQuotes={rows} onShowToast={vi.fn()} focusQuoteId={focus} onFocusConsumed={() => setFocus(null)} />;
};
const editAndSave = async () => {
  render(<Page />);
  await act(async () => {
    fireEvent.click(await screen.findByText(/detail edit/));
    await new Promise((r) => setTimeout(r, 50));
  });
  await act(async () => {
    fireEvent.click(await screen.findByText('wizard save', undefined, { timeout: 10_000 }));
  });
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.saveOpts = {};
});

describe('QuotesExpanded: the step after editing a sent quote (point 10)', () => {
  it('Save: the client page shows version 3, so the update sheet opens (kind updated, nothing sent by itself)', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...row, total: 4800 }, error: null });
    mocks.republish.mockResolvedValue({ data: 3, previous: 2, error: null });
    await editAndSave();
    const sheet = await screen.findByTestId('share');
    expect(sheet.getAttribute('data-kind')).toBe('updated');
    expect(sheet.getAttribute('data-auto')).toBe('false');
  });

  it('Send to client: the update sheet opens after the publish and emails the update by itself', async () => {
    mocks.saveOpts = { share: true, send: true };
    let finish: (v: unknown) => void = () => {};
    mocks.updateQuote.mockResolvedValue({ data: { ...row, total: 4800 }, error: null });
    mocks.republish.mockReturnValue(new Promise((r) => { finish = r; }));
    await editAndSave();
    // Not before the client page has the new version (the sheet would race it).
    expect(screen.queryByTestId('share')).toBeNull();
    await act(async () => finish({ data: 3, previous: 2, error: null }));
    const sheet = await screen.findByTestId('share');
    expect(sheet.getAttribute('data-kind')).toBe('updated');
    expect(sheet.getAttribute('data-auto')).toBe('true');
  });

  // F5 (the walk, Dec 27): sent from the sheet after "Save & share", the quote beneath still said
  // "Draft · Not sent yet", with a big Send: only the list had followed.
  it('sent from the sheet: the open quote says Sent at once', async () => {
    mocks.saveOpts = { share: true };
    mocks.updateQuote.mockResolvedValue({ data: { ...row, status: 'draft', total: 4800 }, error: null });
    mocks.republish.mockResolvedValue({ data: null, error: null });
    await editAndSave();
    const sheet = await screen.findByTestId('share');
    expect(screen.getByTestId('open-status').textContent).toBe('DRAFT');
    fireEvent.click(sheet);
    expect(screen.getByTestId('open-status').textContent).toBe('SENT');
  });

  it('Save with nothing new for the client (same version): no sheet', async () => {
    mocks.updateQuote.mockResolvedValue({ data: { ...row }, error: null });
    mocks.republish.mockResolvedValue({ data: 2, previous: 2, error: null });
    await editAndSave();
    await waitFor(() => expect(mocks.republish).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByTestId('share')).toBeNull();
  });
});
