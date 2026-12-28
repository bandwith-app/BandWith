/**
 * Feedback 12-20, the quote's send screen:
 * - #138: the ways to send come first ("Send to Jordan"), the PDF preview below; Remind likewise.
 * - #139: an email that does not go out says so (Try again / Send it from my mail app); the
 *   send recorded first is taken back, so a draft stays a draft. Never "Your mail app opened".
 * - #140: the PDF shared but the quote not marked as sent: said, with "Mark as sent".
 * - #141: the send refused by the plan's limit, then "Try Pro free": "Pro is on" and "Send now".
 * - #154: a deposit and no payment details: the admin is told before sending.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, act } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

const TOKEN_B = 'b'.repeat(64);
const mocks = vi.hoisted(() => ({
  generate: vi.fn(),
  publish: vi.fn(),
  markSent: vi.fn(),
  contact: vi.fn(),
  state: vi.fn(),
  email: vi.fn(),
  undo: vi.fn(),
  sendQuote: vi.fn(),
  pricing: vi.fn(),
  shareFile: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => null, fetchBandPlan: vi.fn(async () => null) }));
vi.mock('@/lib/planNudge', () => ({ notePlanUse: vi.fn(async () => {}) }));
vi.mock('@/lib/nativeFiles', () => ({ shareFile: mocks.shareFile, openFile: vi.fn(), openExternal: vi.fn(async () => {}) }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: mocks.pricing,
}));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: mocks.generate,
  uploadQuotePdfForSharing: vi.fn(async () => null),
}));
vi.mock('@/lib/services/quotes', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quotes')>()),
  sendQuote: mocks.sendQuote,
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getQuoteContact: mocks.contact,
  publishQuoteLink: mocks.publish,
  sendQuoteEmail: mocks.email,
  markQuoteLinkSent: mocks.markSent,
  undoQuoteLinkEmailSend: mocks.undo,
  getQuoteEmailWait: vi.fn(async () => 0),
}));

import { QuoteShareModal } from '../QuoteShareModal';
import { openExternal } from '@/lib/nativeFiles';
import { announceTrialStarted } from '@/lib/planLimit';

const BAND = '00000000-0000-0000-0000-000000000001';
const quote = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', status: 'DRAFT', clientName: 'Jordan Lee',
  clientEmail: 'jordan@brooklynevents.example', clientPhone: '+1 646 555 0199', currency: 'USD', total: 4200, subtotal: 4200,
  eventName: 'Year-End Gala', eventDate: '2099-06-12', musicians: [], customItems: [],
} as any;
const jordan = { client_name: 'Jordan Lee', client_email: 'jordan@brooklynevents.example', client_phone: '+1 646 555 0199', total: 4200, currency: 'USD' };
const LIMIT = { message: 'BW_PLAN_LIMIT:client_events_month', details: 'BW_PLAN_LIMIT:client_events_month used=1 limit=1', code: 'P0001' };

const button = (title: string) => screen.getByText(title).closest('button') as HTMLButtonElement;
/** The main button, at the bottom: "Send", by email to the client. */
const email = () => screen.getByRole('button', { name: 'Send by email' }) as HTMLButtonElement;
const ready = () => waitFor(() => expect(button('Copy message & link').disabled).toBe(false), { timeout: 20_000 });
const open = (props: Partial<React.ComponentProps<typeof QuoteShareModal>> = {}, q = quote) =>
  render(<QuoteShareModal isOpen quote={q} bandId={BAND} bandName="Velvet Static" onClose={() => {}} {...props} />);

beforeEach(() => {
  window.open = vi.fn(() => null) as never;
  mocks.generate.mockImplementation(async () => ({ pdfBlob: new Blob(['%PDF']), pdfFile: new File(['%PDF'], 'q.pdf'), pageDataUrls: ['data:image/jpeg;base64,AA=='], fileName: 'q.pdf' }));
  mocks.pricing.mockResolvedValue({ currency: 'USD', bank_account_number: '000123456789', bank_routing_number: '110000000', bank_account_holder: 'Velvet Static LLC' });
  mocks.markSent.mockResolvedValue({ data: 'sent', error: null });
  mocks.contact.mockResolvedValue({ data: jordan, error: null });
  mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
  mocks.publish.mockResolvedValue({ data: { token: TOKEN_B, status: 'draft', version: 1, revoked: false }, error: null });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.undo.mockResolvedValue({ data: true, error: null });
  mocks.sendQuote.mockResolvedValue({ data: { id: quote.id, status: 'sent' }, error: null });
  mocks.shareFile.mockResolvedValue('shared');
});
afterEach(() => {
  cleanup();
  for (const m of Object.values(mocks)) m.mockReset();
  vi.mocked(openExternal).mockClear();
});

const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('#138: ways to send first, the PDF below', () => {
  it('the screen is "Send to Jordan": the channels come before the PDF preview', async () => {
    open();
    await ready();
    const title = screen.getByRole('heading', { level: 1 });
    expect(title.textContent).toBe('Send to Jordan');
    const preview = screen.getByRole('heading', { name: 'Preview the PDF' });
    expect(before(button('WhatsApp'), preview)).toBe(true);
    // 2.0: the email is the screen's one main button, at its bottom, in reach without scrolling.
    expect(before(preview, email())).toBe(true);
    expect(email().closest('.overflow-y-auto')).toBeNull();
    expect(before(screen.getByAltText('Quote PDF page 1'), preview)).toBe(false);
  });

  it('Remind: "Remind Jordan", the channels first too', async () => {
    mocks.state.mockResolvedValue({ data: { link: { id: 'l1', token: TOKEN_B, status: 'sent', lang: 'en', revoked_at: null, version: 1 }, activity: [] }, error: null });
    open({ kind: 'reminder' }, { ...quote, status: 'SENT' });
    await ready();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Remind Jordan');
    expect(before(button('WhatsApp'), screen.getByRole('heading', { name: 'Preview the PDF' }))).toBe(true);
  });
});

describe('one lime at a time (Dec 26)', () => {
  const lime = () => [...document.querySelectorAll<HTMLElement>('button[data-variant="primary"], button.bg-accent')].map((b) => b.textContent);
  const bar = () => document.querySelector<HTMLElement>('[data-testid="quote-send-bar"]')!;
  const inBar = () => [...bar().querySelectorAll('button')].map((b) => b.textContent);

  it('Send at the bottom, with who receives it beside it; the other ways stay in the page; once it went, Done', async () => {
    open();
    await ready();
    expect(lime()).toEqual(['Send']);
    expect(inBar()).toEqual(['Send']);
    expect(bar().textContent).toContain('By email to jordan@brooklynevents.example, with the PDF');
    // Not twice: the list has the other ways.
    expect(screen.queryByText('Email')).toBeNull();
    for (const way of ['WhatsApp', 'Text message', 'Copy message & link', 'Share PDF document', 'Download PDF']) expect(button(way).disabled).toBe(false);
    fireEvent.click(email());
    await screen.findAllByText('Email sent to jordan@brooklynevents.example');
    await waitFor(() => expect(lime()).toEqual(['Done']));
    expect(inBar()).toEqual(['Done']);
    // It can go by email again, from the list.
    expect(button('Email').disabled).toBe(false);
  });

  it('a reminder is "Remind", to the same person', async () => {
    mocks.state.mockResolvedValue({ data: { link: { id: 'l1', token: TOKEN_B, status: 'sent', lang: 'en', revoked_at: null, version: 1 }, activity: [] }, error: null });
    open({ kind: 'reminder' }, { ...quote, status: 'SENT' });
    await ready();
    expect(inBar()).toEqual(['Remind']);
    expect(bar().textContent).toContain('By email to jordan@brooklynevents.example, with the PDF');
  });

  it('no email for the client: WhatsApp is the main one, and the page says how to have the email', async () => {
    mocks.contact.mockResolvedValue({ data: { ...jordan, client_email: null }, error: null });
    open({}, { ...quote, clientEmail: '' });
    await ready();
    expect(lime()).toEqual(['Share']);
    expect(bar().textContent).toContain('On WhatsApp');
    expect(screen.queryByText('WhatsApp')).toBeNull();
    expect(button('Email').disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Share on WhatsApp' }));
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(String(vi.mocked(openExternal).mock.calls[0][0])).toMatch(/^https:\/\/wa\.me\//);
  });

  it('nothing can be sent (the date has passed): no lime, only the way out', async () => {
    open({}, { ...quote, eventDate: '2020-06-12' });
    await screen.findByTestId('quote-date-gone');
    expect(lime()).toEqual([]);
    expect(inBar()).toEqual(['Done']);
  });

  it('a quote with no client page: the PDF is the main one', async () => {
    open({}, { ...quote, id: 'local-1' });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Share PDF' }) as HTMLButtonElement).disabled).toBe(false), { timeout: 20_000 });
    expect(lime()).toEqual(['Share PDF']);
    fireEvent.click(screen.getByRole('button', { name: 'Share PDF' }));
    await waitFor(() => expect(mocks.shareFile).toHaveBeenCalledTimes(1));
  });

  it('sent by text or with the PDF counts too', async () => {
    open();
    await ready();
    fireEvent.click(button('Text message'));
    await waitFor(() => expect(lime()).toEqual(['Done']));
    cleanup();
    open();
    await ready();
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(lime()).toEqual(['Done']));
  });

  it('an email that did not go out: Try again is the lime one, Done stays outlined', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    await screen.findByTestId('quote-email-failed');
    expect(lime()).toEqual(['Try again']);
    expect(inBar()).toEqual(['Try again']);
    expect(bar().textContent).toContain('By email to jordan@brooklynevents.example, with the PDF');
  });
});

describe('what is under the finger never becomes another way to send (Dec 27)', () => {
  const inBar = () => [...document.querySelector('[data-testid="quote-send-bar"]')!.querySelectorAll('button')].map((b) => b.textContent);
  /** The bar's button, whatever it says by then: the second of two taps on the same spot. */
  const tapBar = () => {
    const b = document.querySelector<HTMLButtonElement>('[data-testid="quote-send-bar"] button')!;
    if (!b.disabled) fireEvent.click(b);
  };

  it('"Mark as sent" done: the bar is Done, and a second tap emails nobody', async () => {
    const onClose = vi.fn();
    mocks.sendQuote.mockResolvedValueOnce({ data: null, error: new Error('network') });
    open({ onClose });
    await ready();
    fireEvent.click(button('Share PDF document'));
    await screen.findByTestId('quote-not-marked');
    expect(inBar()).toEqual(['Mark as sent']);
    tapBar();
    await waitFor(() => expect(screen.queryByTestId('quote-not-marked')).toBeNull());
    expect(inBar()).toEqual(['Done']);
    tapBar();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it('"Send it from my mail app": it went, so the bar is Done', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    await screen.findByTestId('quote-email-failed');
    fireEvent.click(button('Send it from my mail app'));
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    tapBar();
    expect(mocks.email).toHaveBeenCalledTimes(1);
  });

  it('"Send now" by WhatsApp that could not go: still Send now by WhatsApp, never the email', async () => {
    mocks.markSent.mockResolvedValueOnce({ data: null, error: LIMIT });
    open();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    act(() => void announceTrialStarted({ bandId: BAND, key: 'client_events_month' }));
    await screen.findByTestId('quote-pro-on');
    mocks.publish.mockResolvedValueOnce({ data: null, error: new Error('network') });
    const asked = mocks.publish.mock.calls.length;
    tapBar();
    expect(inBar()).toEqual(['Send now']);
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(asked + 1));
    await ready();
    expect(inBar()).toEqual(['Send now']);
    tapBar();
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(String(vi.mocked(openExternal).mock.calls[0][0])).toMatch(/^https:\/\/wa\.me\//);
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it('"Send now" while WhatsApp opens: the bar never offers the email meanwhile', async () => {
    mocks.markSent.mockResolvedValueOnce({ data: null, error: LIMIT });
    open();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    act(() => void announceTrialStarted({ bandId: BAND, key: 'client_events_month' }));
    await screen.findByTestId('quote-pro-on');
    let opened = () => {};
    vi.mocked(openExternal).mockImplementationOnce(() => new Promise<void>((resolve) => (opened = resolve)));
    tapBar();
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('quote-pro-on')).toBeNull();
    expect(inBar()).toEqual(['Send now']);
    await act(async () => opened());
    await waitFor(() => expect(inBar()).toEqual(['Done']));
  });

  it('sent already, then the email from the list does not go out: the bar stays Done, the email is tried again from the list', async () => {
    open();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    mocks.email.mockResolvedValue({ ok: false, error: new Error('no answer') });
    fireEvent.click(button('Email'));
    await screen.findByTestId('quote-email-failed');
    expect(inBar()).toEqual(['Done']);
    expect(button('Email').disabled).toBe(false);
  });

  it('opened again after it went: Send is back, Done was for that time', async () => {
    const sheet = (isOpen: boolean) => <QuoteShareModal isOpen={isOpen} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} />;
    const { rerender } = render(sheet(true));
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    rerender(sheet(false));
    rerender(sheet(true));
    await ready();
    expect(inBar()).toEqual(['Send']);
  });
});

describe('what the sheet says follows what went from it, not only the quote it was opened with (Dec 27)', () => {
  const inBar = () => [...document.querySelector('[data-testid="quote-send-bar"]')!.querySelectorAll('button')].map((b) => b.textContent);
  const STILL_SENT = 'jordan@brooklynevents.example has not received the email. The quote is still marked as sent.';
  const byWhatsApp = async () => {
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
  };

  it('sent by WhatsApp, then the email is refused: marked as sent, never "still a draft"', async () => {
    open();
    await ready();
    await byWhatsApp();
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    fireEvent.click(button('Email'));
    const alert = await screen.findByTestId('quote-email-failed');
    expect(alert.textContent).toContain(STILL_SENT);
    expect(alert.textContent).not.toContain('draft');
  });

  it('the email is refused, then WhatsApp goes: the notice follows', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    expect((await screen.findByTestId('quote-email-failed')).textContent).toContain('It is still a draft.');
    await byWhatsApp();
    expect(screen.getByTestId('quote-email-failed').textContent).toContain(STILL_SENT);
  });

  it('opened again from a page that still holds the draft: it is marked as sent all the same', async () => {
    const sheet = (isOpen: boolean) => <QuoteShareModal isOpen={isOpen} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} />;
    const { rerender } = render(sheet(true));
    await ready();
    await byWhatsApp();
    rerender(sheet(false));
    rerender(sheet(true));
    await ready();
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    fireEvent.click(email());
    expect((await screen.findByTestId('quote-email-failed')).textContent).toContain(STILL_SENT);
  });

  it('a link the client already has, on a quote this page holds as a draft: marked as sent', async () => {
    mocks.state.mockResolvedValue({ data: { link: { id: 'l1', token: TOKEN_B, status: 'viewed', lang: 'en', revoked_at: null, version: 1 }, activity: [] }, error: null });
    mocks.publish.mockResolvedValue({ data: { token: TOKEN_B, status: 'viewed', version: 2, revoked: false }, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    expect((await screen.findByTestId('quote-email-failed')).textContent).toContain(STILL_SENT);
  });

  it('sent by WhatsApp, the client says yes, then the PDF is shared: the sheet says their yes, and so does the screen beneath', async () => {
    const onSent = vi.fn();
    open({ onSent });
    await ready();
    await byWhatsApp();
    mocks.sendQuote.mockResolvedValue({ data: { id: quote.id, status: 'accepted' }, error: null, sent: false });
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(onSent).toHaveBeenLastCalledWith(quote.id, 'ACCEPTED'));
    expect(screen.getByTestId('quote-email-note').textContent).toBe('Jordan Lee accepted the quote');
    expect(screen.queryByTestId('quote-not-marked')).toBeNull();
    // The email after it: nothing here says the quote is only "sent".
    mocks.markSent.mockResolvedValue({ data: 'accepted', error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    mocks.undo.mockResolvedValue({ data: false, error: null });
    fireEvent.click(button('Email'));
    const alert = await screen.findByTestId('quote-email-failed');
    expect(alert.textContent).toContain('jordan@brooklynevents.example has not received the email.');
    expect(alert.textContent).not.toContain('marked as sent');
  });

  it('sent by text, the signal goes, then the PDF is shared: it is marked already, so never "not marked as sent"', async () => {
    open();
    await ready();
    fireEvent.click(button('Text message'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    mocks.sendQuote.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(mocks.sendQuote).toHaveBeenCalledTimes(1));
    await screen.findByText('Quote shared');
    expect(screen.queryByTestId('quote-not-marked')).toBeNull();
    expect(inBar()).toEqual(['Done']);
  });

  it('given to another client after it went (a draft again), the PDF shared from the same sheet: marked, never Done on a draft', async () => {
    const onSent = vi.fn();
    const sheet = (isOpen: boolean, q = quote) => <QuoteShareModal isOpen={isOpen} quote={q} bandId={BAND} bandName="Velvet Static" onClose={() => {}} onSent={onSent} />;
    const { rerender } = render(sheet(true, { ...quote, quoteNumber: '' }));
    await ready();
    await byWhatsApp();
    rerender(sheet(false, { ...quote, quoteNumber: '' }));
    const nina = { ...quote, quoteNumber: '', clientName: 'Nina Park', clientEmail: 'nina@harborroom.example' };
    mocks.contact.mockResolvedValue({ data: { ...jordan, client_name: nina.clientName, client_email: nina.clientEmail }, error: null });
    rerender(sheet(true, nina));
    await ready();
    expect(screen.getByRole('dialog').textContent).toContain('Draft · Official quote');
    expect(inBar()).toEqual(['Send']);
    onSent.mockClear();
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    expect(mocks.sendQuote).toHaveBeenCalledWith(quote.id);
    expect(onSent).toHaveBeenCalledWith(quote.id, 'SENT');
  });

  it('back to a draft for the same client (its send undone from the list): the same sheet marks it again', async () => {
    const sheet = (isOpen: boolean, q = quote) => <QuoteShareModal isOpen={isOpen} quote={q} bandId={BAND} bandName="Velvet Static" onClose={() => {}} />;
    const { rerender } = render(sheet(true));
    await ready();
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(inBar()).toEqual(['Done']));
    rerender(sheet(false, { ...quote, status: 'SENT' }));
    rerender(sheet(false, quote));
    rerender(sheet(true, quote));
    await ready();
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    fireEvent.click(email());
    expect((await screen.findByTestId('quote-email-failed')).textContent).toContain('It is still a draft.');
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(mocks.sendQuote).toHaveBeenCalledTimes(2));
  });

  it('shared but not marked, then it goes by WhatsApp: marked, so that notice is over', async () => {
    mocks.sendQuote.mockResolvedValue({ data: null, error: new Error('network') });
    open();
    await ready();
    fireEvent.click(button('Share PDF document'));
    await screen.findByTestId('quote-not-marked');
    await byWhatsApp();
    expect(screen.queryByTestId('quote-not-marked')).toBeNull();
  });

  it('a quote with no number is "Draft" at the top only until it goes', async () => {
    open({}, { ...quote, quoteNumber: '' });
    await ready();
    expect(screen.getByRole('dialog').textContent).toContain('Draft · Official quote');
    await byWhatsApp();
    expect(screen.getByRole('dialog').textContent).not.toContain('Draft');
  });

  it('"Pro is on" for the update of a sent quote: never "not sent yet"', async () => {
    mocks.markSent.mockResolvedValueOnce({ data: null, error: LIMIT });
    open({ kind: 'updated' }, { ...quote, status: 'SENT' });
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    act(() => void announceTrialStarted({ bandId: BAND, key: 'client_events_month' }));
    expect((await screen.findByTestId('quote-pro-on')).textContent).toBe('Pro is on');
  });
});

describe('"Send quote" that could not go by itself: what the person can do, in each case (Dec 27)', () => {
  const inBar = () => [...document.querySelector('[data-testid="quote-send-bar"]')!.querySelectorAll('button')].map((b) => b.textContent);
  const note = () => screen.queryByTestId('quote-email-note');
  const LINK = 'The client link could not be prepared. Check your connection and try again.';
  const PDF = 'The PDF could not be created. Try again to send the quote.';

  it('the link could not be read: no Send, so Try again, and then it goes', async () => {
    mocks.state.mockResolvedValueOnce({ data: null, error: new Error('network') });
    open({ autoSendEmail: true });
    await waitFor(() => expect(note()?.textContent).toContain(LINK), { timeout: 20_000 });
    expect(note()!.textContent).toContain('Not sent yet.');
    expect(screen.queryByText(/Send it from here/)).toBeNull();
    expect(inBar()).toEqual(['Done']);
    fireEvent.click(button('Try again'));
    await screen.findByTestId('quote-sent-hero', {}, { timeout: 20_000 });
    expect(mocks.email).toHaveBeenCalledTimes(1);
  });

  it('opened to choose how to send it: the same words and Try again, without "Not sent yet"', async () => {
    mocks.state.mockResolvedValueOnce({ data: null, error: new Error('network') });
    open();
    await waitFor(() => expect(note()?.textContent).toContain(LINK), { timeout: 20_000 });
    expect(note()!.textContent).not.toContain('Not sent yet');
    fireEvent.click(button('Try again'));
    await ready();
    expect(note()).toBeNull();
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it('the link could not be read, the PDF was shared instead: Try again sends nothing by itself', async () => {
    mocks.state.mockResolvedValueOnce({ data: null, error: new Error('network') });
    open({ autoSendEmail: true });
    await waitFor(() => expect(note()?.textContent).toContain(LINK), { timeout: 20_000 });
    await waitFor(() => expect(button('Share PDF document').disabled).toBe(false));
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(mocks.sendQuote).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(note()!.textContent).not.toContain('Not sent yet'));
    fireEvent.click(button('Try again'));
    await ready();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(note()).toBeNull();
  });

  it('the PDF could not be made: Send stays off, so the reason and Try again are at the top, and then it goes', async () => {
    mocks.generate.mockRejectedValueOnce(new Error('canvas'));
    open({ autoSendEmail: true });
    await waitFor(() => expect(note()?.textContent).toContain(PDF), { timeout: 20_000 });
    expect(note()!.textContent).toContain('Not sent yet.');
    expect(email().disabled).toBe(true);
    fireEvent.click(note()!.parentElement!.querySelector('button')!);
    await screen.findByTestId('quote-sent-hero', {}, { timeout: 20_000 });
  });

  it('a quote with no client page: it says to share the PDF, the button at the bottom', async () => {
    open({ autoSendEmail: true, bandId: 'default' });
    await waitFor(() => expect(note()?.textContent).toBe('Not sent yet. Share the PDF with the client yourself.'), { timeout: 20_000 });
    await waitFor(() => expect(inBar()).toEqual(['Share PDF']));
  });

  it('the email was tried and refused: nothing says it is still being prepared', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open({ autoSendEmail: true });
    await screen.findByTestId('quote-email-failed', {}, { timeout: 20_000 });
    expect(note()).toBeNull();
  });

  it('nothing can go (the date has passed): nothing says it is being prepared', async () => {
    open({ autoSendEmail: true }, { ...quote, eventDate: '2020-06-12' });
    await screen.findByTestId('quote-date-gone', {}, { timeout: 20_000 });
    expect(note()).toBeNull();
  });
});

describe('an email that fails from the list, far below: the notice comes into view and is said (Dec 27)', () => {
  const seen: Element[] = [];
  const real = Element.prototype.scrollIntoView;
  beforeEach(() => {
    seen.length = 0;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this); };
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = real;
  });

  it('each time it fails: scrolled to and in focus', async () => {
    open();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await screen.findByText('Email');
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    for (const time of [1, 2]) {
      await waitFor(() => expect(button('Email').disabled).toBe(false));
      fireEvent.click(button('Email'));
      await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(time));
      const alert = await screen.findByTestId('quote-email-failed');
      expect(alert.getAttribute('role')).toBe('alert');
      await waitFor(() => expect(seen).toHaveLength(time));
      expect(seen[time - 1]).toBe(alert);
      expect(document.activeElement).toBe(alert);
    }
  });

  it('from the bar: in view too, but the finger’s button keeps its place', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    const alert = await screen.findByTestId('quote-email-failed');
    expect(seen).toEqual([alert]);
    expect(document.activeElement).not.toBe(alert);
  });
});

describe('#139: an email that does not go out', () => {
  it('says so, takes the send back (still a draft) and offers Try again and the mail app', async () => {
    const onSent = vi.fn();
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open({ onSent });
    await ready();
    fireEvent.click(email());
    const alert = await screen.findByTestId('quote-email-failed');
    expect(alert.textContent).toContain('We couldn’t send the email');
    expect(alert.textContent).toContain('jordan@brooklynevents.example has not received the quote. It is still a draft.');
    expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1);
    expect(onSent).not.toHaveBeenCalled();
    expect(openExternal).not.toHaveBeenCalled();
    expect(screen.queryByText('Your mail app opened with the message and the link.')).toBeNull();

    // Try again: the email again (recorded again, since it was taken back).
    mocks.email.mockResolvedValue({ ok: true });
    fireEvent.click(button('Try again'));
    await screen.findAllByText('Email sent to jordan@brooklynevents.example');
    expect(mocks.markSent).toHaveBeenCalledTimes(2);
    expect(onSent).toHaveBeenCalledWith(quote.id, 'SENT');
  });

  it('"Send it from my mail app": recorded, then the mail app opens with the link', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'email_not_configured' });
    open();
    await ready();
    fireEvent.click(email());
    await screen.findByTestId('quote-email-failed');
    fireEvent.click(button('Send it from my mail app'));
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(String(vi.mocked(openExternal).mock.calls[0][0])).toMatch(/^mailto:jordan%40brooklynevents\.example\?/);
    expect(mocks.markSent).toHaveBeenCalledTimes(2);
    expect(mocks.markSent.mock.invocationCallOrder[1]).toBeLessThan(vi.mocked(openExternal).mock.invocationCallOrder[0]);
  });
});

describe('#140: shared but not marked as sent', () => {
  it('says so instead of "Quote shared", and "Mark as sent" marks it', async () => {
    const onSent = vi.fn();
    mocks.sendQuote.mockResolvedValue({ data: null, error: new Error('network') });
    open({ onSent });
    await ready();
    fireEvent.click(button('Share PDF document'));
    const alert = await screen.findByTestId('quote-not-marked');
    expect(alert.textContent).toContain('Shared, but not marked as sent.');
    expect(screen.queryByText('Quote shared')).toBeNull();
    expect(onSent).not.toHaveBeenCalled();
    mocks.sendQuote.mockResolvedValue({ data: { id: quote.id, status: 'sent' }, error: null });
    fireEvent.click(button('Mark as sent'));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(quote.id, 'SENT'));
    expect(screen.queryByTestId('quote-not-marked')).toBeNull();
  });
});

describe('a copy that is behind: the client answered already', () => {
  it.each([
    ['accepted', 'ACCEPTED', 'Jordan Lee accepted the quote'],
    ['declined', 'DECLINED', 'Jordan Lee declined the quote'],
  ])('the PDF shared on one %s: the sheet says it, and the screen beneath gets that, not "Sent"', async (status, now, words) => {
    const onSent = vi.fn();
    mocks.sendQuote.mockResolvedValue({ data: { id: quote.id, status }, error: null, sent: false });
    open({ onSent });
    await ready();
    fireEvent.click(button('Share PDF document'));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(quote.id, now));
    expect(screen.getByTestId('quote-email-note').textContent).toBe(words);
    expect(screen.queryByTestId('quote-not-marked')).toBeNull();
  });

  it('sent by its link: the screen beneath gets what the client’s page is', async () => {
    const onSent = vi.fn();
    mocks.markSent.mockResolvedValue({ data: 'accepted', error: null });
    open({ onSent });
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(quote.id, 'ACCEPTED'));
  });
});

describe('#141: after "Try Pro free" the send goes on', () => {
  it('"Pro is on", the quote not sent yet, and "Send now" sends on the same channel', async () => {
    mocks.markSent.mockResolvedValueOnce({ data: null, error: LIMIT });
    open();
    await ready();
    fireEvent.click(button('WhatsApp'));
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(1));
    expect(openExternal).not.toHaveBeenCalled();
    let handled = false;
    act(() => {
      handled = announceTrialStarted({ bandId: BAND, key: 'client_events_month' });
    });
    expect(handled).toBe(true);
    const card = await screen.findByTestId('quote-pro-on');
    expect(card.textContent).toContain('Pro is on');
    expect(card.textContent).toContain('Year-End Gala is not sent yet.');
    fireEvent.click(button('Send now'));
    await waitFor(() => expect(openExternal).toHaveBeenCalledTimes(1));
    expect(String(vi.mocked(openExternal).mock.calls[0][0])).toMatch(/^https:\/\/wa\.me\//);
    expect(screen.queryByTestId('quote-pro-on')).toBeNull();
  });

  it('a trial started for another band, or with nothing refused here, is not taken', async () => {
    open();
    await ready();
    let handled = true;
    act(() => {
      handled = announceTrialStarted({ bandId: BAND, key: 'client_events_month' });
    });
    expect(handled).toBe(false);
    expect(screen.queryByTestId('quote-pro-on')).toBeNull();
  });
});

describe('#154: a deposit and no way to pay it on the quote', () => {
  const deposit = { ...quote, depositRequired: true, depositPercentage: 30 };
  it('the admin is told before sending, with the way to add them', async () => {
    const onOpenBandSettings = vi.fn();
    mocks.pricing.mockResolvedValue({ currency: 'USD' });
    open({ onOpenBandSettings }, deposit);
    await ready();
    const note = await screen.findByTestId('quote-no-pay-details');
    expect(note.textContent).toContain('No payment details on this quote');
    expect(note.textContent).toContain('Jordan will read that you’ll send the payment details for the deposit.');
    expect(before(note, button('WhatsApp'))).toBe(true);
    fireEvent.click(button('Add payment details'));
    expect(onOpenBandSettings).toHaveBeenCalled();
  });

  it('nothing to say when the band has bank details, or no deposit is asked', async () => {
    open({}, deposit);
    await ready();
    expect(screen.queryByTestId('quote-no-pay-details')).toBeNull();
    cleanup();
    mocks.pricing.mockResolvedValue({ currency: 'USD' });
    open({}, { ...quote, depositRequired: false, depositPercentage: 0 });
    await ready();
    expect(screen.queryByTestId('quote-no-pay-details')).toBeNull();
  });
});

describe('review of #138/#139', () => {
  it('H1: a failure with no code (timeout, connection lost) may have sent it: kept as sent, said, Send it again', async () => {
    const onSent = vi.fn();
    mocks.email.mockResolvedValue({ ok: false, error: new Error('Failed to send a request to the Edge Function') });
    open({ onSent });
    await ready();
    fireEvent.click(email());
    const alert = await screen.findByTestId('quote-email-failed');
    expect(alert.textContent).toContain('We couldn’t confirm the email');
    expect(alert.textContent).toContain('jordan@brooklynevents.example may or may not have received it. The quote is marked as sent: check with them, or send it again.');
    expect(alert.textContent).not.toContain('has not received');
    expect(mocks.undo).not.toHaveBeenCalled();
    expect(onSent).toHaveBeenCalledWith(quote.id, 'SENT');

    // Send it again: the email only (the send stays recorded once), and a
    // refusal now is not taken back (the first one may have gone).
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    fireEvent.click(button('Send again'));
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(2));
    // Review 2, L-a: still "may or may not", never "has not received" (the first try may have gone).
    await waitFor(() => expect(screen.getByTestId('quote-email-failed').textContent).toContain('may or may not have received it'));
    expect(screen.getByTestId('quote-email-failed').textContent).not.toContain('has not received');
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
    expect(mocks.undo).not.toHaveBeenCalled();
  });

  it.each(['not_admin', 'no_link', 'link_off', 'not_sent'])('review 2 L-c: %s (refused before the slot) is taken back', async (code) => {
    mocks.email.mockResolvedValue({ ok: false, code });
    open();
    await ready();
    fireEvent.click(email());
    await screen.findByTestId('quote-email-failed');
    expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1);
  });

  it('H1: a code that means nothing went out (pdf_unavailable) is taken back', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'pdf_unavailable' });
    open();
    await ready();
    fireEvent.click(email());
    await screen.findByTestId('quote-email-failed');
    expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1);
  });

  it('L5: the email waited (too soon) and then did not go out: the send recorded for it is taken back', async () => {
    const onSent = vi.fn();
    mocks.email
      .mockResolvedValueOnce({ ok: false, code: 'too_soon', retryAfter: 0.5 })
      .mockResolvedValueOnce({ ok: false, code: 'email_refused' });
    open({ onSent });
    await ready();
    fireEvent.click(email());
    const alert = await screen.findByTestId('quote-email-failed', undefined, { timeout: 10_000 });
    expect(mocks.email).toHaveBeenCalledTimes(2);
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
    expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1);
    expect(alert.textContent).toContain('has not received the quote. It is still a draft.');
    expect(onSent).not.toHaveBeenCalled();
  });

  it('L5 / review 2 L-b: closed while the email waits (it will never go): the recorded send is taken back, not announced', async () => {
    const onSent = vi.fn();
    mocks.email.mockResolvedValue({ ok: false, code: 'too_soon', retryAfter: 60 });
    const view = open({ onSent });
    await ready();
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    expect(onSent).not.toHaveBeenCalled();
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} onSent={onSent} />);
    await waitFor(() => expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1));
    expect(onSent).not.toHaveBeenCalled();
  });

  it('review 2 L-b: closed while the countdown waits and the send can’t be taken back: it stays recorded and is announced', async () => {
    const onSent = vi.fn();
    mocks.undo.mockResolvedValue({ data: false, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'too_soon', retryAfter: 60 });
    const view = open({ onSent });
    await ready();
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} onSent={onSent} />);
    await waitFor(() => expect(onSent).toHaveBeenCalledWith(quote.id, 'SENT'));
  });

  it('review 2 L-b: the sheet closes while the email request is in flight and it did not go out: that try’s own record is still taken back', async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.email.mockReturnValue(new Promise((r) => { finish = r; }));
    const view = open();
    await ready();
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} />);
    await act(async () => { finish({ ok: false, code: 'email_refused' }); });
    await waitFor(() => expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1));
  });

  it.each([
    ['review 4 L1: closed while in flight, the server answers too_soon: the send is taken back, not announced', true, 0],
    ['review 4 L1: closed while in flight, too_soon, and the take-back fails: announced once', false, 1],
  ])('%s', async (_name, undone, announced) => {
    let finish: (v: unknown) => void = () => {};
    mocks.email.mockReturnValue(new Promise((r) => { finish = r; }));
    mocks.undo.mockResolvedValue({ data: undone, error: null });
    const onSent = vi.fn();
    const view = open({ onSent });
    await ready();
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} onSent={onSent} />);
    await act(async () => { finish({ ok: false, code: 'too_soon', retryAfter: 60 }); });
    await waitFor(() => expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1));
    expect(mocks.undo).toHaveBeenCalledTimes(1);
    expect(onSent).toHaveBeenCalledTimes(announced);
  });

  it('review 4 L1: closed while the retry after the countdown publishes, and that fails: the send is taken back', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'too_soon', retryAfter: 0.5 });
    const view = open();
    await ready();
    let finish: (v: unknown) => void = () => {};
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    mocks.publish.mockReturnValue(new Promise((r) => { finish = r; }));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalledTimes(2), { timeout: 10_000 });
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} />);
    await act(async () => { finish({ data: null, error: new Error('network') }); });
    await waitFor(() => expect(mocks.undo).toHaveBeenCalledWith(quote.id, 1));
  });

  it('review 3 L3: the sheet closes while the email request is in flight and it goes out: the screen beneath hears it once', async () => {
    let finish: (v: unknown) => void = () => {};
    mocks.email.mockReturnValue(new Promise((r) => { finish = r; }));
    const onSent = vi.fn();
    const onLinkChanged = vi.fn();
    const view = open({ onSent, onLinkChanged });
    await ready();
    fireEvent.click(email());
    await waitFor(() => expect(mocks.email).toHaveBeenCalledTimes(1));
    view.rerender(<QuoteShareModal isOpen={false} quote={quote} bandId={BAND} bandName="Velvet Static" onClose={() => {}} onSent={onSent} onLinkChanged={onLinkChanged} />);
    await act(async () => { finish({ ok: true }); });
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(onSent).toHaveBeenCalledTimes(1);
    expect(onLinkChanged).toHaveBeenCalledTimes(1);
    expect(mocks.undo).not.toHaveBeenCalled();
  });

  it('review 3 L2: nothing went out but the send can’t be taken back: the sheet says the quote is still marked as sent', async () => {
    mocks.undo.mockResolvedValue({ data: false, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused' });
    open();
    await ready();
    fireEvent.click(email());
    const alert = await screen.findByTestId('quote-email-failed');
    expect(alert.textContent).toContain('has not received the email. The quote is still marked as sent.');
    expect(alert.textContent).not.toContain('still a draft');
  });

  it('L12: WhatsApp, Text message, Copy, in this order, the email at the bottom', async () => {
    open();
    await ready();
    const order = [...['WhatsApp', 'Text message', 'Copy message & link'].map(button), email()];
    for (let i = 1; i < order.length; i++) expect(before(order[i - 1], order[i])).toBe(true);
  });
});
