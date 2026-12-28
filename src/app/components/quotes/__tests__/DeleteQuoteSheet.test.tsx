/** F8: "Delete this quote" says what goes with it, and with money recorded it isn't deleted. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Quote } from '@/app/data/quotes';

const db = vi.hoisted(() => ({ link: null as Record<string, unknown> | null, gig: null as Record<string, unknown> | null, error: null as unknown }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: db.link, error: db.error }) }) }) }) },
}));
vi.mock('@/lib/services/quoteLinks', () => ({ getBalanceGig: async () => ({ data: db.gig, error: null }) }));
import { DeleteQuoteSheet } from '../DeleteQuoteSheet';
import { quoteErrorText } from '@/lib/quoteSaveError';

const QUOTE = { id: 'q1', quoteNumber: 'BW-2026-0042', clientName: 'Sarah Miller', currency: 'USD' } as unknown as Quote;
const GIG = { id: 'g1', status: 'confirmed', currency: 'USD', fee: 3500, deposit_amount: 1050, deposit_paid: false, payment_status: 'pending', kept_amount: null };
const onConfirm = vi.fn();
const onOpenGig = vi.fn();
const show = () => render(<DeleteQuoteSheet quote={QUOTE} deleting={false} onCancel={() => {}} onConfirm={onConfirm} onOpenGig={onOpenGig} />);

beforeEach(() => Object.assign(db, { link: { status: 'accepted', revoked_at: null, deposit_received_amount: null, balance_paid_at: null }, gig: { ...GIG }, error: null }));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Delete a quote (F8)', () => {
  it('with a deposit received: not deleted, how much, and the way out', async () => {
    db.link = { ...db.link, deposit_received_amount: 1050 };
    db.gig = { ...GIG, deposit_paid: true, payment_status: 'partial' };
    show();
    expect((await screen.findByTestId('quote-has-money')).textContent).toContain('$1,050 is recorded as received');
    expect(screen.queryByRole('button', { name: 'Delete quote' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open gig' }));
    expect(onOpenGig).toHaveBeenCalledWith('g1');
  });

  it('a deposit typed too high is said as it was typed', async () => {
    db.gig = { ...GIG, deposit_paid: true, deposit_amount: 10500, payment_status: 'partial' };
    show();
    expect((await screen.findByTestId('quote-has-money')).textContent).toContain('$10,500');
  });

  it('called off, and all of it given back: it can go', async () => {
    db.gig = { ...GIG, status: 'cancelled', deposit_paid: true, payment_status: 'partial', kept_amount: 0 };
    show();
    expect(await screen.findByRole('button', { name: 'Delete quote' })).toBeTruthy();
  });

  it('with no money: the client’s link and the gig are said', async () => {
    show();
    expect((await screen.findByRole('alertdialog')).textContent).toContain('Sarah Miller’s link stops working: the quote, the answer and the messages go for them too. The gig stays, without its quote. This can’t be undone.');
    fireEvent.click(screen.getByRole('button', { name: 'Delete quote' }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it('a draft that only holds a date: no word of a client’s link', async () => {
    db.link = null;
    db.gig = { ...GIG, status: 'tentative' };
    show();
    const said = (await screen.findByRole('alertdialog')).textContent;
    expect(said).toContain('Its tentative date leaves the calendar.');
    expect(said).not.toContain('link');
  });

  it('not read: what is always true, and the server’s refusal has its words', async () => {
    db.error = { message: 'Failed to fetch' };
    show();
    expect((await screen.findByRole('alertdialog')).textContent).toContain('The client’s link stops working.');
    const t = (s: string) => s;
    expect(quoteErrorText({ code: 'P0001', hint: 'BW_QUOTE_HAS_MONEY' }, 'Failed to delete quote', t)).toMatch(/Take back the payment first/);
    expect(quoteErrorText({ code: 'P0001', hint: 'BW_PAYMENT_TOO_HIGH' }, 'x', t)).toMatch(/far more than the quote’s total/);
  });
});
