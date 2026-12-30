/**
 * Audit of 383f15b:
 * - i18n #3: "1.250,00" under Other payments was read as NaN, i.e. 0, and
 *   the client was asked the whole total. It now counts as 1,250, and text
 *   that is no amount stops the request.
 * - money #8: Preview published the trial balance on the client's page.
 *   It now keeps a draft with its own key and publishes nothing.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  publish: vi.fn(),
  preview: vi.fn(),
  markSent: vi.fn(),
  email: vi.fn(),
  undo: vi.fn(),
  open: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })), from: vi.fn(), functions: { invoke: vi.fn() } } }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: mocks.open }));
vi.mock('@/lib/services/pricing', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/pricing')>()),
  getBandPricing: vi.fn(async () => ({ currency: 'EUR', stripe_payment_link: '', bank_account_holder: '', bank_iban: '' })),
}));
const link = {
  quote_id: 'q-1', token: 'a'.repeat(64), lang: 'de', status: 'accepted', version: 1, version_at: null, pdf_url: null, pdf_version: null,
  sent_at: '2027-04-01T10:00:00Z', first_viewed_at: null, responded_at: null, accepted_name: 'Jordan Lee', accepted_version: 1,
  decline_reason: null, revoked_at: null, balance: null, balance_version: 0, balance_at: null, balance_sent_at: null, balance_paid_at: null,
};
const accepted = vi.hoisted(() => ({ apart: [] as unknown[], read: null as null | (() => Promise<void>), gig: {} as Record<string, unknown>, rest: [] as string[], link: {} as Record<string, unknown> }));
vi.mock('@/lib/services/gigPayment', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/gigPayment')>()),
  setRestPaid: async (id: string) => {
    accepted.rest.push(id);
    accepted.gig = { ...accepted.gig, paid_amount: accepted.gig.fee };
    return { error: null, undo: null };
  },
}));
vi.mock('@/lib/services/acceptedVersion', () => ({ acceptedView: async () => {
    await accepted.read?.();
    return { patch: {}, apart: accepted.apart };
  } }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  // As the server: after a publish the link carries its token and balance version (Codex r9 #6 checks them).
  getQuoteLinkState: vi.fn(async () => {
    const last = mocks.publish.mock.results[mocks.publish.mock.results.length - 1];
    const pub = last ? (await last.value)?.data : null;
    return { data: { link: pub ? { ...link, ...accepted.link, token: pub.token, balance_version: pub.balance_version } : { ...link, ...accepted.link }, activity: [] }, error: null };
  }),
  getBalanceGig: vi.fn(async () => ({
    data: { id: 'evt-1', status: 'confirmed', currency: 'EUR', event_date: '2099-06-12', fee: 3000, deposit_amount: null, deposit_paid: false, payment_status: 'pending', ...accepted.gig },
    error: null,
  })),
  publishQuoteBalance: mocks.publish,
  previewQuoteBalance: mocks.preview,
  markQuoteBalanceSent: mocks.markSent,
  markQuoteBalancePaid: async (_id: string, paid: boolean) => ((accepted.gig = { ...accepted.gig, payment_status: paid ? 'paid' : 'pending' }), { data: { paid, event_id: 'evt-1' }, error: null }),
  sendQuoteBalanceEmail: mocks.email,
  undoQuoteBalanceSend: mocks.undo,
}));

// Rendering the whole sheet is slow on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

import { setLocalePref } from '@/lib/i18n';
import { BalanceRequestSheet } from '../BalanceRequestSheet';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';

const quote = {
  id: 'q-1', quoteNumber: 'Q-2027-0007', status: 'ACCEPTED', clientName: 'Jordan Lee', clientEmail: 'jordan@brooklynevents.example',
  currency: 'EUR', total: 3000, subtotal: 3000, baseFee: 3000, depositRequired: false, eventDate: '2099-06-12', eventName: 'Rooftop wedding',
  musicians: [], customItems: [],
} as any;

beforeEach(() => {
  for (const m of Object.values(mocks)) m.mockReset();
  mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 1, changed: true }, error: null });
  mocks.preview.mockResolvedValue({ data: 'b'.repeat(64), error: null });
  mocks.markSent.mockResolvedValue({ data: 'balance_requested', error: null, pending: true });
  mocks.email.mockResolvedValue({ ok: true });
  mocks.undo.mockResolvedValue({ data: true, error: null });
  Object.assign(accepted, { apart: [], read: null, gig: {}, rest: [], link: {} });
});
afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

const otherField = async () => {
  const fields = await screen.findAllByRole('textbox');
  return fields[0];
};

describe('BalanceRequestSheet: other payments and preview', () => {
  it('a zero too many in the other payments: the field says so, nothing is sent nor marked as paid', async () => {
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const paid = () => screen.getAllByRole('button').filter((b) => /mark as paid|send by email/i.test(b.getAttribute('aria-label') || b.textContent || ''));
    fireEvent.change(await otherField(), { target: { value: '500' } });
    await waitFor(() => expect(paid().some((b) => !b.hasAttribute('disabled'))).toBe(true));
    fireEvent.change(await otherField(), { target: { value: '30000' } });
    expect(await screen.findByText('That’s far more than the price. Check the amount.')).toBeTruthy();
    expect(paid().length).toBeGreaterThan(0);
    expect(paid().every((b) => b.hasAttribute('disabled'))).toBe(true);
  });

  it('a yes to another price after it was asked: starts from what they paid, as a first request', async () => {
    accepted.link = { balance_sent: { v: 1, currency: 'EUR', total: 3000, received: [], other: 500, amount: 2500, amountLabel: '', dueDate: null }, balance_sent_at: null };
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    await waitFor(async () => expect((await otherField() as HTMLInputElement).value).toBe('500'));
    expect(screen.queryByText('Asked')).toBeNull();
    fireEvent.click(await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    }));
    await waitFor(() => expect(mocks.publish).toHaveBeenCalled());
    const now = mocks.publish.mock.calls[0][1];
    expect(now).toMatchObject({ other: 500, amount: now.total - 500 });
    expect(mocks.markSent.mock.calls[0][1]).toBe('sent');
  });
  // 4-V, V1: the server moves the balance's day with the gig; the sheet reads it as what it is.
  it.each([
    ['the gig’s day', '2099-06-12', 'On the gig day'],
    ['7 days after it', '2099-06-19', '7 days after'],
    ['14 days after it', '2099-06-26', '14 days after'],
    ['a day picked by hand', '2099-06-05', 'Pick a date'],
  ])('asked by %s: that is what is picked', async (_n, dueDate, name) => {
    const b = { v: 1, currency: 'EUR', total: 3000, received: [], other: 0, amount: 3000, amountLabel: '', dueDate, cash: 'Cash' };
    accepted.link = { balance: b, balance_sent: b, balance_sent_at: '2099-01-02T15:00:00Z', balance_version: 1 };
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const group = await screen.findByRole('group', { name: 'Due date' });
    const on = [...group.querySelectorAll('button')].filter((x) => x.getAttribute('aria-pressed') === 'true' || x.getAttribute('aria-checked') === 'true');
    expect(on.map((x) => x.textContent)).toEqual([name]);
  });
  // 4-V: "dieselbe Angebotsseite auf English".
  it.each([['en', 'in German'], ['de', 'auf Deutsch'], ['it', 'in tedesco'], ['es', 'en alemán'], ['fr', 'en allemand'], ['pt', 'em alemão']] as const)('names the client’s language in the reader’s own (%s)', async (locale, words) => {
    await act(() => setLocalePref(locale));
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect(await screen.findByText((s) => s.includes('BandWith') && s.includes(words))).toBeTruthy();
  });
  it('counts 1.250,00 typed in German as 1,250 already paid', async () => {
    await act(() => setLocalePref('de'));
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '1.250,00' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => x.closest('[data-bw-sheet-footer], footer') || /e-mail|email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b).toBeTruthy();
      return b!;
    });
    fireEvent.click(send);
    await waitFor(() => expect(mocks.publish).toHaveBeenCalled());
    const sent = mocks.publish.mock.calls[0][1];
    // The agreed total (VAT included) less the 1,250 already paid.
    expect(sent.other).toBe(1250);
    expect(sent.amount).toBe(sent.total - 1250);
    expect(sent.amount).toBeLessThan(sent.total);
  });

  it('does not ask for the balance while Other payments is not an amount', async () => {
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '1,2,5' } });
    expect(await screen.findByText(/Enter an amount/)).toBeTruthy();
    const send = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
    expect(send?.hasAttribute('disabled')).toBe(true);
  });

  it('a price changed after the client’s yes is said before the balance goes, with the way to ask them', async () => {
    accepted.apart = [{ fact: 'price', client: '€2,000', quote: '€3,000' }];
    const ask = vi.fn();
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" onAskClient={ask} />);
    expect(await screen.findByText('The client accepted €2,000. This balance is worked out from €3,000.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ask the client about the change' }));
    expect(ask).toHaveBeenCalled();
    accepted.apart = [];
  });

  it('Send waits for what the client accepted', async () => {
    let done = () => {};
    accepted.read = () => new Promise((r) => (done = r));
    accepted.apart = [{ fact: 'price', client: '€2,000', quote: '€3,000' }];
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const send = (await screen.findByRole('button', { name: 'Send by email' })) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    await act(async () => done());
    expect(await screen.findByText(/^The client accepted €2,000/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Send by email' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('what they accepted can’t be read: said, with Try again', async () => {
    accepted.read = () => Promise.reject(new Error('offline'));
    accepted.apart = [{ fact: 'price', client: '€2,000', quote: '€3,000' }];
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect(await screen.findByText('Couldn’t check what the client accepted. Check the amount before you send it.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Send by email' }) as HTMLButtonElement).disabled).toBe(false);
    accepted.read = null;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText(/^The client accepted €2,000/)).toBeTruthy();
    expect(screen.queryByText(/Couldn’t check/)).toBeNull();
  });

  // F13 (the walk, Dec 27): "Paid $0", agreed $3,500, deposit −$500, and no line for the rest.
  it('paid: the lines add up to the total, the last payment too', async () => {
    accepted.gig = { payment_status: 'paid', fee: 3630, paid_amount: 3630, deposit_paid: true, deposit_amount: 500 };
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const line = (await screen.findByText('Balance received')).closest('div')!;
    const lines = line.closest('dl')!;
    const amounts = [...lines.querySelectorAll('dd')].map((d) => Number(d.textContent!.replace(/[^\d.−-]/g, '').replace('−', '-')));
    expect(amounts[0]).toBeGreaterThan(0);
    expect(amounts.reduce((a, b) => a + b, 0)).toBe(0);
    expect(amounts).toHaveLength(3);
  });

  it('price raised after it was paid: the rest, and the way to mark it', async () => {
    accepted.gig = { payment_status: 'paid', fee: 700, paid_amount: 600, paid_later_amount: null, kept_amount: null };
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    const gap = await screen.findByTestId('balance-gap');
    expect(gap.textContent).toContain('Still to collect');
    expect(gap.textContent).toMatch(/€100/);
    expect(gap.textContent).toMatch(/€600(.00)? was marked as paid, the price is now €700/);
    expect(screen.queryByText('Paid')).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Use the/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as paid: Mark the rest as paid' }));
    await waitFor(() => expect(screen.queryByTestId('balance-gap')).toBeNull());
    expect(accepted.rest).toEqual(['evt-1']);
    expect(screen.getByText('Paid')).toBeTruthy();
  });

  it('price lowered after it was paid: not settled, and it asks how much was paid', async () => {
    accepted.gig = { payment_status: 'paid', fee: 600, paid_amount: 6000, paid_later_amount: null, kept_amount: null };
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    expect((await screen.findByTestId('balance-gap')).textContent).toContain('Not settled');
    fireEvent.click(screen.getByRole('button', { name: 'Enter amount' }));
    expect(await screen.findByRole('dialog', { name: 'How much did the client pay?' })).toBeTruthy();
  });

  it('Preview publishes nothing to the client: a draft with its key', async () => {
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const preview = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /^preview/i.test((x.textContent || '').trim()) || /preview/i.test(x.getAttribute('aria-label') || ''));
      expect(b).toBeTruthy();
      return b!;
    });
    fireEvent.click(preview);
    await waitFor(() => expect(mocks.open).toHaveBeenCalled());
    expect(mocks.publish).not.toHaveBeenCalled();
    expect(String(mocks.open.mock.calls[0][0])).toContain(`&k=${'b'.repeat(64)}`);
  });

  // Codex round 6 (BalanceRequestSheet:340): an app closed right after the
  // email never recorded the send, so the page kept the earlier balance.
  // The send is recorded first (pending), then the email, then confirmed.
  it('Send by email: the send is recorded before the email goes out, and confirmed after', async () => {
    mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 5, changed: true }, error: null });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    await waitFor(() => expect(mocks.markSent).toHaveBeenCalledTimes(2));
    expect(mocks.markSent.mock.calls[0]).toEqual(['q-1', 'sent', 'email', 5, true]);
    expect(mocks.markSent.mock.calls[1]).toEqual(['q-1', 'sent', 'email', 5, false]);
    expect(mocks.markSent.mock.invocationCallOrder[0]).toBeLessThan(mocks.email.mock.invocationCallOrder[0]);
    expect(mocks.email.mock.invocationCallOrder[0]).toBeLessThan(mocks.markSent.mock.invocationCallOrder[1]);
    expect(await screen.findByText(/Balance request sent to/)).toBeTruthy();
    expect(mocks.undo).not.toHaveBeenCalled();
  });

  it('Send by email: a send that could not be recorded sends no email', async () => {
    mocks.markSent.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    expect(await screen.findByText('The client page could not be updated. Try again.')).toBeTruthy();
    expect(mocks.email).not.toHaveBeenCalled();
    expect(screen.queryByText(/Balance request sent to/)).toBeNull();
  });

  // Codex round 3 (185:314): the send records the balance it published, not whatever is on the link by then.
  it('Send by email: records the balance version it published; one replaced meanwhile sends nothing', async () => {
    mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 3, changed: true }, error: null });
    mocks.markSent.mockResolvedValue({ data: null, error: new Error('BW_BALANCE_CHANGED: the balance was changed after this one was sent') });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    expect(await screen.findByText('Someone changed the balance meanwhile, so nothing was sent. Check the balance and send it again.')).toBeTruthy();
    expect(mocks.markSent).toHaveBeenCalledTimes(1);
    expect(mocks.markSent.mock.calls[0]).toEqual(['q-1', 'sent', 'email', 3, true]);
    expect(mocks.email).not.toHaveBeenCalled();
  });

  it('Send by email: an email that did not go out puts the page back; one that may have gone out keeps the record', async () => {
    mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 6, changed: true }, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'too_soon' });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    expect(await screen.findByText('An email was just sent. Wait a minute and try again.')).toBeTruthy();
    expect(mocks.undo).toHaveBeenCalledWith('q-1', 6);
    cleanup();
    mocks.undo.mockClear();
    mocks.email.mockResolvedValue({ ok: false, code: undefined, error: new Error('Failed to fetch') });
    {
      render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
      fireEvent.change(await otherField(), { target: { value: '100' } });
      const send = await waitFor(() => {
        const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
        expect(b && !b.hasAttribute('disabled')).toBe(true);
        return b!;
      });
      fireEvent.click(send);
      expect(await screen.findByText('The email could not be sent. Share the link instead.')).toBeTruthy();
    }
    expect(mocks.undo).not.toHaveBeenCalled();
  });

  // Claude r9 (send-email:669): Resend refused it, nothing went out: the page is put back too.
  it('Send by email: an email Resend refused (email_refused) puts the page back', async () => {
    mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 7, changed: true }, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'email_refused', error: new Error('Edge Function returned a non-2xx status code') });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    expect(await screen.findByText('The email could not be sent. Share the link instead.')).toBeTruthy();
    expect(mocks.undo).toHaveBeenCalledWith('q-1', 7);
    expect(mocks.markSent.mock.calls).toEqual([['q-1', 'sent', 'email', 7, true]]);
  });

  // Claude round 4 (#286 send-email): the email names the balance version it is for.
  it('Send by email: the email is for the balance just published; another one meanwhile sends nothing', async () => {
    mocks.publish.mockResolvedValue({ data: { token: link.token, balance_version: 4, changed: true }, error: null });
    mocks.email.mockResolvedValue({ ok: false, code: 'balance_changed' });
    render(<BalanceRequestSheet open onClose={() => {}} quote={quote} bandId="band-1" bandName="The Night Shift" />);
    fireEvent.change(await otherField(), { target: { value: '100' } });
    const send = await waitFor(() => {
      const b = screen.getAllByRole('button').find((x) => /send by email/i.test(x.getAttribute('aria-label') || x.textContent || ''));
      expect(b && !b.hasAttribute('disabled')).toBe(true);
      return b!;
    });
    fireEvent.click(send);
    await waitFor(() => expect(mocks.email).toHaveBeenCalled());
    expect(mocks.email.mock.calls[0]).toEqual(['q-1', 'sent', 4]);
    expect(await screen.findByText('Someone changed the balance meanwhile, so nothing was sent. Check the balance and send it again.')).toBeTruthy();
    // Round 6: recorded first, then put back as the email did not go out.
    expect(mocks.markSent.mock.calls).toEqual([['q-1', 'sent', 'email', 4, true]]);
    expect(mocks.undo).toHaveBeenCalledWith('q-1', 4);
  });
});

// Dec 26: only "Mark as paid" said it. After a send Home kept "Played, balance not asked" with the same button.
describe('what is done here is said to the rest of the app', () => {
  const heard = vi.fn();
  const changed = vi.fn();
  beforeEach(() => {
    heard.mockReset();
    changed.mockReset();
    window.addEventListener(PAYOUTS_CHANGED, heard);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn(async () => {}) } });
  });
  afterEach(() => {
    window.removeEventListener(PAYOUTS_CHANGED, heard);
    vi.restoreAllMocks();
  });
  const press = async (name: string) => {
    const b = (await screen.findByRole('button', { name })) as HTMLButtonElement;
    await waitFor(() => expect(b.disabled).toBe(false));
    fireEvent.click(b);
  };
  const sheet = () => render(<BalanceRequestSheet open onClose={() => {}} quote={{ ...quote, clientPhone: '+1 555 010 0199' }} bandId="band-1" bandName="The Night Shift" onChanged={changed} />);

  it.each(['Send by email', 'WhatsApp', 'Copy link'])('%s', async (name) => {
    vi.spyOn(window, 'open').mockReturnValue({ location: {}, close: vi.fn() } as unknown as Window);
    sheet();
    await press(name);
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a send that did not go out says nothing', async () => {
    mocks.email.mockResolvedValue({ ok: false, code: 'too_soon' });
    sheet();
    await press('Send by email');
    await waitFor(() => expect(mocks.undo).toHaveBeenCalled());
    await act(async () => {});
    expect(heard).not.toHaveBeenCalled();
  });

  it('marked as paid, and its Undo', async () => {
    sheet();
    await press('Mark as paid');
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(1));
    await press('Undo');
    await waitFor(() => expect(heard).toHaveBeenCalledTimes(2));
  });
});
