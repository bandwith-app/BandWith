/**
 * The third walk, S2: Share quote after the yes. The sheet and the message say what the client's page says now: the
 * quote they accepted and its money, or a change that waits for their yes or no (and nothing published over it).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN = 'c'.repeat(64);
const m = vi.hoisted(() => ({ generate: vi.fn(), publish: vi.fn(), markSent: vi.fn(), contact: vi.fn(), state: vi.fn(), gig: vi.fn(), email: vi.fn(), open: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(async () => 'downloaded'), openFile: vi.fn(), openExternal: m.open }));
vi.mock('@/lib/services/pricing', async (orig) => ({ ...(await orig<typeof import('@/lib/services/pricing')>()), getBandPricing: vi.fn(async () => ({ currency: 'USD', default_vat_rate: 0, country: 'US' })) }));
vi.mock('@/lib/services/quotePdf', () => ({ generateQuotePdf: m.generate, uploadQuotePdfForSharing: vi.fn(async () => null) }));
vi.mock('@/lib/services/acceptedVersion', async (orig) => ({ ...(await orig<object>()), acceptedView: async () => ({ patch: {}, apart: [] }) }));
vi.mock('@/lib/services/acceptedQuote', async (orig) => ({ ...(await orig<object>()), getAcceptedSchedule: async () => null }));
vi.mock('@/lib/services/quoteMarkedBy', () => ({ quoteMarkedBy: async () => null }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: m.state, getQuoteContact: m.contact, getBalanceGig: m.gig, publishQuoteLink: m.publish, sendQuoteEmail: m.email, markQuoteLinkSent: m.markSent, getQuoteEmailWait: vi.fn(async () => 0),
}));

import { QuoteShareModal } from '../QuoteShareModal';

const quote = {
  id: '00000000-0000-0000-0000-000000000077', quoteNumber: 'Q-2027-0077', status: 'ACCEPTED', clientName: 'Emma Parker', clientEmail: 'emma@example.com', clientPhone: '+1 646 555 0199',
  currency: 'USD', total: 3200, baseFee: 3200, vatExempt: true, depositRequired: true, depositPercentage: 30, eventName: 'Hudson Valley Wedding', eventDate: '2099-01-02', musicians: [], customItems: [],
} as any;
const page = (total: number) => ({ total, totalLabel: `$${total.toLocaleString('en-US')}`, currency: 'USD', date: '2099-01-02', deposit: { percent: 30, amount: total * 0.3 } });
const link = (over: object = {}) => ({ id: 'l1', token: TOKEN, status: 'accepted', lang: 'en', revoked_at: null, version: 2, accepted_snapshot: page(3200), deposit_received_amount: 960, ...over });
const gig = { id: 'g1', status: 'confirmed', currency: 'USD', fee: 3200, deposit_paid: true, deposit_amount: 960, payment_status: 'partial' };
const read = (l: object) => m.state.mockResolvedValue({ data: { link: l, activity: [] }, error: null });

const open = () => render(<QuoteShareModal isOpen quote={quote} bandId="00000000-0000-0000-0000-000000000001" bandName="Velvet Static" onClose={() => {}} />);
const said = async () => {
  const b = await waitFor(() => {
    const x = screen.getAllByRole('button', { name: /WhatsApp/ })[0] as HTMLButtonElement;
    expect(x.disabled).toBe(false);
    return x;
  }, { timeout: 20_000 });
  const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
  vi.spyOn(window, 'open').mockReturnValue(popup as never);
  fireEvent.click(b);
  await waitFor(() => expect(popup.location.href).not.toBe(''));
  return new URL(popup.location.href).searchParams.get('text')!;
};

beforeEach(() => {
  vi.clearAllMocks();
  read(link());
  m.gig.mockResolvedValue({ data: gig, error: null });
  m.generate.mockImplementation(async () => ({ pdfBlob: new Blob(['%PDF']), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: [], fileName: 'q.pdf', moneyRows: { gig, link: link() } }));
  m.markSent.mockResolvedValue({ data: 'accepted', error: null });
  m.contact.mockResolvedValue({ data: { client_name: 'Emma Parker', client_email: 'emma@example.com', client_phone: '+1 646 555 0199', total: 3200, currency: 'USD' }, error: null });
  m.publish.mockResolvedValue({ data: { token: TOKEN, status: 'accepted', version: 2, revoked: false }, error: null });
  m.email.mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Share quote after the yes', () => {
  it('accepted, the deposit in: the message says so, with what is left; the sheet too', async () => {
    open();
    expect(await screen.findByText('The client’s link shows the quote they accepted, what is paid and what is left.')).toBeTruthy();
    expect(screen.queryByText(/can accept the quote, decline it/)).toBeNull();
    const text = await said();
    expect(text).toContain('Here is the quote you accepted for "Hudson Valley Wedding" · January 2, 2099: $3,200. You already paid $960. The balance is $2,240.');
    expect(text).not.toMatch(/accept it, decline it|sent you a quote/);
  });

  it('a change waits: the message asks yes or no to it, and nothing is published over it', async () => {
    read(link({ change: { status: 'asked', version: 2, snapshot: page(3700) } }));
    open();
    expect(await screen.findByText('The client’s link asks for a yes or no to the change. Until they answer, the quote stays as they accepted it.')).toBeTruthy();
    const text = await said();
    expect(text).toContain('With the change the total is $3,700. You already paid $960. With the change, $2,740 is left to pay.');
    expect(text).toContain('Say yes or no here:');
    expect(m.publish).not.toHaveBeenCalled();
    expect(m.markSent.mock.calls[0]).toEqual([quote.id, 'sent', 'whatsapp', { token: TOKEN, version: 2 }]);
  });

  // 4-V, V2: DE was ticked and the message went out in English.
  it.each([
    ['another language than the app', 'de', 'The message goes out in German, like the client’s page.', /Sag hier Ja oder Nein/],
    ['the app’s own', 'en', null, /Say yes or no here:/],
  ])('a change waits, asked in %s: no other to pick, and the message is in it', async (_, lang, line, words) => {
    // Picked for this client before: it doesn't count either.
    localStorage.setItem('bw-doc-lang-v1', JSON.stringify({ 'emma@example.com': 'fr' }));
    read(link({ lang, change: { status: 'asked', version: 2, snapshot: page(3700) } }));
    open();
    await screen.findByText(/asks for a yes or no to the change/);
    expect(screen.queryByRole('group', { name: 'Client language' })).toBeNull();
    expect(screen.queryByTestId('change-language')?.textContent ?? null).toBe(line);
    expect(await said()).toMatch(words);
    // The PDF too.
    expect(m.generate.mock.calls.pop()![3]).toBe(lang);
    localStorage.clear();
  });
  it('a language tapped before the link was read: the change still goes out in its own', async () => {
    let done = (_: unknown) => {};
    m.state.mockReturnValue(new Promise((r) => (done = r)));
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'FR Français' }));
    const answer = { data: { link: link({ change: { status: 'asked', version: 2, snapshot: page(3700) } }), activity: [] }, error: null };
    m.state.mockResolvedValue(answer);
    done(answer);
    await screen.findByText(/asks for a yes or no to the change/);
    expect(await said()).toMatch(/Say yes or no here:/);
    expect(m.generate.mock.calls.pop()![3]).toBe('en');
    localStorage.clear();
  });
  it('no change waits: the language is there to pick', async () => {
    open();
    expect(await screen.findByRole('group', { name: 'Client language' })).toBeTruthy();
    expect(screen.queryByTestId('change-language')).toBeNull();
  });

  // The band marked it accepted (a yes on the phone) before its page went out, or with no page at all.
  it.each([['still a draft', link({ status: 'draft', accepted_snapshot: null, version: 1 })], ['not made yet', null]])('accepted by phone, the page %s: nothing asks to accept it', async (_, l) => {
    m.state.mockResolvedValue({ data: { link: l, activity: [] }, error: null });
    m.publish.mockResolvedValue({ data: { token: TOKEN, status: 'draft', version: 1, revoked: false }, error: null });
    open();
    expect(await screen.findByText('The client’s link shows the quote they accepted, what is paid and what is left.')).toBeTruthy();
    expect(screen.queryByText(/can accept the quote, decline it/)).toBeNull();
    const text = await said();
    expect(text).toContain('Here is the quote you accepted for "Hudson Valley Wedding" · January 2, 2099: $3,200. You already paid $960. The balance is $2,240.');
    expect(text).not.toMatch(/accept it, decline it|sent you a quote/);
  });

  it('answered meanwhile: nothing goes out', async () => {
    read(link({ change: { status: 'asked', version: 2, snapshot: page(3700) } }));
    open();
    await screen.findByText(/asks for a yes or no to the change/);
    const b = await waitFor(() => {
      const x = screen.getAllByRole('button', { name: /WhatsApp/ })[0] as HTMLButtonElement;
      expect(x.disabled).toBe(false);
      return x;
    }, { timeout: 20_000 });
    read(link({ change: { status: 'accepted', version: 2, snapshot: page(3700) } }));
    const popup = { location: { href: '' }, opener: {}, close: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(popup as never);
    fireEvent.click(b);
    await waitFor(() => expect(popup.close).toHaveBeenCalled());
    expect(m.markSent).not.toHaveBeenCalled();
    expect(popup.location.href).toBe('');
  });
});
