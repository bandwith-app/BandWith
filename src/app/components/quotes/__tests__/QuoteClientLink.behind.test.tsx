/**
 * The quote journey, Q5 (Dec 26): what is saved against what the client has, on the open quote.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn(), gig: vi.fn(), update: vi.fn(), quote: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<typeof import('@/lib/services/events')>()), updateEvent: mocks.update }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), updateQuote: mocks.quote }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: mocks.gig,
}));

import { QuoteClientLink } from '../QuoteClientLink';
import { buildClientQuoteSnapshot } from '@/lib/services/quoteLinks';

const quote = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', clientName: 'Nora Patel', clientEmail: 'nora@example.com', status: 'SENT', eventName: 'Winter Party',
  eventDate: '2027-01-16', eventTimeStart: '20:00', venueName: 'Old Mill', venueCity: 'Beacon, NY', total: 2400, subtotal: 2400, baseFee: 2400, vatRate: 0, currency: 'USD', musicianCount: 4,
  depositRequired: false,
} as any;
const at = (min: number) => new Date(Date.UTC(2026, 10, 14, 15, min)).toISOString();
const state = (over: any = {}, answer: any[] = []) => ({
  data: {
    link: { id: 'l1', quote_id: quote.id, token: 'b'.repeat(64), lang: 'en', status: 'discussing', version: 1, revoked_at: null, first_viewed_at: at(6), snapshot: buildClientQuoteSnapshot(quote, 'en'), ...over },
    activity: [
      { id: 'a1', kind: 'sent', body: null, channel: 'email', version: 1, created_at: at(1), actor_id: 'admin' },
      { id: 'a2', kind: 'client_message', body: 'Could we do the 23rd?', channel: null, version: 1, created_at: at(7) },
      { id: 'a3', kind: 'band_reply', body: 'Yes, we can.', channel: null, version: 1, created_at: at(9), actor_id: 'admin' },
      ...answer,
    ],
  },
  error: null,
});
beforeEach(() => {
  mocks.gig.mockResolvedValue({ data: null, error: null });
  mocks.update.mockResolvedValue({ data: {}, error: null });
  mocks.quote.mockResolvedValue({ data: {}, error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a change the client doesn’t have', () => {
  it('says it, says what, and sends it, though nothing was published', async () => {
    mocks.state.mockResolvedValue(state());
    const onSend = vi.fn();
    render(<QuoteClientLink quote={{ ...quote, eventDate: '2027-01-23' }} onSend={onSend} />);
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toBe('Changed, client not told'));
    expect(screen.getByTestId('quote-differences').textContent).toBe('The client has: Sat, Jan 16. Your quote says Sat, Jan 23.');
    fireEvent.click(screen.getByTestId('quote-main-action'));
    expect(screen.getByTestId('quote-main-action').textContent).toBe('Send the update');
    expect(onSend).toHaveBeenCalledWith('updated');
  });

  it('the same quote: you replied', async () => {
    mocks.state.mockResolvedValue(state());
    render(<QuoteClientLink quote={quote} onSend={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toBe('You replied, no answer yet'));
    expect(screen.queryByTestId('quote-differences')).toBeNull();
  });
});

describe('an old version accepted', () => {
  const accepted = (actor: string | null) => state({ status: 'accepted', accepted_version: 1, accepted_name: 'Nora Patel', responded_at: at(20), accepted_snapshot: buildClientQuoteSnapshot(quote, 'en') }, [{ id: 'a4', kind: 'accepted', body: 'Nora Patel', channel: null, version: 1, created_at: at(20), actor_id: actor }]);
  const now = { ...quote, status: 'ACCEPTED', venueName: 'Harbor Hall', venueAddress: '5 Water St', convertedToEventId: 'g1' };
  const gig = (status: string) => ({ data: { id: 'g1', status, currency: 'USD', event_date: '2027-01-16', fee: 2400, deposit_amount: null, deposit_paid: false, payment_status: null, venue_name: 'Old Mill', venue_city: 'Beacon, NY' }, error: null });

  it('names what was accepted; one tap keeps it', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    mocks.gig.mockResolvedValue(gig('confirmed'));
    const changed = vi.fn();
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onQuoteChanged={changed} />);
    expect((await screen.findByTestId('quote-differences')).textContent).toContain('Accepted: Old Mill. Your quote says Harbor Hall.');
    expect(screen.queryByRole('button', { name: /Move the gig/ })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: /Keep what the client accepted$/ }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    expect(mocks.quote).toHaveBeenCalledWith(quote.id, expect.objectContaining({ venue_name: 'Old Mill', venue_address: null }));
    // The gig is where they accepted it: left alone.
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('with nothing else due on the quote it is the main button, and the gig opens from its row', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const g = gig('confirmed');
    mocks.gig.mockResolvedValue({ ...g, data: { ...g.data, event_date: '2099-01-16', deposit_paid: true } });
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onDeposit={() => {}} onCreateGig={() => {}} onOpenGig={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('quote-main-action').textContent).toBe('Keep it'));
    // The place is over the button, and the whole sentence is its name.
    expect(document.getElementById(screen.getByTestId('quote-main-action').getAttribute('aria-describedby')!)?.textContent).toBe('Accepted: Old Mill');
    expect(screen.getAllByRole('button', { name: /Keep what the client accepted$/ })).toHaveLength(1);
    // The gig's row and the balance's.
    expect(screen.getAllByRole('button', { name: /^Open/ })).toHaveLength(2);
  });

  it('a gig that followed the quote goes back too', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const g = gig('confirmed');
    mocks.gig.mockResolvedValue({ ...g, data: { ...g.data, venue_name: 'Harbor Hall' } });
    const moved = vi.fn();
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onGigMoved={moved} />);
    fireEvent.click(await screen.findByRole('button', { name: /Keep what the client accepted$/ }));
    await waitFor(() => expect(moved).toHaveBeenCalledWith('g1'));
    expect(mocks.update).toHaveBeenCalledWith('g1', { venue_name: 'Old Mill', venue: 'Old Mill', venue_city: 'Beacon, NY', venue_address: null });
  });

  it('or asks the client: written for them, sent only by the admin', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    mocks.gig.mockResolvedValue(gig('confirmed'));
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ask the client about the change' }));
    const box = (await screen.findByLabelText('Reply to the client')) as HTMLTextAreaElement;
    expect(box.value).toBe('Something changed after you accepted the quote.\nYou accepted: Old Mill. It would be: Harbor Hall.\nIs that OK for you?');
  });

  it('once it was talked about, the confirmed gig can move', async () => {
    const talked = accepted(null);
    talked.data.activity.push({ id: 'a5', kind: 'client_message', body: 'Fine for us.', channel: null, version: 1, created_at: at(30) } as any);
    mocks.state.mockResolvedValue(talked);
    mocks.gig.mockResolvedValue(gig('confirmed'));
    const moved = vi.fn();
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onGigMoved={moved} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Move the gig to Harbor Hall' }));
    await waitFor(() => expect(moved).toHaveBeenCalledWith('g1'));
    expect(mocks.update).toHaveBeenCalledWith('g1', { venue_name: 'Harbor Hall', venue: 'Harbor Hall', venue_city: 'Beacon, NY', venue_address: '5 Water St' });
    expect(screen.queryByRole('button', { name: 'Ask the client about the change' })).toBeNull();
  });

  it('a gig still on hold: it takes the accepted place, nothing to tap', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    mocks.gig.mockResolvedValue(gig('tentative'));
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onCreateGig={() => {}} />);
    expect(await screen.findByText('The gig takes the place they accepted.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move the gig/ })).toBeNull();
  });

  it('a yes the admin recorded is a yes to the quote as it is', async () => {
    mocks.state.mockResolvedValue(accepted('admin'));
    mocks.gig.mockResolvedValue(gig('confirmed'));
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} />);
    await screen.findByTestId('quote-state');
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId('quote-differences')).toBeNull();
  });
});

// Dec 26, board 5: on the Duo as a laptop the upright half was empty over the date.
describe('on the Duo as a laptop: read on the upright half, acted on below', () => {
  const upright = () => document.body.appendChild(document.createElement('div'));

  it('a question: the words up there, once; the reply below', async () => {
    mocks.state.mockResolvedValue({ data: { ...state().data, activity: state().data.activity.slice(0, 2) }, error: null });
    const top = upright();
    render(<QuoteClientLink quote={{ ...quote, status: 'NEGOTIATING' }} onSend={() => {}} top={top} />);
    await waitFor(() => expect(top.textContent).toContain('Could we do the 23rd?'));
    expect(top.querySelector('[data-testid="quote-state"]')!.textContent).toBe('Asked you a question');
    expect(top.textContent).toContain('Nora Patel');
    expect(document.body.textContent!.match(/Could we do the 23rd/g)).toHaveLength(1);
    expect(top.querySelector('button, textarea')).toBeNull();
    fireEvent.click(screen.getByTestId('quote-main-action'));
    expect(top.contains(await screen.findByRole('textbox', { name: 'Reply to the client' }))).toBe(false);
  });

  it('an older version accepted: what differs up there, the choices below', async () => {
    mocks.state.mockResolvedValue(state({ status: 'accepted', accepted_version: 1, accepted_name: 'Nora Patel', responded_at: at(20), accepted_snapshot: buildClientQuoteSnapshot(quote, 'en') }));
    const top = upright();
    render(<QuoteClientLink quote={{ ...quote, status: 'ACCEPTED', venueName: 'Harbor Hall' }} onSend={() => {}} onBalance={() => {}} top={top} />);
    await waitFor(() => expect(top.textContent).toContain('Accepted: Old Mill. Your quote says Harbor Hall.'));
    expect(top.textContent).toContain('Accepted by Nora Patel');
    expect(top.querySelector('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Keep what the client accepted' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask the client about the change' })).toBeTruthy();
  });
});
