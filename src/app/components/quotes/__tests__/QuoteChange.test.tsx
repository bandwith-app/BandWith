/**
 * F1/F9: an accepted quote is changed with the client's yes. The sheet before anything is saved, the card while they
 * haven't answered, the wizard's road, and a copy that takes the first one's place. Made-up client (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act as act_ } from '@testing-library/react';
import source from '../QuoteCreationWizard.tsx?raw';

const m = vi.hoisted(() => ({
  prepare: vi.fn(), ask: vi.fn(), settle: vi.fn(), replace: vi.fn(), first: vi.fn(), state: vi.fn(), email: vi.fn(), sent: vi.fn(), open: vi.fn(), gig: vi.fn(),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, { get: (_t, p) => (p === 'then' ? (r: (v: unknown) => void) => r({ data: null, error: null }) : chain), apply: () => chain });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/services/quoteChange', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteChange')>()),
  prepareQuoteChange: m.prepare, askQuoteChange: m.ask, settleQuoteChange: m.settle, replaceFirstQuote: m.replace, findFirstQuote: m.first,
}));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getBalanceGig: m.gig, getQuoteLinkState: m.state, sendQuoteEmail: m.email, markQuoteLinkSent: m.sent, getQuoteAnswerState: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: m.open }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  return { ...real, getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD' })) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
vi.setConfig({ testTimeout: 30_000 });

import { QuoteChangeSheet, ReplaceFirst } from '../QuoteChange';
import { QuoteClientLink } from '../QuoteClientLink';
import { QuoteCreationWizard } from '../QuoteCreationWizard';

const quote = { id: '00000000-0000-4000-8000-000000000042', bandId: 'b1', quoteNumber: 'Q-2027-0042', clientName: 'Nora Patel', clientEmail: 'nora@example.com', status: 'ACCEPTED', eventDate: '2027-01-16', currency: 'USD', total: 3500 } as any;
const page = { total: 3500, totalLabel: '$3,500', currency: 'USD', start: '20:00', end: '23:00', date: '2027-01-16' };
const asked = { ...page, total: 4000, totalLabel: '$4,000', end: '23:59' };
const prepared = (more = {}) => ({ base: quote, next: quote, bandId: 'b1', bandName: 'Hudson Line', lang: 'en', changes: [{ fact: 'price', was: 3500, now: 4000 }], snapshot: asked, current: page, patch: {}, own: {}, lineup: null, linkOff: false, waiting: false, token: 't', ...more }) as any;

beforeEach(() => {
  localStorage.clear();
  Object.values(m).forEach((f) => f.mockReset());
  m.first.mockResolvedValue(null);
  m.ask.mockResolvedValue({ ok: true, token: 't', version: 2 });
  m.email.mockResolvedValue({ ok: true });
  m.sent.mockResolvedValue({ error: null });
  m.settle.mockResolvedValue({ done: true, reason: null });
  m.gig.mockResolvedValue({ data: null, error: null });
});
afterEach(cleanup);

describe('the sheet: before anything is saved', () => {
  it('says what it was and what it would be, then asks by email', async () => {
    const onDone = vi.fn();
    render(<QuoteChangeSheet change={prepared()} onDone={onDone} />);
    const rows = screen.getByTestId('quote-change-rows').textContent!;
    expect(rows).toContain('$3,500');
    expect(rows).toContain('$4,000');
    expect(screen.getByTestId('quote-change-sheet').textContent).toContain('The money received stays counted.');
    fireEvent.click(screen.getByRole('button', { name: /^Ask the client about the change/ }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ how: 'asked', emailed: true }));
    expect(m.ask).toHaveBeenCalledWith(expect.anything(), false);
    expect(m.email).toHaveBeenCalledWith(quote.id, 'updated');
  });
  it('they agreed on the phone: recorded as that, no email', async () => {
    const onDone = vi.fn();
    render(<QuoteChangeSheet change={prepared()} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Already agreed' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ how: 'said' }));
    expect(m.ask).toHaveBeenCalledWith(expect.anything(), true);
    expect(m.email).not.toHaveBeenCalled();
  });
  it('their link is off: no asking there, only what they said', () => {
    render(<QuoteChangeSheet change={prepared({ linkOff: true })} onDone={vi.fn()} />);
    expect(screen.queryByRole('button', { name: /^Ask the client/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Already agreed' })).toBeTruthy();
  });
  // Both ways out of the sheet: asking, and "Already agreed".
  it.each([
    ['paid_in_full', 'This gig is paid in full, so its price can’t change. Undo the payment first, then change it.'],
    ['below_received', 'The client has already paid more than this price. Give back the difference and correct the payment first, then change it.'],
  ].flatMap(([why, words]) => [[why, /^Ask the client/, words], [why, 'Already agreed', words]] as const))('refused, %s (%s): the reason, and the sheet stays', async (why, button, words) => {
    m.ask.mockResolvedValue({ ok: false, why });
    const onDone = vi.fn();
    render(<QuoteChangeSheet change={prepared()} onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: button }));
    expect((await screen.findByRole('alert')).textContent).toContain(words);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('the wizard asks before it saves over a yes', () => {
  const save = async (onCreate = vi.fn(async () => true), onChangeAsked = vi.fn()) => {
    render(
      <QuoteCreationWizard
        initialData={{ ...quote, updatedAt: '2026-11-16T15:00:00Z', eventName: 'Winter Party', eventType: 'corporate', baseFee: 3500, subtotal: 3500, vatExempt: true, vatRate: 0 } as never}
        onClose={vi.fn()}
        onCreate={onCreate as never}
        onChangeAsked={onChangeAsked}
      />,
    );
    await screen.findByText('Editing');
    await act_(async () => void (await new Promise((r) => setTimeout(r, 60))));
    fireEvent.change(screen.getByDisplayValue('Nora Patel'), { target: { value: 'Nora K. Patel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save your changes?' })).getByRole('button', { name: /^Save/ }));
    return { onCreate, onChangeAsked };
  };
  it('asked: nothing goes through the old save', async () => {
    m.prepare.mockResolvedValue(prepared());
    const { onCreate, onChangeAsked } = await save();
    fireEvent.click(await screen.findByRole('button', { name: /^Ask the client about the change/ }));
    await waitFor(() => expect(onChangeAsked).toHaveBeenCalledWith(quote.id, false));
    expect(onCreate).not.toHaveBeenCalled();
  });
  it('nothing the client reads changes: saved as it is', async () => {
    m.prepare.mockResolvedValue(null);
    const { onCreate, onChangeAsked } = await save();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(onChangeAsked).not.toHaveBeenCalled();
  });
  it('what they accepted can’t be read: nothing saved', async () => {
    m.prepare.mockRejectedValue(new Error('offline'));
    const { onCreate } = await save();
    await waitFor(() => expect(m.prepare).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 30));
    expect(onCreate).not.toHaveBeenCalled();
  });
});

it('every layout of the wizard has the question (two of three had none: the save waited for ever)', () => {
  expect(source.split('{yesSheets}').length).toBe(source.split('{renewSheet}').length);
  expect(source.split('{yesSheets}').length).toBe(4);
});

const link = (more = {}) => ({ id: 'l1', quote_id: quote.id, token: 't'.repeat(64), lang: 'en', status: 'accepted', version: 2, accepted_version: 1, revoked_at: null, accepted_name: 'Nora Patel', responded_at: '2026-11-16T15:00:00Z', snapshot: asked, accepted_snapshot: page, change: { status: 'asked', version: 2, at: '2026-11-17T15:00:00Z', snapshot: asked }, ...more });
const act = (kind: string, more = {}) => ({ id: kind + JSON.stringify(more), kind, body: null, channel: null, version: 1, created_at: '2026-11-16T15:00:00Z', actor_id: null, link_id: 'l1', ...more });
const show = (l: object, activity: object[], more = {}) => {
  m.state.mockResolvedValue({ data: { link: l, activity }, error: null });
  return render(<QuoteClientLink quote={quote} onSend={() => {}} notify={vi.fn()} bandName="Hudson Line" adminName={(id) => (id === 'mia' ? 'Mia Torres' : null)} {...more} />);
};

describe('on the quote: a change not answered yet', () => {
  it('says what waits, sends it again, and takes the answer given by phone', async () => {
    const onQuoteChanged = vi.fn();
    show(link(), [act('accepted', { body: 'Nora Patel' })], { onQuoteChanged });
    const waiting = await screen.findByTestId('quote-change-pending');
    // Before the accepted card, which fills a phone's screen.
    expect(waiting.compareDocumentPosition(screen.getByRole('region', { name: 'Client confirmation' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const card = within(waiting);
    expect(card.getByText('Waiting for Nora Patel to accept the change')).toBeTruthy();
    expect(card.getByText(/^Not sent yet/)).toBeTruthy();
    fireEvent.click(card.getByRole('button', { name: 'They said yes' }));
    await waitFor(() => expect(m.settle).toHaveBeenCalledWith(quote.id, 'accept', 2));
    await waitFor(() => expect(onQuoteChanged).toHaveBeenCalled());
  });
  it('the message asks yes or no to the change, with its total, what they paid and what is left of it', async () => {
    m.gig.mockResolvedValue({ data: { id: 'e1', status: 'confirmed', currency: 'USD', fee: 3500, deposit_paid: true, deposit_amount: 1050, payment_status: 'partial' }, error: null });
    show(link({ deposit_received_amount: 1050, balance_sent_at: '2026-11-16T15:00:00Z', balance_sent: { v: 1, currency: 'USD', total: 3500, received: [], other: 500, amount: 1950, dueDate: '2027-01-10' } }), [act('accepted', { body: 'Nora Patel' })]);
    fireEvent.click(within(await screen.findByTestId('quote-change-pending')).getByRole('button', { name: /WhatsApp/ }));
    await waitFor(() => expect(m.open).toHaveBeenCalled());
    const text = new URL(m.open.mock.calls[0][0]).searchParams.get('text')!;
    expect(text).toContain('With the change the total is $4,000. You already paid $1,550. With the change, $2,450 is left to pay.');
    expect(text).toContain('Say yes or no here:');
    expect(text).not.toMatch(/accept it, decline it|updated your quote|January 10/);
  });
  it('answered: no card', async () => {
    show(link({ change: { status: 'declined', version: 2, at: '2026-11-17T15:00:00Z' } }), [act('accepted', { body: 'Nora Patel' })]);
    await screen.findAllByText(/^Accepted by Nora Patel/);
    expect(screen.queryByTestId('quote-change-pending')).toBeNull();
  });
});

describe('after a yes to another price', () => {
  const after = (more = {}) => link({ change: { status: 'accepted', version: 2 }, accepted_snapshot: asked, balance_sent_at: null, balance_sent: { v: 1, currency: 'USD', total: 4000, other: 500, received: [], amount: 2450 }, ...more });
  const gig = { id: 'e1', status: 'confirmed', currency: 'USD', event_date: '2099-01-16', fee: 4000, deposit_paid: true, deposit_amount: 1050, payment_status: 'partial' };
  const ways = { onBalance: () => {}, onOpenGig: () => {}, onCreateGig: () => {}, onDeposit: () => {} };
  it('the band is asked to ask the balance again, before the gig too', async () => {
    m.gig.mockResolvedValue({ data: gig, error: null });
    show(after(), [act('accepted', { body: 'Nora Patel' })], ways);
    expect((await screen.findByTestId('quote-next-steps')).textContent).toContain('To ask again');
    expect(screen.getByRole('button', { name: 'Request balance' })).toBeTruthy();
  });
  it('asked again: it waits, as any balance', async () => {
    m.gig.mockResolvedValue({ data: gig, error: null });
    show(after({ balance_sent_at: '2026-11-18T15:00:00Z' }), [act('accepted', { body: 'Nora Patel' })], ways);
    expect((await screen.findByTestId('quote-next-steps')).textContent).toContain('Asked');
    expect(screen.queryByRole('button', { name: 'Request balance' })).toBeNull();
  });
});

describe('F9: who recorded the yes', () => {
  it('recorded in the app: with the admin’s name, not as the client’s own', async () => {
    show(link({ change: null }), [act('accepted', { body: 'Nora Patel', actor_id: 'mia' })]);
    expect((await screen.findAllByText('Marked as accepted by Mia Torres')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Accepted by Nora Patel/)).toBeNull();
    expect(screen.queryByText(/^A recorded acceptance/)).toBeNull();
  });
  it('the client’s own yes, and an old record without who did it, read as before', async () => {
    show(link({ change: null }), [act('accepted', { body: 'Nora Patel' })]);
    expect((await screen.findAllByText(/^Accepted by Nora Patel/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Marked as accepted/)).toBeNull();
  });
});

describe('a copy accepted while the first is still on', () => {
  const first = { id: 'q0', number: 'Q-2027-0041', total: 3500, currency: 'USD' };
  it('asks which stays; replaced, the gig that stays is told', async () => {
    m.first.mockResolvedValue(first);
    m.replace.mockResolvedValue({ done: true, eventId: 'e1' });
    const onReplaced = vi.fn();
    render(<ReplaceFirst quote={quote} onReplaced={onReplaced} />);
    expect((await screen.findByTestId('quote-replace-first')).textContent).toContain('Q-2027-0041');
    fireEvent.click(screen.getByRole('button', { name: 'Replace the first' }));
    await waitFor(() => expect(onReplaced).toHaveBeenCalledWith('e1'));
    expect(m.replace).toHaveBeenCalledWith(quote.id, 'q0');
  });
  it.each([
    ['money_on_both', 'Money is recorded on both gigs'],
    ['money_on_copy', 'The payment is recorded on this quote’s gig'],
    ['fee_paid_on_copy', 'A musician’s fee is marked as paid on this quote’s gig'],
    ['chat_on_copy', 'has messages, and they would be lost'],
    ['other_currency', 'in another currency'],
    ['not_same', 'aren’t for the same client and day'],
    ['a new one', 'Not replaced. Try again.'],
  ])('%s: said, nothing put together', async (reason, text) => {
    m.first.mockResolvedValue(first);
    m.replace.mockResolvedValue({ done: false, reason });
    render(<ReplaceFirst quote={quote} onReplaced={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Replace the first' }));
    expect((await screen.findByRole('alert')).textContent).toContain(text);
  });
  it('Keep both: not asked again', async () => {
    m.first.mockResolvedValue(first);
    const { unmount } = render(<ReplaceFirst quote={quote} onReplaced={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Keep both' }));
    unmount();
    render(<ReplaceFirst quote={quote} onReplaced={vi.fn()} />);
    await waitFor(() => expect(m.first).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId('quote-replace-first')).toBeNull();
  });
});
