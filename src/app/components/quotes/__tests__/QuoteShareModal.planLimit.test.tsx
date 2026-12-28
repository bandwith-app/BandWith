/**
 * Payments review 12-13 (F11): the monthly client-event limit is checked
 * BEFORE the quote reaches the client. The send is recorded
 * (bw_quote_link_mark_sent, which runs the plan guard) right after the
 * publish and before any channel gets the link: WhatsApp, SMS, Copy and
 * Email. A refusal (BW_PLAN_LIMIT) sends nothing on any channel; the plan
 * sheet opens by itself (the Supabase client's fetch), with no second error.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN_B = 'b'.repeat(64);
const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  publish: vi.fn(),
  markSent: vi.fn(),
  contact: vi.fn(),
  state: vi.fn(),
  email: vi.fn(),
  writeText: vi.fn(async () => {}),
}));
const plan = vi.hoisted(() => ({ now: null as unknown, counts: vi.fn(async (_fn: string, _args: unknown) => ({ data: true as unknown, error: null })) }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (fn: string, args: unknown) => (fn === 'bw_send_counts' ? plan.counts(fn, args) : undefined), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => plan.now, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(), openFile: vi.fn(), openExternal: vi.fn(async () => {}) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD' })),
}));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: mocks.generate,
  uploadQuotePdfForSharing: vi.fn(async () => null),
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getQuoteContact: mocks.contact,
  publishQuoteLink: mocks.publish,
  sendQuoteEmail: mocks.email,
  markQuoteLinkSent: mocks.markSent,
}));

import { QuoteShareModal } from '../QuoteShareModal';
import { openExternal } from '@/lib/nativeFiles';
import { planRefusal } from '@/lib/userError';

const quote = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', status: 'SENT', clientName: 'Jordan Lee',
  clientEmail: 'jordan@brooklynevents.example', clientPhone: '+1 646 555 0199', currency: 'USD', total: 4200,
  eventName: 'Rooftop wedding', eventDate: '2099-06-12', musicians: [], customItems: [],
} as any;
const jordan = { client_name: 'Jordan Lee', client_email: 'jordan@brooklynevents.example', client_phone: '+1 646 555 0199', total: 4200, currency: 'USD' };
const linkB = { id: 'link-b', token: TOKEN_B, status: 'sent', lang: 'en', revoked_at: null, version: 2 };

const button = (title: string) => screen.getByText(title).closest('button') as HTMLButtonElement;
const open = () =>
  render(<QuoteShareModal isOpen quote={quote} bandId="00000000-0000-0000-0000-000000000001" bandName="The Night Shift" onClose={() => {}} />);
const ready = () => waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });

beforeEach(() => {
  window.open = vi.fn(() => null) as never;
  mocks.generate.mockImplementation(async () => ({ pdfBlob: new Blob(['%PDF']), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: [], fileName: 'q.pdf' }));
  mocks.markSent.mockResolvedValue({ data: 'sent', error: null });
  mocks.contact.mockResolvedValue({ data: jordan, error: null });
  mocks.state.mockResolvedValue({ data: { link: linkB, activity: [] }, error: null });
  mocks.publish.mockResolvedValue({ data: { token: TOKEN_B, status: 'sent', version: 3, revoked: false }, error: null });
  mocks.email.mockResolvedValue({ ok: true });
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: mocks.writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  for (const m of Object.values(mocks)) m.mockReset();
  vi.mocked(openExternal).mockClear();
});

// As markQuoteLinkSent gives it: already in words (quoteLinks.ts asError). The raw one hid the bug (walk 12-28, G4).
const LIMIT = planRefusal({ message: 'BW_PLAN_LIMIT:client_events_month', details: 'BW_PLAN_LIMIT:client_events_month used=3 limit=3', code: 'P0001' });
const draftQuote = { ...quote, status: 'DRAFT' };
const openDraft = () => {
  mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
  return render(<QuoteShareModal isOpen quote={draftQuote} bandId="00000000-0000-0000-0000-000000000001" bandName="The Night Shift" onClose={() => {}} />);
};

describe('QuoteShareModal F11: the send is recorded before the client gets the link', () => {
  it('WhatsApp: recorded first, then opened', async () => {
    openDraft();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(mocks.markSent.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(openExternal).mock.invocationCallOrder[0]);
  });

  it('WhatsApp over the limit: nothing opens', async () => {
    mocks.markSent.mockResolvedValue({ data: null, error: LIMIT });
    openDraft();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(openExternal).not.toHaveBeenCalled();
    expect(screen.queryByText('The client page could not be updated. Try again.')).toBeNull();
  });

  it('Copy over the limit: nothing is copied', async () => {
    mocks.markSent.mockResolvedValue({ data: null, error: LIMIT });
    openDraft();
    await ready();
    fireEvent.click(button('Copy message & link'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(mocks.writeText).not.toHaveBeenCalled();
    expect(screen.queryByText('Could not copy the link.')).toBeNull();
  });

  it('Copy: recorded before the text is copied', async () => {
    openDraft();
    await ready();
    fireEvent.click(button('Copy message & link'));
    await waitFor(() => expect(mocks.writeText).toHaveBeenCalledTimes(1));
    expect(mocks.markSent.mock.invocationCallOrder[0]).toBeLessThan(mocks.writeText.mock.invocationCallOrder[0]);
  });

  it('Email: recorded first; over the limit no email goes', async () => {
    openDraft();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Send by email' }));
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    expect(mocks.markSent.mock.invocationCallOrder[0]).toBeLessThan(mocks.email.mock.invocationCallOrder[0]);
    cleanup();
    mocks.email.mockClear();
    mocks.markSent.mockResolvedValue({ data: null, error: LIMIT });
    openDraft();
    await ready();
    fireEvent.click(screen.getByRole('button', { name: 'Send by email' }));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(2));
    await new Promise((r) => setTimeout(r, 50));
    expect(mocks.email).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
  });
});

describe('before the send that uses the month (walk 12-28, G11)', () => {
  const line = () => screen.queryByTestId('client-event-note');
  const free = { enforced: true, plan: 'free', isAdmin: true, limits: { client_events_month: 1 }, usage: { client_events_month: 0 } };
  afterEach(() => {
    plan.now = null;
    plan.counts.mockClear();
  });

  it('a Free admin reads it over the button, and what the server is asked about is this quote', async () => {
    plan.now = free;
    open();
    await ready();
    await waitFor(() => expect(line()?.textContent).toMatch(/^Uses this month’s client event\. The next one opens on /));
    expect(plan.counts).toHaveBeenCalledWith('bw_send_counts', { p_quote_id: quote.id, p_contract_id: null, p_event_id: null });
  });

  it('its gig already reached the client, or the plan has no limit: nothing', async () => {
    plan.now = free;
    plan.counts.mockResolvedValueOnce({ data: false, error: null });
    open();
    await ready();
    await waitFor(() => expect(plan.counts).toHaveBeenCalled());
    expect(line()).toBeNull();
    cleanup();
    plan.now = { ...free, plan: 'pro', limits: { client_events_month: null } };
    open();
    await ready();
    expect(line()).toBeNull();
  });
});
