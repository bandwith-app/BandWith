/**
 * Codex rev 2 #7: a saved package with an option that has no price is not
 * sent from the share sheet on any channel (client link, email, PDF, copy):
 * the sheet names the option to fix. Dropping the option from the page alone
 * left the client the base quote while the PDF compared the packages.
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
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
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
vi.mock('@/lib/services/acceptedVersion', () => ({ acceptedView: async () => ({ patch: {}, apart: [] }) }));

import { QuoteShareModal } from '../QuoteShareModal';
import { openExternal } from '@/lib/nativeFiles';

const quote0 = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', status: 'SENT', clientName: 'Jordan Lee',
  clientEmail: 'jordan@brooklynevents.example', clientPhone: '+1 646 555 0199', currency: 'USD', total: 4200,
  eventName: 'Rooftop wedding', eventDate: '2099-06-12', musicians: [], customItems: [],
} as any;
const jordan = { client_name: 'Jordan Lee', client_email: 'jordan@brooklynevents.example', client_phone: '+1 646 555 0199', total: 4200, currency: 'USD' };
const linkB = { id: 'link-b', token: TOKEN_B, status: 'sent', lang: 'en', revoked_at: null, version: 2 };

const option = (id: string, grossFee: number) => ({ id, name: id, lineupLabel: '4 Musicians', grossFee, discountPercent: 0, vatRate: 0, totalWithVat: grossFee, depositPercentage: 30 });
// A saved package: the base quote, option A $2,500 and option B cleared (Codex's case).
const quote = { ...quote0, total: 4200, includeProposalSummary: true, quoteOptions: [option('opt-a', 2500), option('opt-b', 0)] };

const button = (title: string) => screen.getByText(title).closest('button') as HTMLButtonElement;
const open = (q = quote, autoSendEmail = false) =>
  render(<QuoteShareModal isOpen quote={q} bandId="00000000-0000-0000-0000-000000000001" bandName="The Night Shift" onClose={() => {}} autoSendEmail={autoSendEmail} />);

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

describe('a package with an option that has no price (Codex rev 2 #7)', () => {
  it('names the option, and nothing is published, emailed, shared or copied', async () => {
    open(quote, true);
    const notice = await screen.findByTestId('quote-unpriced-option', {}, { timeout: 20_000 });
    expect(notice.textContent).toBe('Option B has no price. Open the quote and enter its fee to send it.');
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    // With a link: "PDF only" (Share, Download) stays, both off.
    await waitFor(() => expect(button('Share PDF document').disabled).toBe(true), { timeout: 20_000 });
    for (const title of ['Share PDF document', 'Download PDF', 'Copy summary']) {
      const b = screen.queryAllByText(title).map((x) => x.closest('button') as HTMLButtonElement).filter(Boolean);
      for (const x of b) {
        expect(x.disabled).toBe(true);
        fireEvent.click(x);
      }
    }
    expect(button('Download PDF').disabled).toBe(true);
    expect(screen.queryByText('Copy message & link')).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.writeText).not.toHaveBeenCalled();
    expect(mocks.markSent).not.toHaveBeenCalled();
  });

  it('with the fee entered, the same package sends as before', async () => {
    open({ ...quote, quoteOptions: [option('opt-a', 2500), option('opt-b', 3100)] });
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    expect(screen.queryByTestId('quote-unpriced-option')).toBeNull();
  });
});

// Run-4 #2: an older proposal whose option B was priced with no deposit, while the quote now asks 30%.
describe('a package priced at older rates than the quote (run-4 #2)', () => {
  const older = { ...quote, vatRate: 0, depositRequired: true, depositPercentage: 30,
    quoteOptions: [option('opt-a', 2500), { ...option('opt-b', 3100), depositPercentage: 0 }] };
  it('asks to save the quote first, and nothing is published or sent', async () => {
    open(older, true);
    const notice = await screen.findByTestId('quote-outdated-option', {}, { timeout: 20_000 });
    expect(notice.textContent).toBe('Option B was priced at an older tax or deposit. Open the quote and save it to send it.');
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    expect(screen.queryByText('Copy message & link')).toBeNull();
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(mocks.markSent).not.toHaveBeenCalled();
  });

  // Codex r7 #10: an accepted quote can't be edited: it is shared on its agreed terms, without the choices.
  it('an accepted quote shares its agreed terms, without the package', async () => {
    open({ ...older, status: 'ACCEPTED' });
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    expect(screen.queryByTestId('quote-outdated-option')).toBeNull();
    fireEvent.click(button('Copy message & link'));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalled(), { timeout: 20_000 });
    const snap = mocks.publish.mock.calls[0][1];
    expect(snap.options ?? null).toBeNull();
  });

  // Codex r10 #8: its PDF still names the option the client chose (lineup, instruments): the package's options stay
  // with the quote, only its comparison pages are left out.
  it('an accepted quote\'s PDF keeps the chosen option (its lineup), without the comparison', async () => {
    open({ ...older, status: 'ACCEPTED', acceptedOptionId: 'opt-b' });
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    const pdfQuote = mocks.generate.mock.calls[0][0];
    expect(pdfQuote.includeProposalSummary).toBe(false);
    expect(pdfQuote.acceptedOptionId).toBe('opt-b');
    expect((pdfQuote.quoteOptions ?? []).some((o: { id: string }) => o.id === 'opt-b')).toBe(true);
  });

  // Codex r9 #8: the PDF made here prints today's rates (an option at $10,831.30 for the stored $10,831.25), so a
  // declined or expired proposal with an option at older rates is not downloaded either (known issue: its stored PDF).
  it.each(['DECLINED', 'EXPIRED'])('%s with an option at older rates: no PDF at today\'s rates, nothing sent', async (status) => {
    open({ ...older, status });
    await screen.findByTestId('quote-outdated-option', {}, { timeout: 20_000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(button('Download PDF').disabled).toBe(true);
    expect(button('Share PDF document').disabled).toBe(true);
    expect(mocks.publish).not.toHaveBeenCalled();
  });

  it('saved again (the options at the quote\'s rates), it sends as before', async () => {
    open({ ...older, quoteOptions: [option('opt-a', 2500), option('opt-b', 3100)] });
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    expect(screen.queryByTestId('quote-outdated-option')).toBeNull();
  });
});

