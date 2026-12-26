/**
 * Review 4 M2: "Clients who owe" opens the balance sheet; the sheet's deposit-step "Open gig"
 * closes it and opens that gig. The sheet is a stand-in.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/app/components/event/QuoteSections', async (orig) => ({
  ...(await orig<typeof import('@/app/components/event/QuoteSections')>()),
  fetchLinkedQuote: async () => ({ id: 'q-1', status: 'ACCEPTED' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: ({ onOpenGig }: { onOpenGig?: (id: string) => void }) => (
    <div role="dialog" aria-label="Ask for the balance">
      <span data-testid="has-open-gig">{onOpenGig ? 'yes' : 'no'}</span>
      <button type="button" onClick={() => onOpenGig?.('evt-new')}>deposit step: open gig</button>
    </div>
  ),
}));
const contact = vi.hoisted(() => ({ row: {} as Record<string, unknown> }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: async () => ({ data: [{ event_id: 'evt-2', private: contact.row }], error: null }) }));
const opened = vi.hoisted(() => vi.fn());
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: opened }));
vi.setConfig({ testTimeout: 60_000 });

const paid = vi.hoisted(() => ({ set: vi.fn(), toast: vi.fn() }));
const setPaid = async (id: string, on: boolean): Promise<{ error: unknown; undo?: () => Promise<{ error: unknown }> }> => ({ error: null, undo: () => paid.set(id, !on) });
paid.set.mockImplementation(setPaid);
vi.mock('@/lib/services/gigPayment', async (orig) => ({ ...(await orig<typeof import('@/lib/services/gigPayment')>()), setGigPaid: paid.set }));
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => paid.toast(...a) }));

import { ClientsOweCard } from '../MoneyOverviewCards';

const owing = [{
  eventId: 'evt-1', currency: null, quoteId: 'q-1', client: 'Jordan Lee', title: 'Rooftop wedding', gigDate: '2027-06-12',
  due: 2100, dueDate: null, since: '2027-06-12', state: 'notYet', late: false, daysLate: 0, asked: false, invoice: null,
}] as any;

afterEach(cleanup);

describe('ClientsOweCard: the balance sheet opens a gig', () => {
  it('Open gig closes the sheet and opens that gig', async () => {
    const onOpenEvent = vi.fn();
    render(<ClientsOweCard owing={owing} bandId="band-1" bandName="The Night Shift" onChanged={vi.fn()} onOpenEvent={onOpenEvent} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    fireEvent.click(await screen.findByRole('button', { name: 'deposit step: open gig' }));
    expect(onOpenEvent).toHaveBeenCalledWith('evt-new');
    expect(screen.queryByRole('dialog', { name: 'Ask for the balance' })).toBeNull();
  });

  it('with no way to open a gig, the sheet gets no Open gig (no message pointing at a missing button)', async () => {
    render(<ClientsOweCard owing={owing} bandId="band-1" bandName="The Night Shift" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    expect((await screen.findByTestId('has-open-gig')).textContent).toBe('no');
  });
});

// Owner's review of 2.0: the late client had no action, and the one not due yet had the filled button.
describe('a late client with no quote can be reminded, and stands out', () => {
  const late = { eventId: 'evt-2', currency: null, quoteId: null, client: 'Alex Rivera', title: 'Private party', gigDate: '2026-10-28', due: 1500, dueDate: '2026-10-28', since: '2026-10-28', state: 'late', late: true, daysLate: 19, asked: false, invoice: null };
  const list = [late, ...owing] as any;
  afterEach(() => localStorage.clear());

  it('has the first action, the filled one', () => {
    render(<ClientsOweCard owing={list} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Remind: Alex Rivera' }).className).toContain('bg-accent');
    expect(screen.getByRole('button', { name: 'Ask for the balance: Jordan Lee' }).className).not.toContain('bg-accent');
  });

  it('writes the message for the client’s own email or phone, and says nothing is recorded', async () => {
    contact.row = { client_email: 'alex@example.com', client_phone: '+1 212 555 0142' };
    render(<ClientsOweCard owing={list} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Alex Rivera' }));
    expect(((await screen.findByLabelText('Message')) as HTMLTextAreaElement).value).toMatch(/Alex Rivera.*1,500.*Private party.*October 28.*Velvet Static/);
    fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
    expect(opened.mock.calls[0][0]).toMatch(/^mailto:alex%40example\.com\?subject=/);
    fireEvent.click(screen.getByRole('button', { name: 'WhatsApp' }));
    expect(opened.mock.calls[1][0]).toMatch(/^https:\/\/wa\.me\/12125550142\?text=/);
    expect(screen.getByText(/BandWith does not record that you did/)).toBeTruthy();
  });

  it('with no email or phone says so, and how to go on', async () => {
    contact.row = {};
    render(<ClientsOweCard owing={list} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Alex Rivera' }));
    expect(await screen.findByText(/no email or phone yet/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Share or copy' })).toBeTruthy();
  });

  it('keeps the message typed when the sheet is closed', async () => {
    render(<ClientsOweCard owing={list} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Alex Rivera' }));
    fireEvent.change(await screen.findByLabelText('Message'), { target: { value: 'Hi Alex, quick one' } });
    cleanup();
    render(<ClientsOweCard owing={list} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Alex Rivera' }));
    expect(((await screen.findByLabelText('Message')) as HTMLTextAreaElement).value).toBe('Hi Alex, quick one');
  });
});

// Dec 26: a bar gig, a fee and no quote. Nothing in the app could say the client had paid.
describe('a gig with no quote: the money still to collect, and Mark as paid', () => {
  const bar = { eventId: 'evt-3', currency: null, quoteId: null, client: 'The Rusty Anchor', title: 'Friday late set', gigDate: '2026-11-14', due: 600, dueDate: null, since: '2026-11-14', state: 'collect', late: false, daysLate: 0, asked: false, invoice: null };
  const show = (onChanged = vi.fn()) => {
    render(<ClientsOweCard owing={[bar] as any} bandId="band-1" bandName="Velvet Static" onChanged={onChanged} onOpenEvent={vi.fn()} />);
    return onChanged;
  };

  it('says it is still to collect, never late, and can be reminded', () => {
    show();
    const row = screen.getByTestId('money-owing-row');
    expect(row.textContent).toContain('Still to collect');
    expect(row.textContent).not.toMatch(/\d+ days? late/i);
    expect(screen.getByRole('button', { name: 'Remind: The Rusty Anchor' })).toBeTruthy();
  });

  it('Mark as paid records it, and the toast takes it back', async () => {
    const onChanged = show();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid: The Rusty Anchor' }));
    await vi.waitFor(() => expect(paid.set).toHaveBeenCalledWith('evt-3', true));
    await vi.waitFor(() => expect(paid.toast).toHaveBeenCalledWith('Balance marked as received', 'success', expect.objectContaining({ label: 'Undo' })));
    expect(onChanged).toHaveBeenCalled();
    await paid.toast.mock.calls[0][2].onClick();
    expect(paid.set).toHaveBeenLastCalledWith('evt-3', false);
  });

  it('not saved: it says so and nothing changes', async () => {
    paid.set.mockResolvedValueOnce({ error: new Error('no') });
    paid.toast.mockClear();
    const onChanged = show();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid: The Rusty Anchor' }));
    await vi.waitFor(() => expect(paid.toast).toHaveBeenCalledWith('Could not save. Try again.', 'error'));
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('the reminder has it too: no more “mark it on the gig” with nothing to mark', async () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Remind: The Rusty Anchor' }));
    const sheet = await screen.findByTestId('remind-client');
    expect(sheet.textContent).not.toContain('mark it on the gig');
    paid.set.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid' }));
    await vi.waitFor(() => expect(paid.set).toHaveBeenCalledWith('evt-3', true));
  });
});
