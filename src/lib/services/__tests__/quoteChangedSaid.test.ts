/**
 * Dec 26: what ends a row of "Your turn" is done on many screens (the quote, the gig's page, a toast's Undo). Each of
 * these writes says it, so Home and the Quotes list read again where the quote stands; one refused says nothing.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { rpc: server.rpc, from: () => chain, functions: { invoke: vi.fn() } }, getSafeUser: async () => ({ data: { user: null } }) };
});

import * as links from '../quoteLinks';
import * as quotes from '../quotes';
import * as change from '../quoteChange';
import { QUOTE_CHANGED } from '@/lib/quoteChanged';

const Q = '22222222-2222-4222-8222-222222222222';
const E = '44444444-4444-4444-8444-444444444444';
const heard = vi.fn();
beforeEach(() => {
  heard.mockReset();
  window.addEventListener(QUOTE_CHANGED, heard);
});
afterEach(() => window.removeEventListener(QUOTE_CHANGED, heard));

const writes: [string, () => Promise<unknown>][] = [
  ['sent or reminded', () => links.markQuoteLinkSent(Q, 'sent', 'copy')],
  ['a send taken back', () => links.undoQuoteLinkEmailSend(Q, 1)],
  ['the question answered', () => links.replyToQuoteClient(Q, 'Yes, we can.')],
  ['a new link', () => links.rotateQuoteLink(Q)],
  ['the link turned off', () => links.revokeQuoteLink(Q)],
  ['the balance asked', () => links.markQuoteBalanceSent(Q, 'sent', 'copy', 1, false)],
  ['the balance taken back', () => links.undoQuoteBalanceSend(Q, 1)],
  ['the balance received, or not', () => links.markQuoteBalancePaid(Q, true)],
  ['the client’s answer by phone', () => quotes.markQuoteOutcome(Q, 'accepted')],
  ['its Undo', () => quotes.undoQuoteOutcome(Q, { id: 1 })],
  ['the gig confirmed from the quote', () => quotes.gigFromAcceptedQuote(Q)],
  ['the gig confirmed from its page', () => quotes.confirmQuoteEventAsGig({ eventId: E })],
  ['its Undo on the gig', () => quotes.unconfirmQuoteEvent({ eventId: E })],
  ['back to a quote', () => quotes.revertEventToQuote({ eventId: E })],
  ['asked about a change', () => change.askQuoteChange({ base: { id: Q }, own: {}, patch: {}, lineup: null, snapshot: {}, lang: 'en', current: {} } as never, true)],
  ['the change answered, or taken back', () => change.settleQuoteChange(Q, 'withdraw', 2)],
  ['a copy in the first one’s place', () => change.replaceFirstQuote(Q, E)],
  ['the deposit', () => quotes.recordQuoteDeposit(Q, { method: 'cash' })],
];

describe('done to a quote, said to the app', () => {
  it.each(writes)('%s', async (_what, write) => {
    server.rpc.mockResolvedValue({ data: { event_id: E, confirmed: true, undone: true, quote: { id: Q } }, error: null });
    await write();
    expect(heard).toHaveBeenCalled();
  });
  it.each(writes)('refused, nothing is said: %s', async (_what, write) => {
    server.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'no' } });
    await write().catch(() => undefined);
    expect(heard).not.toHaveBeenCalled();
  });
});
