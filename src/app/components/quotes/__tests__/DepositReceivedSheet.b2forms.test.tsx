/**
 * Dec 20 feedback on "Deposit received":
 * 182 the gig couldn't be read: no "Mark deposit received" (nor the quote's 30%, nor
 *     "the gig is created"), but "Couldn't check the deposit" with Try again;
 * 306 a deposit already recorded opens as it is: "Received", its day and amount, Change;
 * 142 (deposit part) "The gig is confirmed" only when the server says it is.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ gig: vi.fn(), state: vi.fn(), record: vi.fn(), confirm: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/services/quoteLinks', () => ({ getBalanceGig: mocks.gig, getQuoteLinkState: mocks.state }));
vi.mock('@/lib/services/quotes', () => ({ recordQuoteDeposit: mocks.record, gigFromAcceptedQuote: mocks.confirm }));

vi.setConfig({ testTimeout: 60_000 });

import { DepositReceivedSheet } from '../DepositReceivedSheet';
import { clearQuoteConfirmFailed, isQuoteConfirmFailed } from '@/lib/quoteConfirmFailures';

const quote = {
  id: '00000000-0000-4000-8000-000000000306', quoteNumber: 'Q-2026-0031', status: 'ACCEPTED', clientName: 'Emma Parker',
  currency: 'USD', total: 3600, depositRequired: true, depositPercentage: 30, eventDate: '2026-12-31',
} as any;
const gig = (over: Record<string, unknown> = {}) => ({
  data: { id: 'evt-1', status: 'tentative', currency: 'USD', event_date: '2026-12-31', fee: 3600, deposit_amount: null, deposit_paid: false, payment_status: 'pending', ...over },
  error: null,
});
const receivedOn = (iso: string) => ({
  data: { link: null, activity: [{ id: 'a1', kind: 'deposit_received', body: 'transfer', channel: null, version: 1, created_at: iso }] },
  error: null,
});

beforeEach(() => {
  mocks.gig.mockReset();
  mocks.state.mockReset();
  mocks.record.mockReset();
  mocks.confirm.mockReset();
  clearQuoteConfirmFailed(quote.id);
  mocks.state.mockResolvedValue({ data: { link: null, activity: [] }, error: null });
});
afterEach(cleanup);

describe('182 · the gig couldn’t be read', () => {
  it('says so with Try again, and offers nothing to mark', async () => {
    mocks.gig.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    expect(await screen.findByText('Couldn’t check the deposit')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Mark deposit received$/ })).toBeNull();
    expect(screen.queryByText(/The gig is created from the quote/)).toBeNull();
    expect(screen.queryByText('$1,080')).toBeNull();
    mocks.gig.mockResolvedValueOnce(gig({ deposit_paid: true, deposit_amount: 960, status: 'confirmed' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('$960')).toBeTruthy();
    expect(screen.queryByText('Couldn’t check the deposit')).toBeNull();
  });
});

describe('306 · a deposit already recorded opens as it is', () => {
  it('the title says "received" only when it is', async () => {
    mocks.gig.mockResolvedValue(gig());
    const { unmount } = render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('button', { name: /Mark deposit received$/ });
    expect(screen.queryByRole('heading', { name: 'Deposit received' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Deposit' })).toBeTruthy();
    unmount();
    mocks.gig.mockResolvedValue(gig({ deposit_paid: true, deposit_amount: 960, payment_status: 'partial' }));
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    expect(await screen.findByRole('heading', { name: 'Deposit received' })).toBeTruthy();
  });

  it('Received, its day and the amount, with Change', async () => {
    mocks.gig.mockResolvedValue(gig({ deposit_paid: true, deposit_amount: 960, status: 'confirmed', payment_status: 'partial' }));
    mocks.state.mockResolvedValue(receivedOn('2026-12-12T15:00:00.000Z'));
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    expect(await screen.findByText('$960')).toBeTruthy();
    expect(screen.queryByText('$1,080')).toBeNull();
    expect(await screen.findByText('Received · Dec 12')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const field = (await screen.findByRole('textbox')) as HTMLInputElement;
    expect(field.value).toBe('960');
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    fireEvent.change(field, { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith(quote.id, expect.objectContaining({ amount: 1000, received: true })));
  });
});

describe('142 · "confirmed" only when it is', () => {
  it('deposit recorded but the gig not confirmed: says so, with Try again that confirms it', async () => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Deposit recorded. The gig is not confirmed yet.');
    expect(screen.queryByText('Deposit recorded. The gig is confirmed.')).toBeNull();
    mocks.confirm.mockResolvedValueOnce({ data: { eventId: 'evt-1', created: false, confirmed: true }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith(quote.id));
    expect(await screen.findByText('Deposit recorded. The gig is confirmed.')).toBeTruthy();
    expect(screen.queryByText('Deposit recorded. The gig is not confirmed yet.')).toBeNull();
  });

  it('confirmed only when the server says so (confirmed === true)', async () => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Deposit recorded. The gig is not confirmed yet.');
    expect(screen.queryByText(/The gig is confirmed/)).toBeNull();
  });

  it('the server confirmed it: "The gig is confirmed."', async () => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    expect(await screen.findByText('Deposit recorded. The gig is confirmed.')).toBeTruthy();
  });

  it('before saving, the sheet never promises the gig will be confirmed', async () => {
    mocks.gig.mockResolvedValueOnce(gig());
    const { unmount } = render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('button', { name: /Mark deposit received$/ });
    expect(screen.queryByText(/confirmed/i)).toBeNull();
    unmount();
    mocks.gig.mockResolvedValueOnce({ data: null, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('button', { name: /Mark deposit received$/ });
    expect(screen.queryByText(/confirmed/i)).toBeNull();
  });
});

describe('Review H1 · a deposit that didn’t confirm the gig is remembered', () => {
  it('not confirmed: the quote is marked (red on the quote); Try again that works clears it', async () => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    await screen.findByRole('alert');
    expect(isQuoteConfirmFailed(quote.id)).toBe(true);
    mocks.confirm.mockResolvedValueOnce({ data: { eventId: 'evt-1', created: false, confirmed: true }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Deposit recorded. The gig is confirmed.');
    expect(isQuoteConfirmFailed(quote.id)).toBe(false);
  });
});

describe('Review L4 · Change keeps the way it arrived', () => {
  it('no method picker under Change, and the recorded method is sent as it was', async () => {
    mocks.gig.mockResolvedValue(gig({ deposit_paid: true, deposit_amount: 960, status: 'confirmed', payment_status: 'partial' }));
    mocks.state.mockResolvedValue({
      data: { link: null, activity: [{ id: 'a1', kind: 'deposit_received', body: 'cash', channel: null, version: 1, created_at: '2026-12-12T15:00:00.000Z' }] },
      error: null,
    });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByText('Received · Dec 12');
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    await screen.findByRole('textbox');
    expect(screen.queryByText('How it arrived')).toBeNull();
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: true, created: false }, error: null });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.record).toHaveBeenCalledWith(quote.id, expect.objectContaining({ amount: 1000, method: 'cash' })));
  });
});

describe('Round 2 · H-1 the server said the gig is not confirmed', () => {
  it('Try again returns confirmed:false: no "confirmed", no more Try again, Open gig instead', async () => {
    const onOpenGig = vi.fn();
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} onOpenGig={onOpenGig} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    await screen.findByRole('button', { name: 'Try again' });
    mocks.confirm.mockResolvedValueOnce({ data: { eventId: 'evt-1', created: false, confirmed: false }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    const open = await screen.findByRole('button', { name: 'Open gig' });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.queryByText('Deposit recorded. The gig is confirmed.')).toBeNull();
    expect(isQuoteConfirmFailed(quote.id)).toBe(true);
    fireEvent.click(open);
    expect(onOpenGig).toHaveBeenCalled();
  });
});

describe('Review 3 · M-B Open gig passes the id the sheet has', () => {
  const toOpenGig = async (onOpenGig?: () => void) => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} onOpenGig={onOpenGig as any} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    await screen.findByRole('button', { name: 'Try again' });
    mocks.confirm.mockResolvedValueOnce({ data: { eventId: 'evt-retry', created: true, confirmed: false }, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  };

  it('after a retry that made a new gig, Open gig opens that gig', async () => {
    const onOpenGig = vi.fn();
    await toOpenGig(onOpenGig);
    fireEvent.click(await screen.findByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith('evt-retry');
  });

  it('without a way to open it, the message does not point at a button', async () => {
    await toOpenGig();
    expect(await screen.findByText('Deposit recorded. The gig was not confirmed.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Open gig' })).toBeNull();
    expect(screen.queryByText(/open it to see why/)).toBeNull();
  });
});

describe('Round 2 · M-1 a played gig counts as confirmed', () => {
  it('a completed gig: recording the deposit is not "not confirmed yet"', async () => {
    mocks.gig.mockResolvedValue(gig({ status: 'completed' }));
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    expect(await screen.findByText('Deposit recorded. The gig is confirmed.')).toBeTruthy();
    expect(screen.queryByText('Deposit recorded. The gig is not confirmed yet.')).toBeNull();
    expect(isQuoteConfirmFailed(quote.id)).toBe(false);
  });
});

describe('Round 2 · L-1 a failed Try again says so', () => {
  it('the confirm fails: an error shows, and Try again stays', async () => {
    mocks.gig.mockResolvedValue(gig());
    mocks.record.mockResolvedValueOnce({ data: { eventId: 'evt-1', received: true, confirmed: false, created: false }, error: null });
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    fireEvent.click(await screen.findByRole('button', { name: /Mark deposit received$/ }));
    await screen.findByRole('button', { name: 'Try again' });
    mocks.confirm.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Could not confirm the gig. Try again.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('a deposit given back after the gig was cancelled (302)', () => {
  it('can be marked as not received; nothing else is offered on a cancelled gig', async () => {
    mocks.gig.mockResolvedValue(gig({ deposit_paid: true, deposit_amount: 900, status: 'cancelled', payment_status: 'partial' }));
    mocks.record.mockResolvedValue({ data: { eventId: 'evt-1', received: false, confirmed: false, created: false }, error: null });
    const onChanged = vi.fn();
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} onChanged={onChanged} />);
    expect(await screen.findByText('The gig is canceled. If you gave the deposit back, mark it as not received: it leaves your money received.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    expect(screen.queryByText('The gig is canceled: there is no deposit to record.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as not received' }));
    expect(await screen.findByText('Deposit marked as not received.')).toBeTruthy();
    expect(mocks.record).toHaveBeenCalledWith(quote.id, expect.objectContaining({ received: false, amount: null }));
    expect(onChanged).toHaveBeenCalledWith(expect.objectContaining({ received: false }));
    expect(screen.queryByRole('button', { name: /deposit received|not received/i })).toBeNull();
  });

  it('paid in full before it was cancelled: the balance comes first, the deposit alone would change nothing', async () => {
    mocks.gig.mockResolvedValue(gig({ deposit_paid: true, deposit_amount: 900, status: 'cancelled', payment_status: 'paid' }));
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    expect(await screen.findByText(/its balance is marked as paid. If you gave the money back, open Balance on the quote and tap Undo first/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as not received' })).toBeNull();
  });
});

describe('2.0 · what marking the deposit does is said before', () => {
  it('a gig still to confirm: "This also confirms the gig."', async () => {
    mocks.gig.mockResolvedValue(gig({ status: 'tentative' }));
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('button', { name: /Mark deposit received$/ });
    expect(screen.getByTestId('deposit-confirms').textContent).toBe('This also confirms the gig.');
  });

  it('a gig already confirmed: not said', async () => {
    mocks.gig.mockResolvedValue(gig({ status: 'confirmed' }));
    render(<DepositReceivedSheet open onClose={() => {}} quote={quote} />);
    await screen.findByRole('button', { name: /Mark deposit received$/ });
    expect(screen.queryByTestId('deposit-confirms')).toBeNull();
  });
});
