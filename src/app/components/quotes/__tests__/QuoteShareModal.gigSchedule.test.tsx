/**
 * Final audit 12-18, round 3 of the re-audit, in the share sheet.
 *  #1: a quote whose gig disagrees with it on a date or time is not sent on any
 *      channel (266 would answer "stale"): the sheet asks to make them match.
 *  #5: an accepted quote is reshared with the date and times the client
 *      accepted (its page keeps them), never a gig moved since.
 *  #6: regenerating drops the last PDF and its uploaded copy together, and a late
 *      upload of an earlier PDF never replaces the newer one's link.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN_B = 'b'.repeat(64);
const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  upload: vi.fn(),
  publish: vi.fn(),
  markSent: vi.fn(),
  contact: vi.fn(),
  state: vi.fn(),
  email: vi.fn(),
  gig: vi.fn(),
  accepted: vi.fn(), patch: vi.fn(async (): Promise<Record<string, unknown>> => ({})),
  writeText: vi.fn(async () => {}),
}));
const apart = vi.hoisted(() => ({ now: [] as unknown[] }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: vi.fn(), openFile: vi.fn(), openExternal: vi.fn(async () => {}) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'USD' })),
}));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: mocks.generate,
  uploadQuotePdfForSharing: mocks.upload,
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getQuoteContact: mocks.contact,
  publishQuoteLink: mocks.publish,
  sendQuoteEmail: mocks.email,
  markQuoteLinkSent: mocks.markSent,
  getQuoteGigSchedule: mocks.gig,
  getAcceptedSchedule: mocks.accepted,
}));

vi.mock('@/lib/services/acceptedVersion', () => ({ acceptedView: async () => ({ patch: await mocks.patch(), apart: apart.now }) }));

import { QuoteShareModal } from '../QuoteShareModal';

const BAND = '00000000-0000-0000-0000-000000000001';
const quote = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', status: 'SENT', clientName: 'Jordan Lee',
  clientEmail: 'jordan@brooklynevents.example', clientPhone: '+1 646 555 0199', currency: 'USD', total: 4200,
  eventName: 'Rooftop wedding', eventDate: '2099-06-12', eventTimeStart: '19:00', eventTimeEnd: '23:00', musicians: [], customItems: [],
} as any;
const jordan = { client_name: 'Jordan Lee', client_email: 'jordan@brooklynevents.example', client_phone: '+1 646 555 0199', total: 4200, currency: 'USD' };
const linkB = { id: 'link-b', token: TOKEN_B, status: 'sent', lang: 'en', revoked_at: null, version: 2 };

const button = (title: string) => screen.getByText(title).closest('button') as HTMLButtonElement;
const sheet = (q: any) => <QuoteShareModal isOpen quote={q} bandId={BAND} bandName="The Night Shift" onClose={() => {}} />;
let pdfs = 0;

beforeEach(() => {
  pdfs = 0;
  window.open = vi.fn(() => null) as never;
  mocks.generate.mockImplementation(async (q: any) => {
    pdfs += 1;
    return { pdfBlob: new Blob([`%PDF ${pdfs} ${q.eventDate}`]), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: [], fileName: `q${pdfs}.pdf` };
  });
  mocks.upload.mockImplementation(async (_b: string, _n: string, _blob: Blob, name: string) => `https://files.example/${name}`);
  mocks.markSent.mockResolvedValue({ data: 'sent', error: null });
  mocks.contact.mockResolvedValue({ data: jordan, error: null });
  mocks.patch.mockResolvedValue({});
  apart.now = [];
  mocks.state.mockResolvedValue({ data: { link: linkB, activity: [] }, error: null });
  mocks.publish.mockResolvedValue({ data: { token: TOKEN_B, status: 'sent', version: 3, revoked: false }, error: null });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.gig.mockResolvedValue(null);
  mocks.accepted.mockResolvedValue(null);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: mocks.writeText }, configurable: true });
});
afterEach(() => {
  cleanup();
  for (const m of Object.values(mocks)) m.mockReset();
});

describe('a quote whose gig disagrees with it is not sent (re-audit #1, round 3)', () => {
  it('names the problem; nothing is published or copied', async () => {
    mocks.gig.mockResolvedValue({ date: '2099-06-13', start: '19:00:00', end: '23:00:00' });
    render(sheet(quote));
    const notice = await screen.findByTestId('quote-gig-mismatch', {}, { timeout: 20_000 });
    expect(notice.textContent).toContain('This quote and its gig have different dates or times.');
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    // The PDF is the quote's, never the gig's.
    expect(mocks.generate.mock.calls.every(([q]) => q.eventDate === '2099-06-12')).toBe(true);
    expect(screen.queryByText('Copy message & link')).toBeNull();
    const copy = screen.queryAllByText('Copy summary').map((x) => x.closest('button') as HTMLButtonElement);
    for (const b of copy) {
      expect(b.disabled).toBe(true);
      fireEvent.click(b);
    }
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.writeText).not.toHaveBeenCalled();
  });

  it('a gig that agrees: the link is sent as usual', async () => {
    mocks.gig.mockResolvedValue({ date: '2099-06-12', start: '19:00:00', end: null });
    render(sheet(quote));
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    expect(screen.queryByTestId('quote-gig-mismatch')).toBeNull();
  });
});

describe('an accepted quote is reshared with what the client accepted (re-audit #5)', () => {
  it("the PDF and the message keep the accepted date, not the gig's new one", async () => {
    const accepted = { ...quote, status: 'ACCEPTED', eventDate: '2099-06-13', eventTimeStart: '21:00' };
    mocks.gig.mockResolvedValue({ date: '2099-06-13', start: '21:00:00', end: '23:00:00' });
    mocks.accepted.mockResolvedValue({ date: '2099-06-12', start: '19:00', end: '23:00' });
    mocks.state.mockResolvedValue({ data: { link: { ...linkB, status: 'accepted' }, activity: [] }, error: null });
    render(sheet(accepted));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    const last = mocks.generate.mock.calls[mocks.generate.mock.calls.length - 1][0];
    expect(last).toMatchObject({ eventDate: '2099-06-12', eventTimeStart: '19:00', eventTimeEnd: '23:00' });
    expect(mocks.accepted).toHaveBeenCalledWith(quote.id);
    expect(screen.queryByTestId('quote-gig-mismatch')).toBeNull();
  });
});

describe('2.0: the rest of the accepted version, on the same PDF', () => {
  it.each([
    ['place', { venueName: 'Old Mill' }],
    ['city', { venueCity: 'Beacon, NY' }],
    ['lineup', { musicianCount: 4 }],
    ['sets', { numberOfSets: 2, setDuration: 45 }],
    ['notes', { clientNotes: 'Load in from the back.' }],
    ['terms', { specialTerms: 'Two parking spots.' }],
    ['valid until', { validUntil: '2099-05-01' }],
  ])('%s', async (_name, theirs) => {
    mocks.accepted.mockResolvedValue({ date: '2099-06-12', start: '19:00', end: '23:00' });
    mocks.patch.mockResolvedValue(theirs);
    mocks.state.mockResolvedValue({ data: { link: { ...linkB, status: 'accepted' }, activity: [] }, error: null });
    const changed = { venueName: 'Harbor Hall', venueCity: 'Hudson, NY', musicianCount: 6, numberOfSets: 3, setDuration: 40, clientNotes: 'New.', specialTerms: 'New.', validUntil: '2099-06-01' };
    render(sheet({ ...quote, status: 'ACCEPTED', ...changed }));
    await waitFor(() => expect(mocks.generate).toHaveBeenCalled(), { timeout: 20_000 });
    expect(mocks.generate.mock.calls.slice(-1)[0][0]).toMatchObject({ ...changed, ...theirs });
  });
});

describe('2.0: a price changed after the client’s yes', () => {
  it('is said before the PDF goes, with the way to ask them', async () => {
    mocks.accepted.mockResolvedValue({ date: '2099-06-12', start: '19:00', end: '23:00' });
    apart.now = [{ fact: 'price', client: '$2,000', quote: '$2,300' }];
    mocks.state.mockResolvedValue({ data: { link: { ...linkB, status: 'accepted' }, activity: [] }, error: null });
    const ask = vi.fn();
    render(React.cloneElement(sheet({ ...quote, status: 'ACCEPTED' }), { onAskClient: ask }));
    expect(await screen.findByText('The client accepted $2,000. This PDF says $2,300.', {}, { timeout: 20_000 })).toBeTruthy();
    fireEvent.click(button('Ask the client about the change'));
    expect(ask).toHaveBeenCalledWith(quote.id);
  });
});

describe('regenerating never sends the previous PDF (re-audit #6)', () => {
  it("a new PDF gets its own upload, and the earlier upload's late answer doesn't replace it", async () => {
    let releaseFirst: (u: string) => void = () => {};
    mocks.upload
      .mockImplementationOnce(() => new Promise<string>((r) => { releaseFirst = r; }))
      .mockImplementation(async (_b: string, _n: string, _blob: Blob, name: string) => `https://files.example/${name}`);
    const view = render(sheet(quote));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1), { timeout: 20_000 });
    // The quote changes (another title): a new PDF is made while the first is still uploading.
    view.rerender(sheet({ ...quote, eventName: 'Rooftop wedding, Pier 17' }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(2), { timeout: 20_000 });
    expect(mocks.upload.mock.calls[1][3]).toBe('q2.pdf');
    releaseFirst('https://files.example/q1.pdf');
    await new Promise((r) => setTimeout(r, 30));
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(button('Copy message & link'));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    expect(mocks.publish.mock.calls[0][3]).toBe('https://files.example/q2.pdf');
  });

  it('a finished upload of the old PDF is dropped when the quote changes', async () => {
    const view = render(sheet(quote));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(1), { timeout: 20_000 });
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    view.rerender(sheet({ ...quote, eventName: 'Rooftop wedding, Pier 17' }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledTimes(2), { timeout: 20_000 });
    await waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
    fireEvent.click(button('Copy message & link'));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(1));
    expect(mocks.publish.mock.calls[0][3]).toBe('https://files.example/q2.pdf');
  });
});
