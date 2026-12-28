/**
 * Point 10 (owner, Dec 15): "I edit a quote I already sent and the second
 * email doesn't go; the process stays confusing." The update sheet has one
 * clear step (Email the update to <client>), says what happened at the top,
 * and an email that has to wait says how long and goes by itself: never a
 * send recorded without its email, never silent.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN = 'c'.repeat(64);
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
  id: '00000000-0000-0000-0000-000000000077', quoteNumber: 'Q-2027-0077', status: 'SENT', clientName: 'Jordan Lee',
  clientEmail: 'jordan@brooklynevents.example', clientPhone: '+1 646 555 0199', currency: 'USD', total: 4800,
  eventName: 'Rooftop wedding', eventDate: '2099-06-12', musicians: [], customItems: [],
} as any;
const jordan = { client_name: 'Jordan Lee', client_email: 'jordan@brooklynevents.example', client_phone: '+1 646 555 0199', total: 4800, currency: 'USD' };
const link = { id: 'link-1', token: TOKEN, status: 'viewed', lang: 'en', revoked_at: null, version: 2 };

const open = (extra: Record<string, unknown> = {}) =>
  render(
    <QuoteShareModal isOpen kind="updated" quote={quote} bandId="00000000-0000-0000-0000-000000000001" bandName="The Night Shift" onClose={() => {}} {...extra} />,
  );
const primary = () => screen.getByRole('button', { name: /Email the update to Jordan/ }) as HTMLButtonElement;
const ready = () => waitFor(() => expect(primary().disabled).toBe(false), { timeout: 20_000 });
const note = () => screen.getByTestId('quote-email-note');

beforeEach(() => {
  mocks.generate.mockImplementation(async () => ({ pdfBlob: new Blob(['%PDF']), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: [], fileName: 'q.pdf' }));
  mocks.markSent.mockResolvedValue({ data: 'sent', error: null });
  mocks.contact.mockResolvedValue({ data: jordan, error: null });
  mocks.state.mockResolvedValue({ data: { link, activity: [] }, error: null });
  mocks.publish.mockResolvedValue({ data: { token: TOKEN, status: 'viewed', version: 3, revoked: false }, error: null });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.wait.mockResolvedValue(0);
});
afterEach(() => {
  cleanup();
  for (const m of Object.values(mocks)) m.mockReset();
});

describe('QuoteShareModal: the update of a sent quote (point 10)', () => {
  it('one clear step: "Email the update to Jordan", the email says updated, and the sheet says it went', async () => {
    open();
    expect(screen.getByRole('heading', { name: 'Send the update' })).toBeTruthy();
    await ready();
    fireEvent.click(primary());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    expect(mocks.email.mock.calls[0][1]).toBe('updated');
    await waitFor(() => expect(note().textContent).toContain('Update emailed to jordan@brooklynevents.example'));
  });

  it('closed right after the email went: nothing of the sheet runs on', async () => {
    const set = vi.spyOn(globalThis, 'setTimeout');
    const clear = vi.spyOn(globalThis, 'clearTimeout');
    try {
      open();
      await ready();
      fireEvent.click(primary());
      await waitFor(() => expect(note().textContent).toContain('Update emailed to'));
      // The confirmation at the bottom goes away after 3 s.
      const waiting = set.mock.calls.flatMap(([, ms], i) => (ms === 3000 ? [set.mock.results[i].value] : []));
      expect(waiting).toHaveLength(1);
      cleanup();
      expect(clear.mock.calls.map(([id]) => id)).toContain(waiting[0]);
    } finally {
      set.mockRestore();
      clear.mockRestore();
    }
  });

  it('an email went a moment ago: nothing is recorded yet, the sheet counts down at the top, then sends by itself', async () => {
    mocks.wait.mockResolvedValueOnce(1200).mockResolvedValue(0);
    open();
    await ready();
    fireEvent.click(primary());
    await waitFor(() => expect(note().textContent).toMatch(/goes out in [12] s/));
    expect(mocks.markSent).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1), { timeout: 6_000 });
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(note().textContent).toContain('Update emailed to'));
  });

  it('the server still says too soon: "in N s" at the top, and the retry does not record the send twice', async () => {
    mocks.email.mockResolvedValueOnce({ ok: false, code: 'too_soon', retryAfter: 1 }).mockResolvedValue({ ok: true });
    open();
    await ready();
    fireEvent.click(primary());
    await waitFor(() => expect(note().textContent).toMatch(/goes out in 1 s/));
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(2), { timeout: 6_000 });
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(note().textContent).toContain('Update emailed to'));
  });

  it('a refusal is said at the top, not only in a flash at the bottom', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'link_changed' });
    open();
    await ready();
    fireEvent.click(primary());
    await waitFor(() => expect(note().textContent).toContain('This quote changed meanwhile'));
  });

  it('"Send to client" on the edit: the update email goes by itself', async () => {
    open({ autoSendEmail: true });
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1), { timeout: 20_000 });
    expect(mocks.email.mock.calls[0][1]).toBe('updated');
  });
});
