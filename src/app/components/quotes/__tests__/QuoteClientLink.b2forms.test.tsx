/**
 * Dec 20 feedback on the quote's "Client confirmation":
 * 146 a link that couldn't be read is not "send the quote with a personal link";
 * 147 the reply to the client stays as a draft on the device;
 * 148 after the yes, each step with its state (deposit received and when, gig
 *     confirmed) and the next one as the button;
 * 156 an expired quote reads Expired here too, with "Send with a new date";
 * 142 (client part) a gig not confirmed says so, with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach, beforeAll, afterAll } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn(), gig: vi.fn(), reply: vi.fn(), email: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'user-1' } }) }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
  getBalanceGig: mocks.gig,
  replyToQuoteClient: mocks.reply,
  sendQuoteEmail: mocks.email,
}));

vi.setConfig({ testTimeout: 60_000 });

import { QuoteClientLink } from '../QuoteClientLink';
import { markQuoteConfirmFailed, clearQuoteConfirmFailed, isQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';
import { formDraftKey, readFormDraft } from '@/lib/formDraft';

// These gigs are of late 2026: read in December, whatever day the tests run (in January a date says its year).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T17:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });

const QUOTE_ID = '00000000-0000-4000-8000-000000000146';
const sent = { id: QUOTE_ID, quoteNumber: 'Q-2026-0012', clientName: 'Emma Parker', clientEmail: 'emma@example.com', status: 'SENT', validUntil: '2027-01-15' } as any;
const accepted = { ...sent, status: 'ACCEPTED', total: 3200, depositRequired: true, depositPercentage: 30, convertedToEventId: 'evt-1' } as any;
const linkSent = { id: 'link-1', quote_id: QUOTE_ID, token: 'a'.repeat(64), lang: 'en', status: 'sent', version: 1, revoked_at: null, recipient_name: 'Emma Parker', recipient_email: 'emma@example.com' };
const linkAccepted = { ...linkSent, status: 'accepted', accepted_version: 1, accepted_name: 'Emma Parker', responded_at: '2026-12-10T17:00:00.000Z' };
const gigRow = (over: Record<string, unknown> = {}) => ({
  data: { id: 'evt-1', status: 'confirmed', currency: 'USD', event_date: '2026-12-31', fee: 3200, deposit_amount: 960, deposit_paid: true, payment_status: 'partial', ...over },
  error: null,
});

beforeEach(() => {
  localStorage.clear();
  clearQuoteConfirmFailed(QUOTE_ID);
  mocks.state.mockReset();
  mocks.gig.mockReset();
  mocks.reply.mockReset();
  mocks.email.mockReset();
  mocks.gig.mockResolvedValue(gigRow());
});
afterEach(cleanup);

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

describe('146 · the link couldn’t be read', () => {
  it('says so with Try again, never "Send the quote with a personal link"', async () => {
    mocks.state.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<QuoteClientLink quote={sent} onSend={() => {}} />);
    expect(await screen.findByText('Couldn’t load the link')).toBeTruthy();
    expect(screen.queryByText(/The client gets a personal link/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Send to client' })).toBeNull();
    mocks.state.mockResolvedValue({ data: { link: linkSent, activity: [] }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Write to Emma Parker' })).toBeTruthy();
    expect(screen.queryByText('Couldn’t load the link')).toBeNull();
  });
});

describe('147 · the reply stays as a draft', () => {
  it('typed, quote closed and opened again: the text is back; sent: gone', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkSent, activity: [] }, error: null });
    const first = render(<QuoteClientLink quote={sent} onSend={() => {}} />);
    const box = await replyBox();
    fireEvent.change(box, { target: { value: 'Yes, we can play until midnight.' } });
    first.unmount();
    render(<QuoteClientLink quote={sent} onSend={() => {}} notify={vi.fn()} />);
    const again = await replyBox();
    expect(again.value).toBe('Yes, we can play until midnight.');
    mocks.reply.mockResolvedValueOnce({ error: null });
    mocks.email.mockResolvedValueOnce({ ok: true });
    fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(mocks.reply).toHaveBeenCalledTimes(1));
    // Sent: the box closes.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Send reply' })).toBeNull());
    cleanup();
    render(<QuoteClientLink quote={sent} onSend={() => {}} />);
    expect((await replyBox()).value).toBe('');
  });
});

describe('148 · after the yes, one step at a time', () => {
  it('deposit received with its day, gig confirmed, then "Request balance"', async () => {
    mocks.state.mockResolvedValue({
      data: {
        link: linkAccepted,
        activity: [{ id: 'a1', kind: 'deposit_received', body: 'transfer', channel: null, version: 1, created_at: '2026-12-18T16:00:00.000Z', link_id: 'link-1' }],
      },
      error: null,
    });
    const onBalance = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={onBalance} />);
    expect(await screen.findByText('Received · Dec 18')).toBeTruthy();
    expect(screen.getByText('Confirmed')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirm gig: Confirm & open gig' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Deposit received' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Request balance' }));
    expect(onBalance).toHaveBeenCalledTimes(1);
  });

  it('no client link: the deposit recorded on the gig still reads Received', async () => {
    mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    expect(await screen.findByText('Received')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Deposit received' })).toBeNull();
  });

  it('the gig couldn’t be read: says so, and offers nothing to mark', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    expect(await screen.findByText('Couldn’t check the gig and the deposit')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark deposit received' })).toBeNull();
  });
});

describe('142 · a gig not confirmed says so', () => {
  it('a confirm that failed in this session: "Not confirmed yet", marked, with Try again', async () => {
    markQuoteConfirmFailed(QUOTE_ID);
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'tentative', deposit_paid: false, deposit_amount: null, payment_status: 'pending' }));
    const onCreateGig = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={onCreateGig} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    const state = await screen.findByText('Not confirmed yet');
    expect(state).toHaveAttribute('data-warn');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onCreateGig).toHaveBeenCalledTimes(1);
  });

  it('the answer card above already offers Try again: the row says it failed, with no second button', async () => {
    markQuoteConfirmFailed(QUOTE_ID);
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'tentative', deposit_paid: false, deposit_amount: null, payment_status: 'pending' }));
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} gigRetryAbove onDeposit={vi.fn()} onBalance={vi.fn()} />);
    expect(await screen.findByText('Not confirmed yet')).toHaveAttribute('data-warn');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});

describe('2.0 · the gig first, as the list says', () => {
  it('accepted with a deposit to wait for and no gig: the main button makes the gig, the deposit is marked from its row', async () => {
    mocks.gig.mockResolvedValue({ data: null, error: null });
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    // No gig yet: the file's usual answer is a confirmed one with its deposit in.
    mocks.gig.mockResolvedValue({ data: null, error: null });
    const onCreateGig = vi.fn();
    const onDeposit = vi.fn();
    render(<QuoteClientLink quote={{ ...accepted, convertedToEventId: undefined }} onSend={() => {}} onCreateGig={onCreateGig} onDeposit={onDeposit} onBalance={vi.fn()} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create gig from quote' }));
    expect(onCreateGig).toHaveBeenCalledTimes(1);
    const deposit = screen.getByRole('button', { name: 'Mark deposit received' });
    expect(deposit.closest('li')?.textContent).toContain('Deposit');
    fireEvent.click(deposit);
    expect(onDeposit).toHaveBeenCalledTimes(1);
  });
});

describe('2.0 · the deposit to mark', () => {
  it('the button says what a tap does, the line above how much', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'confirmed', deposit_paid: false, deposit_amount: 960 }));
    const onDeposit = vi.fn();
    render(<QuoteClientLink quote={{ ...accepted, currency: 'USD' }} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={onDeposit} onBalance={vi.fn()} />);
    const button = await screen.findByRole('button', { name: 'Mark received: Mark deposit received' });
    expect(button.textContent).toBe('Mark received');
    expect(document.getElementById(button.getAttribute('aria-describedby')!)?.textContent).toBe('Deposit $960');
    fireEvent.click(button);
    expect(onDeposit).toHaveBeenCalledTimes(1);
  });
});

describe('Review H1 · an accepted quote is not a failure', () => {
  it('tentative gig, nothing failed: neutral "Not confirmed yet", and "Confirm & open gig" comes before the balance', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'tentative' }));
    const onCreateGig = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={onCreateGig} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    const state = await screen.findByText('Not confirmed yet');
    expect(state).not.toHaveAttribute('data-warn');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request balance' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm gig: Confirm & open gig' }));
    expect(onCreateGig).toHaveBeenCalledTimes(1);
  });

  it('a played gig (completed) reads Confirmed', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'completed' }));
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    expect(await screen.findByText('Confirmed')).toBeTruthy();
    expect(screen.queryByText('Not confirmed yet')).toBeNull();
  });
});

describe('Review M2 · the link couldn’t be read: nothing about the balance', () => {
  it('no "Not asked yet", no "Request balance"', async () => {
    mocks.state.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    expect(await screen.findByText('Couldn’t load the link')).toBeTruthy();
    await screen.findByText('Confirmed');
    expect(screen.queryByText('Not asked yet')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Request balance' })).toBeNull();
  });
});

describe('Review L3 · the balance and a recorded deposit always have their row', () => {
  it('the balance can be asked for, by one button; a deposit recorded on a quote without one still shows', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    const onBalance = vi.fn();
    render(<QuoteClientLink quote={{ ...accepted, depositRequired: false }} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={onBalance} />);
    expect(await screen.findByText('Not asked yet')).toBeTruthy();
    expect(screen.getByText('Received')).toBeTruthy();
    // The page's main button asks for it: its row has no second one.
    const row = screen.getByText('Not asked yet').closest('li')!;
    expect(row.querySelector('button')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Request balance' }));
    expect(onBalance).toHaveBeenCalledTimes(1);
      });
});

describe('Review L6 · one "Next steps" heading', () => {
  it('no client link: the heading appears once', async () => {
    mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Received');
    expect(screen.getAllByRole('region', { name: 'Next steps' })).toHaveLength(1);
  });
});

describe('Review L1 · an emptied reply leaves no draft', () => {
  it('typed then erased: the stored draft is gone', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkSent, activity: [] }, error: null });
    render(<QuoteClientLink quote={sent} onSend={() => {}} />);
    const box = await replyBox();
    fireEvent.change(box, { target: { value: 'See you at 7.' } });
    const key = formDraftKey('quote-reply', 'user-1', QUOTE_ID)!;
    await waitFor(() => expect(readFormDraft(key)).not.toBeNull(), { timeout: 3000 });
    fireEvent.change(box, { target: { value: '' } });
    await waitFor(() => expect(readFormDraft(key)).toBeNull(), { timeout: 3000 });
  });
});

describe('156 · expired here as in the list', () => {
  it('reads Expired, no Remind client, "Send with a new date"', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkSent, activity: [] }, error: null });
    const onRenew = vi.fn();
    render(<QuoteClientLink quote={{ ...sent, validUntil: '2026-11-30' }} onSend={() => {}} onRenew={onRenew} />);
    expect(await screen.findByText('Expired without an answer')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Remind/ })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Renew: Send with a new date' }));
    });
    expect(onRenew).toHaveBeenCalledTimes(1);
  });
});

describe('Round 2 · H-1 a gig that cannot be confirmed offers Open gig, not Try again', () => {
  it('failure of kind "open": Open gig calls onOpenGig; no Try again', async () => {
    markQuoteConfirmFailed(QUOTE_ID, 'open');
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'tentative', deposit_paid: false, deposit_amount: null, payment_status: 'pending' }));
    const onOpenGig = vi.fn();
    const onCreateGig = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={onCreateGig} onOpenGig={onOpenGig} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Not confirmed yet');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledTimes(1);
    expect(onCreateGig).not.toHaveBeenCalled();
  });
});

describe('Review 3 · M-A a cancelled gig after a failed confirm still offers Open gig', () => {
  it('cancelled gig + failure of kind "open": Open gig is there and opens it', async () => {
    markQuoteConfirmFailed(QUOTE_ID, 'open');
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'cancelled', deposit_paid: false, deposit_amount: null, payment_status: 'pending' }));
    const onOpenGig = vi.fn();
    const onCreateGig = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={onCreateGig} onOpenGig={onOpenGig} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Canceled');
    fireEvent.click(screen.getByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledTimes(1);
    expect(onCreateGig).not.toHaveBeenCalled();
  });
});

describe('Round 2 · L-2 an old failure ends when the gig reads confirmed', () => {
  it('a gig read that shows it confirmed (another device did it) clears the mark', async () => {
    markQuoteConfirmFailed(QUOTE_ID);
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'confirmed' }));
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Confirmed');
    await waitFor(() => expect(isQuoteConfirmFailed(QUOTE_ID)).toBe(false));
  });

  it('a played gig clears it too; a tentative one keeps it', async () => {
    markQuoteConfirmFailed(QUOTE_ID);
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'tentative' }));
    const view = render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Not confirmed yet');
    expect(isQuoteConfirmFailed(QUOTE_ID)).toBe(true);
    view.unmount();
    mocks.gig.mockResolvedValue(gigRow({ status: 'completed' }));
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await waitFor(() => expect(isQuoteConfirmFailed(QUOTE_ID)).toBe(false));
  });
});

describe('Round 2 · L-5 no "Open" on the balance of a cancelled or missing gig', () => {
  it('cancelled: the balance row has no button', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'cancelled' }));
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    const row = (await screen.findByText('Not asked yet')).closest('li')!;
    expect(row.querySelector('button')).toBeNull();
  });

  it('no gig: the balance row has no button', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue({ data: null, error: null });
    render(<QuoteClientLink quote={{ ...accepted, convertedToEventId: undefined }} onSend={() => {}} onCreateGig={vi.fn()} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    const row = (await screen.findByText('Not asked yet')).closest('li')!;
    expect(row.querySelector('button')).toBeNull();
  });
});

describe('Review 4 · L2 a stale "open" failure does not outrank a confirmed gig', () => {
  it('failure marked while the gig reads confirmed: still confirmed, one Open gig', async () => {
    mocks.state.mockResolvedValue({ data: { link: linkAccepted, activity: [] }, error: null });
    mocks.gig.mockResolvedValue(gigRow({ status: 'confirmed' }));
    const onOpenGig = vi.fn();
    const onCreateGig = vi.fn();
    render(<QuoteClientLink quote={accepted} onSend={() => {}} hasGig onCreateGig={onCreateGig} onOpenGig={onOpenGig} onDeposit={vi.fn()} onBalance={vi.fn()} />);
    await screen.findByText('Confirmed');
    act(() => markQuoteConfirmFailed(QUOTE_ID, 'open'));
    // Nothing left to do on the quote: its one main button leads to the gig.
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Open gig' })).toHaveLength(1);
    await waitFor(() => expect(isQuoteConfirmFailed(QUOTE_ID)).toBe(false));
  });
});
