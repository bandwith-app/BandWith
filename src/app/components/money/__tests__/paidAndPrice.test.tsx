/**
 * 338 on screen. A price changed after "Paid" was never asked about: the new price counted as money in. And how
 * much was kept of a cancelled gig could not be said at all.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, cleanup, within } from '@testing-library/react';

const db = vi.hoisted(() => ({ row: {} as Record<string, unknown>, writes: [] as Record<string, unknown>[], deposit: null as number | null }));
const language = vi.hoisted(() => ({ of: vi.fn() }));
vi.mock('@/lib/services/clientLanguage', () => ({ clientLanguage: language.of }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    // 338: the payment changes, and an admin's answer starts again.
    rpc: vi.fn(async (_: string, args?: { p_save?: { payment_status?: string } }) => {
      if (args?.p_save) db.row = { ...db.row, payment_status: args.p_save.payment_status, paid_amount: args.p_save.payment_status === 'paid' ? db.row.fee : null, paid_later_amount: null, kept_amount: null };
      return { data: 1, error: null };
    }),
    from: (name: string) =>
      name === 'quote_links'
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { deposit_received_amount: db.deposit }, error: null }) }) }) }
        : { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { quote_id: 'q1' }, error: null }) }) }), update: (v: Record<string, unknown>) => {
            db.writes.push(v);
            const q = { eq: () => q, select: async () => ({ data: [{ id: 'e1' }], error: null }), then: (ok: (r: unknown) => unknown) => Promise.resolve({ data: [{ id: 'e1' }], error: null }).then(ok) };
            return q;
          } },
  },
}));
const yes = vi.hoisted(() => ({ quote: null as unknown, version: vi.fn() }));
vi.mock('@/app/components/event/QuoteSections', () => ({ fetchLinkedQuote: async () => yes.quote }));
vi.mock('@/lib/services/acceptedVersion', () => ({ readAcceptedVersion: yes.version }));
vi.mock('@/lib/services/eventPrivate', () => ({ getEventPrivate: async () => ({ data: [{ event_id: 'e1', private: db.row }], error: null }) }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: (...a: unknown[]) => toast(...a) }));
vi.setConfig({ testTimeout: 60_000 });

import { PaidPriceHost } from '../PaidPriceSheet';
import { KeptMoney } from '../KeptMoney';
import { setGigPaid } from '@/lib/services/gigPayment';
import { ClientsOweCard } from '../MoneyOverviewCards';
import { RemindClientSheet } from '../RemindClientSheet';
import { tellPriceSaved } from '@/lib/paidAmount';
import { setActiveCurrency } from '@/lib/currency';
import type { OwingClient } from '@/lib/moneyOverview';

const money = (n: number) => `$${n}`;
/** What goes with an answer: the price it was given at. */
const at = (price: number) => ({ internal_notes: `Payment answered at the price of: ${price}` });
beforeEach(() => {
  setActiveCurrency('USD', 'band-1', true);
  localStorage.clear();
  db.writes.length = 0;
  db.deposit = null;
  toast.mockClear();
});
afterEach(cleanup);

const saved = async (row: Record<string, unknown>) => {
  db.row = { payment_status: 'paid', deposit_paid: false, paid_later_amount: null, paid_later_on: null, kept_amount: null, ...row };
  await act(async () => tellPriceSaved('e1'));
};

describe('the price of a paid gig is saved', () => {
  const host = () => render(<PaidPriceHost gigOf={() => ({ title: 'Friday late set', currency: null })} />);

  it('raised: is the rest still to collect; "Yes" changes no money, and it is asked once, on any device', async () => {
    host();
    await saved({ fee: 700, paid_amount: 600 });
    const ask = await screen.findByRole('dialog', { name: '$600 was paid. Is the other $100 still to collect?' });
    expect(ask.textContent).toContain('Friday late set');
    fireEvent.click(within(ask).getByRole('button', { name: 'Yes, still to collect' }));
    await vi.waitFor(() => expect(db.writes).toEqual([at(700)]));
    localStorage.clear();
    await saved({ fee: 700, paid_amount: 600, ...at(700) });
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Another price is another question.
    await saved({ fee: 800, paid_amount: 600 });
    expect(await screen.findByRole('dialog', { name: '$600 was paid. Is the other $200 still to collect?' })).toBeTruthy();
  });

  it('raised, "No, it’s all paid": the whole price is on record, with an Undo', async () => {
    host();
    await saved({ fee: 700, paid_amount: 600 });
    fireEvent.click(await screen.findByRole('button', { name: 'No, it’s all paid' }));
    await vi.waitFor(() => expect(db.writes).toEqual([{ paid_amount: 700, kept_amount: null, ...at(700) }]));
    await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('Saved', 'success', expect.objectContaining({ label: 'Undo' })));
  });

  it('lowered (a price typed wrong): how much did the client pay, nothing chosen, any amount', async () => {
    host();
    await saved({ fee: 600, paid_amount: 6000 });
    const ask = await screen.findByRole('dialog', { name: 'How much did the client pay?' });
    expect(ask.textContent).toContain('$6,000 was marked as paid, the price is now $600.');
    expect(within(ask).queryByRole('radio', { checked: true })).toBeNull();
    const save = within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(within(ask).getByRole('radio', { name: /Another amount/ }));
    fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '450' } });
    fireEvent.click(save);
    await vi.waitFor(() => expect(db.writes).toEqual([{ paid_amount: 450, kept_amount: null, ...at(600) }]));
  });

  it('lowered under a deposit received, the gig not paid yet: the same question, up to what came in', async () => {
    host();
    db.deposit = 300;
    await saved({ payment_status: 'partial', fee: 200, paid_amount: null, deposit_paid: true, deposit_amount: 60 });
    const ask = await screen.findByRole('dialog', { name: 'How much did the client pay?' });
    expect(ask.textContent).toContain('$300 was marked as paid, the price is now $200.');
    const save = within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement;
    fireEvent.click(within(ask).getByRole('radio', { name: /Another amount/ }));
    fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '350' } });
    expect(save.disabled).toBe(true);
    fireEvent.click(within(ask).getByRole('radio', { name: /What was marked as paid/ }));
    fireEvent.click(save);
    await vi.waitFor(() => expect(db.writes).toEqual([{ kept_amount: 300, ...at(200) }]));
  });

  it('marked paid once that is answered: the answer stays, it isn’t asked again', async () => {
    db.row = { payment_status: 'partial', deposit_paid: true, deposit_amount: 300, fee: 200, paid_amount: null, paid_later_amount: null, paid_later_on: null, kept_amount: 300 };
    expect((await setGigPaid('e1', true)).error).toBeNull();
    // 338 starts the answer again when a gig is marked paid: written again.
    expect(db.writes).toEqual([{ paid_amount: 300, kept_amount: 300 }]);
    // $150 of it was the client's payment, and the other $50 has come: paid at the price.
    db.writes.length = 0;
    db.row = { ...db.row, payment_status: 'partial', paid_amount: null, kept_amount: 150 };
    await setGigPaid('e1', true);
    expect(db.writes).toEqual([{ paid_amount: 200, kept_amount: 200, paid_later_amount: 50 }]);
  });

  it('answered, and then the price goes under that answer: it is asked again, and the answer stays until another one is saved', async () => {
    host();
    db.deposit = 800;
    const row = { deposit_paid: true, deposit_amount: 800 };
    // $800 in, the price $500, "the client paid $500", marked paid; then the price is $400.
    await saved({ ...row, fee: 400, paid_amount: 500, kept_amount: 500 });
    let ask = await screen.findByRole('dialog', { name: 'How much did the client pay?' });
    expect(ask.textContent).toContain('The client had paid $500, the price is now $400.');
    expect(within(ask).getByRole('radio', { name: /The answer you have now/ })).toBeTruthy();
    fireEvent.click(within(ask).getByRole('button', { name: 'Close sheet' }));
    // Not marked paid yet: the same, and it can be put right up to the whole deposit.
    await saved({ ...row, payment_status: 'partial', fee: 300, paid_amount: null, kept_amount: 600 });
    ask = await screen.findByRole('dialog', { name: 'How much did the client pay?' });
    expect(ask.textContent).toContain('The client had paid $600, the price is now $300.');
    fireEvent.click(within(ask).getByRole('radio', { name: /Another amount/ }));
    fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '801' } });
    expect((within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    expect(db.writes).toEqual([]);
    fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '700' } });
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(db.writes).toEqual([{ kept_amount: 700, ...at(300) }]));
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    // Answered at $300: the same price saved again, or a higher one, asks nothing.
    for (const fee of [300, 400]) await saved({ ...row, payment_status: 'partial', fee, paid_amount: null, kept_amount: 700 });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(db.writes).toHaveLength(1);
  });

  it('an answer the price doesn’t go under is not asked about: the price at it or over it, a gig called off', async () => {
    host();
    db.deposit = 800;
    const row = { deposit_paid: true, deposit_amount: 800 };
    await saved({ ...row, fee: 500, paid_amount: 500, kept_amount: 500 });
    await saved({ ...row, payment_status: 'partial', fee: 900, paid_amount: null, kept_amount: 500 });
    cleanup();
    render(<PaidPriceHost gigOf={() => ({ status: 'cancelled' })} />);
    await saved({ ...row, fee: 400, paid_amount: 500, kept_amount: 500 });
    expect(db.writes).toEqual([]);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('nothing is asked when it is settled, not paid, or on a database before 338', async () => {
    host();
    for (const row of [{ fee: 600, paid_amount: 600 }, { fee: 700, paid_amount: null, payment_status: 'pending' }, { fee: 700, paid_amount: undefined }]) await saved(row);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('how much was kept of a cancelled gig', () => {
  it('not answered until the admin says it, and nothing is chosen for them', async () => {
    const onChanged = vi.fn();
    render(<KeptMoney eventId="e1" client={{ fee: 600, paymentStatus: 'paid', cancelled: true, paidAmount: 600, keptAmount: null }} money={money} onChanged={onChanged} />);
    expect(screen.getByTestId('kept-money').textContent).toContain('The client had paid $600. How much did you keep? Not answered yet.');
    fireEvent.click(screen.getByRole('button', { name: 'Say how much' }));
    const ask = screen.getByRole('dialog', { name: 'How much did you keep?' });
    expect((within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    // More than there was is refused before it is sent.
    fireEvent.click(within(ask).getByRole('radio', { name: /Another amount/ }));
    fireEvent.change(within(ask).getByLabelText('Amount'), { target: { value: '700' } });
    expect((within(ask).getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(ask).getByRole('radio', { name: /A quarter of it/ }));
    fireEvent.click(within(ask).getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(db.writes).toEqual([{ kept_amount: 150 }]));
    await vi.waitFor(() => expect(onChanged).toHaveBeenCalled());
  });

  it('answered: it says how much, and only a deposit counts what the quote recorded as received', async () => {
    db.deposit = 300;
    const only = { fee: 600, paymentStatus: 'partial', cancelled: true, paidAmount: null, deposit: 200 };
    const { rerender } = render(<KeptMoney eventId="e1" client={{ ...only, keptAmount: 300 }} quoteId="q1" money={money} />);
    expect(await screen.findByText(/The client had paid \$300\./)).toBeTruthy();
    expect(screen.getByText('You kept $300.')).toBeTruthy();
    rerender(<KeptMoney eventId="e1" client={{ ...only, keptAmount: 0 }} quoteId="q1" money={money} />);
    expect(screen.getByText('You kept nothing.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy();
  });
});

const owes = (o: Partial<OwingClient> = {}): OwingClient => ({
  eventId: 'e1', currency: null, quoteId: 'q1', client: 'Harbor Room', title: 'Friday late set', gigDate: '2026-11-14', due: 100, dueDate: null, since: '2026-11-14', state: 'collect', late: false, daysLate: 0, asked: false, invoice: null, rest: true, ...o,
} as OwingClient);

describe('Money', () => {
  it('what is left of a raised price: a reminder, and Mark as paid records only the rest, also with a quote', async () => {
    db.row = { fee: 700, payment_status: 'paid', paid_amount: 600, paid_later_amount: null, paid_later_on: null, kept_amount: null };
    render(<ClientsOweCard owing={[owes()]} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Remind: Harbor Room' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid: Harbor Room' }));
    await vi.waitFor(() => expect(db.writes).toEqual([{ paid_amount: 700, paid_later_amount: 100, kept_amount: null }]));
  });

  it('a gig not settled is said, and opens', () => {
    const onOpenEvent = vi.fn();
    render(<ClientsOweCard owing={[]} unsettled={[{ eventId: 'e1', title: 'Friday late set', client: null, currency: null, paid: 6000, price: 600 }]} bandId="band-1" bandName="Velvet Static" onChanged={vi.fn()} onOpenEvent={onOpenEvent} />);
    const list = screen.getByTestId('money-unsettled');
    expect(list.textContent).toBe('Not settledFriday late set$6,000 was marked as paid, the price is now $600.');
    fireEvent.click(within(list).getByRole('button'));
    expect(onOpenEvent).toHaveBeenCalledWith('e1');
  });
});

describe('a reminder written before a payment', () => {
  const sheet = (due: number) => render(<RemindClientSheet open onClose={vi.fn()} client={owes({ quoteId: null, rest: false, due })} bandId="band-1" bandName="Velvet Static" />);
  const message = () => (screen.getByLabelText('Message') as HTMLTextAreaElement).value;
  const ready = () => screen.findByLabelText('Message');

  it('has the amount of now, keeps the person’s words, and says it changed', async () => {
    sheet(600);
    await ready();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hi! $600 is still open. Coffee on me next time.' } });
    cleanup();
    sheet(350);
    await ready();
    expect(message()).toBe('Hi! $350 is still open. Coffee on me next time.');
    expect(screen.getByTestId('remind-news').textContent).toContain('$350 still open');
  });

  it('one the person never touched is written again, with nothing to say', async () => {
    sheet(600);
    await ready();
    cleanup();
    sheet(350);
    await ready();
    expect(message()).toContain('$350 is still open');
    expect(screen.queryByTestId('remind-news')).toBeNull();
  });
});

describe('a reminder is in the client’s language', () => {
  const sheet = (over = {}) => render(<RemindClientSheet open onClose={vi.fn()} client={owes({ quoteId: null, rest: false, due: 600, ...over })} bandId="band-1" bandName="Velvet Static" />);
  const message = async () => ((await screen.findByLabelText('Message')) as HTMLTextAreaElement).value;
  beforeEach(() => {
    localStorage.clear();
    language.of.mockReset().mockResolvedValue(null);
  });

  it('known (their quote, or the last one sent): the words are in it, and nothing is asked', async () => {
    language.of.mockResolvedValue('es');
    sheet({ quoteId: 'q1' });
    expect(await message()).toContain('te recordamos que quedan pendientes');
    expect(language.of).toHaveBeenCalledWith(expect.objectContaining({ quoteId: 'q1', bandId: 'band-1' }));
    expect(screen.queryByTestId('remind-language')).toBeNull();
  });

  it('not known: it says to check it; picked once, it is remembered and the words follow', async () => {
    sheet();
    expect(await message()).toContain('a reminder that');
    expect(screen.getByTestId('remind-language').textContent).toContain('Check the language');
    fireEvent.click(screen.getByRole('button', { name: 'IT Italiano' }));
    await vi.waitFor(async () => expect(await message()).toContain('ti ricordiamo'));
    expect(screen.queryByTestId('remind-language')).toBeNull();
    expect(Object.values(JSON.parse(localStorage.getItem('bw-doc-lang-v1') || '{}'))).toEqual(['it']);
  });

  it('the person’s own words are never rewritten by another language: offered', async () => {
    sheet();
    await message();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'See you Friday, and $600 is open.' } });
    fireEvent.click(screen.getByRole('button', { name: 'FR Français' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Write it again in Français' }));
    expect(await message()).toContain('un petit rappel');
  });
});

describe('Remind: what the client accepted is said first', () => {
  const client = { eventId: 'e1', title: 'Harbor wedding', client: 'Emma Carter', due: 100, currency: null, gigDate: '2026-11-28', state: 'overdue', asked: false, quoteId: 'q1', rest: true } as unknown as OwingClient;
  const sheet = () => render(<RemindClientSheet open onClose={vi.fn()} client={client} bandId="band-1" bandName="Velvet Static" />);
  const share = async () => (await screen.findByRole('button', { name: 'Share or copy' })) as HTMLButtonElement;
  beforeEach(() => {
    language.of.mockReset().mockResolvedValue('en');
    db.row = { fee: 700, paid_amount: 600, payment_status: 'paid', client_email: '', client_phone: '' };
    yes.quote = { id: 'q1', status: 'ACCEPTED', total: 700, currency: 'USD' };
    yes.version.mockReset().mockResolvedValue({ snapshot: { total: 600, currency: 'USD' }, lang: 'en' });
  });

  it('they accepted $600 and the price is $700: said, and nothing leaves before it is read', async () => {
    let done = (_: unknown) => {};
    yes.version.mockReturnValue(new Promise((r) => (done = r)));
    sheet();
    expect((await share()).disabled).toBe(true);
    await act(async () => done({ snapshot: { total: 600, currency: 'USD' }, lang: 'en' }));
    expect((await screen.findByTestId('remind-accepted')).textContent).toBe('The client accepted $600. The gig’s price is now $700.');
    expect((await share()).disabled).toBe(false);
  });

  it('the same amount: nothing more to read', async () => {
    db.row = { ...db.row, fee: 600 };
    sheet();
    await vi.waitFor(async () => expect((await share()).disabled).toBe(false));
    expect(screen.queryByTestId('remind-accepted')).toBeNull();
  });

  it('the same number in another currency is not the same amount', async () => {
    db.row = { ...db.row, fee: 600 };
    yes.version.mockResolvedValue({ snapshot: { total: 600, currency: 'EUR' }, lang: 'en' });
    sheet();
    expect((await screen.findByTestId('remind-accepted')).textContent).toBe('The client accepted €600. The gig’s price is now $600.');
  });

  it('it can’t be read: it says so, with Try again', async () => {
    yes.version.mockRejectedValueOnce(new Error('offline'));
    sheet();
    expect(await screen.findByText('Couldn’t check what the client accepted. Check the amount before you send it.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('remind-accepted')).toBeTruthy();
  });
});
