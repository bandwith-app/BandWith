/**
 * 183 round 3: a conversation belongs to one link (one client). A message
 * from the previous client's link is labelled so, and a reply written on a
 * link that was replaced meanwhile is not sent and says why.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn(), reply: vi.fn(), email: vi.fn(), open: vi.fn() }));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: mocks.open }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  replyToQuoteClient: mocks.reply,
  sendQuoteEmail: mocks.email,
}));

import { QuoteClientLink } from '../QuoteClientLink';

const TOKEN_B = 'b'.repeat(64);
const quote = { id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example', status: 'SENT' } as any;
const at = (min: number) => new Date(Date.UTC(2026, 10, 20, 15, min)).toISOString();
const state = {
  link: { id: 'link-b', quote_id: quote.id, token: TOKEN_B, lang: 'en', status: 'sent', version: 1, revoked_at: null },
  activity: [
    // Written on the previous client's link, after the link_id column existed.
    { id: 'a1', kind: 'client_message', body: 'Can you do two sets?', channel: null, version: 1, created_at: at(1), link_id: 'link-a' },
    { id: 'a2', kind: 'sent', body: null, channel: 'copy', version: 1, created_at: at(5), link_id: 'link-b' },
    { id: 'a3', kind: 'client_message', body: 'Is parking included?', channel: null, version: 1, created_at: at(9), link_id: 'link-b' },
  ],
};

afterEach(() => {
  cleanup();
  mocks.state.mockReset();
  mocks.reply.mockReset();
});

/** 2.0: a question from the client opens the reply; else "Write to …" does. A draft left is open already. */
const replyBox = async () => {
  const start = await waitFor(() => {
    const el = screen.queryByLabelText('Reply to the client') ?? screen.queryByRole('button', { name: /^(Reply|Write) to / });
    expect(el).toBeTruthy();
    return el!;
  });
  if (start.tagName !== 'TEXTAREA') fireEvent.click(start);
  return (await screen.findByLabelText('Reply to the client')) as HTMLTextAreaElement;
};

describe('QuoteClientLink: one conversation per client', () => {
  it('labels the previous client’s message by its link, the current one by name', async () => {
    mocks.state.mockResolvedValue({ data: state, error: null });
    render(<QuoteClientLink quote={quote} onSend={() => {}} />);
    const old = await screen.findByText('Can you do two sets?');
    expect(old.textContent).toMatch(/Previous client/);
    expect(screen.getByText('Is parking included?').textContent).toMatch(/Jordan Lee/);
  });

  it('a reply on a link replaced meanwhile: not sent, says why, reloads', async () => {
    mocks.state.mockResolvedValue({ data: state, error: null });
    mocks.reply.mockResolvedValue({ data: null, error: new Error('BW_LINK_CHANGED: this conversation is with a client the quote is no longer for') });
    const notify = vi.fn();
    render(<QuoteClientLink quote={quote} onSend={() => {}} notify={notify} />);
    fireEvent.change(await replyBox(), { target: { value: 'Yes, two sets.' } });
    fireEvent.click(screen.getByText('Send reply'));
    await waitFor(() => expect(notify).toHaveBeenCalled());
    expect(mocks.reply).toHaveBeenCalledWith(quote.id, 'Yes, two sets.', TOKEN_B);
    expect(notify.mock.calls[0][0]).toMatch(/link changed meanwhile\. Your reply was not sent/);
    expect(notify.mock.calls[0][1]).toBe('error');
    await waitFor(() => expect(mocks.state.mock.calls.length).toBeGreaterThan(1));
  });

  // Part U · U1.8, one clock per language (quote-client-confirmation capture).
  it('message times read the 12-hour clock in English', async () => {
    mocks.state.mockResolvedValue({ data: state, error: null });
    render(<QuoteClientLink quote={quote} onSend={() => {}} />);
    const line = (await screen.findByText('Is parking included?')).textContent || '';
    expect(line).toMatch(/\d{1,2}:\d{2} (AM|PM)/);
    expect(line).not.toMatch(/\b\d{2}:\d{2}\b(?! ?(AM|PM))/);
  });
});

/** B10 (walk of Dec 27): "Reply sent", Home stops asking, and nothing had told a venue that got the quote on WhatsApp. */
describe('a reply that no email carried', () => {
  const send = async (extra: Record<string, unknown> = {}) => {
    mocks.state.mockResolvedValue({ data: state, error: null });
    mocks.reply.mockResolvedValue({ data: null, error: null });
    const notify = vi.fn();
    render(<QuoteClientLink quote={{ ...quote, clientPhone: '+12015550142', eventName: 'Spring gala', ...extra } as any} bandName="Velvet Static" onSend={() => {}} notify={notify} />);
    fireEvent.change(await replyBox(), { target: { value: 'Yes, parking is free.' } });
    fireEvent.click(screen.getByText('Send reply'));
    return notify;
  };

  it('offers to tell them, with the link in the message', async () => {
    mocks.email.mockResolvedValue({ ok: false });
    const tab = vi.spyOn(window, 'open').mockReturnValue(null);
    const notify = await send();
    const sheet = await screen.findByRole('dialog', { name: 'Tell Jordan Lee' });
    expect(sheet.textContent).toMatch(/nothing told them yet/);
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }));
    const url = decodeURIComponent(String(tab.mock.calls[0][0]));
    expect(url).toContain('12015550142');
    expect(url).toContain('Hi Jordan,');
    expect(url).toContain(TOKEN_B);
    expect(url).toContain('Velvet Static');
    expect(notify).not.toHaveBeenCalled();
    tab.mockRestore();
  });

  it('emailed by us: only said', async () => {
    mocks.email.mockResolvedValue({ ok: true });
    const notify = await send();
    await waitFor(() => expect(notify).toHaveBeenCalledWith('Reply sent. The client also got it by email.'));
    expect(screen.queryByRole('dialog', { name: 'Tell Jordan Lee' })).toBeNull();
  });
});
