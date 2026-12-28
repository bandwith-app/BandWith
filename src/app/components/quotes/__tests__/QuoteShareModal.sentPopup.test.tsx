/**
 * Item 7 (owner, Dec 15): after "Send to client" a clear success, then the
 * other ways to share. Once the automatic email has gone, the screen opens on
 * a big check-mark icon and "Quote sent to <first name>" with WhatsApp / text / copy link / PDF
 * under it, in place of the small green banner and the PDF preview (already
 * seen in Preview & send). Until then, and when it fails, the banner stays.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN = 'd'.repeat(64);
const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  publish: vi.fn(),
  markSent: vi.fn(),
  contact: vi.fn(),
  state: vi.fn(),
  email: vi.fn(),
  wait: vi.fn(),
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
  getQuoteEmailWait: mocks.wait,
}));

import { QuoteShareModal } from '../QuoteShareModal';

const quote = {
  id: '00000000-0000-0000-0000-000000000088', quoteNumber: 'Q-2027-0088', status: 'DRAFT', clientName: 'Maya Chen',
  clientEmail: 'maya@hudsonevents.example', clientPhone: '+1 718 555 0142', currency: 'USD', total: 3600,
  eventName: 'Hoboken gala', eventDate: '2099-05-02', musicians: [], customItems: [],
} as any;
const maya = { client_name: 'Maya Chen', client_email: 'maya@hudsonevents.example', client_phone: '+1 718 555 0142', total: 3600, currency: 'USD' };
const link = { id: 'link-8', token: TOKEN, status: 'draft', lang: 'en', revoked_at: null, version: 1 };

const open = (extra: Record<string, unknown> = {}) =>
  render(
    <QuoteShareModal isOpen quote={quote} bandId="00000000-0000-0000-0000-000000000001" bandName="The Night Shift" onClose={() => {}} {...extra} />,
  );

beforeEach(() => {
  mocks.generate.mockImplementation(async () => ({ pdfBlob: new Blob(['%PDF']), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: [], fileName: 'q.pdf' }));
  mocks.markSent.mockResolvedValue({ data: 'sent', error: null });
  mocks.contact.mockResolvedValue({ data: maya, error: null });
  mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
  mocks.publish.mockResolvedValue({ data: { token: TOKEN, status: 'sent', version: 1, revoked: false }, error: null });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.wait.mockResolvedValue(0);
});
afterEach(() => {
  cleanup();
  for (const m of Object.values(mocks)) m.mockReset();
});

describe('QuoteShareModal: the success popup after Send to client (item 7)', () => {
  it('the email went: a big check mark and "Quote sent to Maya", the other channels under it, no banner and no PDF preview', async () => {
    open({ autoSendEmail: true });
    const hero = await screen.findByTestId('quote-sent-hero', {}, { timeout: 20_000 });
    expect(screen.getByRole('heading', { name: 'Quote sent to Maya' })).toBeTruthy();
    expect(hero.textContent).toContain('maya@hudsonevents.example');
    expect(screen.getByRole('dialog').getAttribute('aria-label')).toBe('Quote sent');
    expect(screen.queryByTestId('quote-email-note')).toBeNull();
    expect(screen.queryByText(/A4 portrait/)).toBeNull();
    expect(screen.getByRole('heading', { name: 'Share it another way too' })).toBeTruthy();
    expect(screen.getAllByText(/^WhatsApp$/).length).toBeGreaterThan(0);
    expect(screen.getByText('Copy message & link')).toBeTruthy();
    expect(screen.getByText('Text message')).toBeTruthy();
    expect(screen.getByText('Download PDF')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
    // Two-day walk, Dec 25: Email stayed the green way right after the email went. One main button: Done.
    const ways = screen.getAllByRole('button').filter((b) => /^(Email|WhatsApp|Text message|Copy message & link)/.test(b.textContent || ''));
    expect(ways.map((b) => [b.textContent!.match(/^(Email|WhatsApp|Text message|Copy message & link)/)![0], b.dataset.primary ?? null])).toEqual([
      ['WhatsApp', null], ['Text message', null], ['Copy message & link', null], ['Email', null],
    ]);
  });

  it('the edit of a sent quote: "Update sent to Maya"', async () => {
    open({ autoSendEmail: true, kind: 'updated', quote: { ...quote, status: 'SENT' } });
    await screen.findByTestId('quote-sent-hero', {}, { timeout: 20_000 });
    expect(screen.getByRole('heading', { name: 'Update sent to Maya' })).toBeTruthy();
  });

  it('the email could not go: no check mark, the banner says so at the top', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'link_changed' });
    open({ autoSendEmail: true });
    await waitFor(() => expect(screen.getByTestId('quote-email-note').textContent).toContain('This quote changed meanwhile'), { timeout: 20_000 });
    expect(screen.queryByTestId('quote-sent-hero')).toBeNull();
  });

  it('a day gone by is never offered to the client: said, and no way to send it', async () => {
    open({ autoSendEmail: true, quote: { ...quote, eventDate: '2020-06-12' } });
    expect((await screen.findByTestId('quote-date-gone', {}, { timeout: 20_000 })).textContent).toBe('This date has already passed. Change it to send the quote.');
    expect(screen.queryByText('Copy message & link')).toBeNull();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it('sharing by hand (no automatic email): the send screen as before (12-20 #138: "Send to Maya")', async () => {
    open();
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    expect(screen.getByRole('heading', { name: 'Send to Maya' })).toBeTruthy();
    expect(screen.queryByTestId('quote-sent-hero')).toBeNull();
  });
});
