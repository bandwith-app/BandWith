/**
 * The quote journey, Q5 (Dec 26): what is saved against what the client has, on the open quote.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn(), gig: vi.fn(), update: vi.fn(), quote: vi.fn(), days: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/events', async (orig) => ({ ...(await orig<typeof import('@/lib/services/events')>()), updateEvent: mocks.update }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), updateQuote: mocks.quote }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: mocks.gig,
  getQuoteGigSchedule: mocks.days,
}));

import { askSpot, clearSpot, spotScope } from '@/lib/spotlight';
import { QuoteClientLink } from '../QuoteClientLink';
import { askWhenOpen } from '@/lib/askAboutChange';
import { buildClientQuoteSnapshot } from '@/lib/services/quoteLinks';

const quote = {
  id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', clientName: 'Nora Patel', clientEmail: 'nora@example.com', status: 'SENT', eventName: 'Winter Party',
  eventDate: '2027-01-16', eventTimeStart: '20:00', venueName: 'Old Mill', venueCity: 'Beacon, NY', total: 2400, subtotal: 2400, baseFee: 2400, vatRate: 0, currency: 'USD', musicianCount: 4,
  depositRequired: false, updatedAt: '2026-11-14T15:00:00Z',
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
  mocks.days.mockResolvedValue(null);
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
    expect(screen.getByTestId('quote-main-action').textContent).toBe('Send');
    expect(onSend).toHaveBeenCalledWith('updated');
  });

  it('the same quote: you replied', async () => {
    mocks.state.mockResolvedValue(state());
    render(<QuoteClientLink quote={quote} onSend={() => {}} />);
    await waitFor(() => expect(screen.getByTestId('quote-state').textContent).toBe('You replied, no answer yet'));
    expect(screen.queryByTestId('quote-differences')).toBeNull();
  });
});

describe('its gig was moved on its own page', () => {
  it('says both days and what it stops; one tap takes the gig’s, and the gig opens too', async () => {
    mocks.state.mockResolvedValue(state());
    mocks.days.mockResolvedValue({ date: '2027-01-23', start: '20:00:00', end: null, status: 'pending' });
    const changed = vi.fn();
    const open = vi.fn();
    render(<QuoteClientLink quote={quote} onSend={() => {}} onOpenGig={open} onQuoteChanged={changed} />);
    const card = await screen.findByTestId('quote-gig-apart');
    expect(card.textContent).toContain('The gig is on Sat, Jan 23 now. Your quote says Sat, Jan 16.');
    expect(card.textContent).toContain('The client can’t accept it until they match.');
    expect(screen.getByTestId('quote-state').textContent).toBe('Its gig has another date or time');
    fireEvent.click(screen.getByRole('button', { name: 'Open gig' }));
    expect(open).toHaveBeenCalled();
    expect(screen.getByTestId('quote-main-action').getAttribute('aria-label')).toBe('Use the gig’s date');
    fireEvent.click(screen.getByTestId('quote-main-action'));
    await waitFor(() => expect(changed).toHaveBeenCalled());
    const [id, written] = mocks.quote.mock.calls[0];
    expect(id).toBe(quote.id);
    expect(written.event_date).toBe('2027-01-23');
    // The hours are the same: not written.
    expect('event_time_start' in written).toBe(false);
  });

  it('told that the client wants to accept (342): it opens with that step lit', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    mocks.state.mockResolvedValue(state());
    mocks.days.mockResolvedValue({ date: '2027-01-23', start: '20:00:00', end: null, status: 'pending' });
    askSpot({ kind: 'quote', id: 'match' }, { scope: quote.id });
    render(<div {...spotScope(quote.id)}><QuoteClientLink quote={quote} onSend={() => {}} /></div>);
    await waitFor(() => expect(document.querySelector('[data-spotlight]')?.textContent).toContain('The gig is on Sat, Jan 23 now.'), { timeout: 4000 });
    expect(screen.getByTestId('quote-main-action').getAttribute('aria-label')).toBe('Use the gig’s date');
    clearSpot();
  });

  it('only the hours', async () => {
    mocks.state.mockResolvedValue(state());
    mocks.days.mockResolvedValue({ date: '2027-01-16', start: '19:00:00', end: null, status: 'pending' });
    render(<QuoteClientLink quote={quote} onSend={() => {}} />);
    expect((await screen.findByTestId('quote-gig-apart')).textContent).toContain('The gig is at 7 PM now. Your quote says 8 PM.');
    expect(screen.getByTestId('quote-main-action').getAttribute('aria-label')).toBe('Use the gig’s time');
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
    expect(mocks.quote).toHaveBeenCalledWith(quote.id, expect.objectContaining({ venue_name: 'Old Mill', venue_address: null }), now.updatedAt);
    // The gig is where they accepted it: left alone.
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('asked from the contract or the PDF: the question is ready in the conversation, not sent; the next time it isn’t', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const dearer = { ...now, venueName: 'Old Mill', total: 2700, subtotal: 2700, baseFee: 2700 };
    askWhenOpen(quote.id);
    const { unmount } = render(<QuoteClientLink quote={dearer} onSend={() => {}} />);
    const box = () => [...document.querySelectorAll('textarea')].find((x) => /You accepted: \$2,400/.test(x.value));
    await waitFor(() => expect(box()?.value).toContain('It would be: $2,700.'));
    unmount();
    localStorage.clear();
    render(<QuoteClientLink quote={dearer} onSend={() => {}} />);
    await screen.findByTestId('quote-differences');
    expect(box()).toBeUndefined();
    // Open already (its PDF is shared from here): at once.
    act(() => askWhenOpen(quote.id));
    await waitFor(() => expect(box()).toBeTruthy());
  });

  it('the question kept as a draft: with another price since, it is written again; the person’s own words stay, and it is said', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const dearer = (total: number) => ({ ...now, venueName: 'Old Mill', total, subtotal: total, baseFee: total });
    const box = () => screen.queryByLabelText('Reply to the client') as HTMLTextAreaElement | null;
    askWhenOpen(quote.id);
    const { rerender } = render(<QuoteClientLink quote={dearer(2700)} onSend={() => {}} />);
    await waitFor(() => expect(box()?.value).toContain('It would be: $2,700.'));
    rerender(<QuoteClientLink quote={dearer(2900)} onSend={() => {}} />);
    await waitFor(() => expect(box()?.value).toContain('It would be: $2,900.'));
    expect(screen.queryByTestId('quote-reply-behind')).toBeNull();
    fireEvent.change(box()!, { target: { value: 'Hi Nora! It would be $2,900 with the DJ.' } });
    expect(screen.queryByTestId('quote-reply-behind')).toBeNull();
    rerender(<QuoteClientLink quote={dearer(3100)} onSend={() => {}} />);
    expect((await screen.findByTestId('quote-reply-behind')).textContent).toContain('The quote changed since you wrote this.');
    expect(box()?.value).toBe('Hi Nora! It would be $2,900 with the DJ.');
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

  it('another admin saved the quote since: nothing changes, it says so, and the quote and the page are read again', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const g = gig('confirmed');
    // It followed the quote: it would go back with it.
    mocks.gig.mockResolvedValue({ ...g, data: { ...g.data, venue_name: 'Harbor Hall' } });
    mocks.quote.mockResolvedValue({ data: null, error: Object.assign(new Error('Quote changed since it was opened'), { hint: 'BW_QUOTE_MOVED' }) });
    const changed = vi.fn();
    const notify = vi.fn();
    render(<QuoteClientLink quote={now} onSend={() => {}} onBalance={() => {}} onQuoteChanged={changed} notify={notify} />);
    const keep = await screen.findByRole('button', { name: /Keep what the client accepted$/ });
    const reads = mocks.state.mock.calls.length;
    fireEvent.click(keep);
    await waitFor(() => expect(changed).toHaveBeenCalledTimes(1));
    expect(mocks.quote.mock.calls[0][2]).toBe(now.updatedAt);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith('This quote was changed meanwhile, so nothing was saved. Check it, then try again.', 'error');
    expect(mocks.update).not.toHaveBeenCalled();
    await waitFor(() => expect(mocks.state.mock.calls.length).toBeGreaterThan(reads));
    // Still there, to look and decide again.
    await waitFor(() => expect((screen.getByRole('button', { name: /Keep what the client accepted$/ }) as HTMLButtonElement).disabled).toBe(false));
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

  it('only the city changed: the gig goes back to it and keeps its street', async () => {
    mocks.state.mockResolvedValue(accepted(null));
    const g = gig('confirmed');
    mocks.gig.mockResolvedValue({ ...g, data: { ...g.data, venue_name: 'Old Mill', venue_city: 'Hudson, NY' } });
    const moved = vi.fn();
    render(<QuoteClientLink quote={{ ...now, venueName: 'Old Mill', venueCity: 'Hudson, NY', venueAddress: '1 Mill Rd' }} onSend={() => {}} onBalance={() => {}} onGigMoved={moved} />);
    fireEvent.click(await screen.findByRole('button', { name: /Keep what the client accepted$/ }));
    await waitFor(() => expect(moved).toHaveBeenCalledWith('g1'));
    expect(mocks.update).toHaveBeenCalledWith('g1', { venue_name: 'Old Mill', venue: 'Old Mill', venue_city: 'Beacon, NY' });
    expect(mocks.quote.mock.calls[0][1]).not.toHaveProperty('venue_address');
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
    expect(screen.getByRole('button', { name: /Keep what the client accepted$/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ask the client about the change' })).toBeTruthy();
  });
});
