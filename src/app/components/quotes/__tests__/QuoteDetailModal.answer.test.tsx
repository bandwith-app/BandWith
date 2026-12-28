/**
 * 12-20 #142 #144: an answered quote says why Edit is off and offers the way
 * to change it (undo, or make a copy); "Accepted" whose gig was not confirmed
 * shows both steps with their results, and Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

vi.setConfig({ testTimeout: 30_000 });

vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: null, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: new Proxy({}, { get: () => () => chain }), getSafeUser: vi.fn() };
});
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'The Night Shift' }, bands: [] }),
  useOptionalBand: () => null,
}));
vi.mock('../QuoteClientLink', () => ({ QuoteClientLink: (p: { refreshKey?: number }) => <i data-testid="link" data-refresh={String(p.refreshKey)} /> }));
vi.mock('../QuoteShareModal', () => ({ QuoteShareModal: () => null }));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({ BalanceRequestSheet: () => null }));
vi.mock('@/app/components/quotes/DepositReceivedSheet', () => ({ DepositReceivedSheet: () => null }));
vi.mock('@/app/components/quotes/OnlineDeposit', () => ({ OnlineDepositLinks: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/dashboard/DateHoldAnswers', () => ({ DateHoldAnswers: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteDetailModal } from '../QuoteDetailModal';
import type { Quote } from '@/app/data/quotes';

const quote = {
  id: 'q1', bandId: 'b1', quoteNumber: 'Q-2026-0004', status: 'DECLINED', clientName: 'Emma Ross', clientEmail: '',
  eventTitle: 'Year-End Gala', eventType: 'corporate', eventDate: '2027-12-18', currency: 'USD', total: 4700, musicians: [],
} as unknown as Quote;

afterEach(cleanup);

describe('QuoteDetailModal: an answered quote (12-20 #142 #144)', () => {
  /** What is not the next step is under More (2.0). */
  const more = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    return within(screen.getByRole('dialog', { name: 'Options' }));
  };

  it('#144: an answered quote has no Edit, and the menu says why, with Make a copy and Undo', () => {
    const onDuplicate = vi.fn();
    const onUndoOutcome = vi.fn();
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} onEdit={vi.fn()} onDuplicate={onDuplicate} onUndoOutcome={onUndoOutcome} />);
    let menu = more();
    expect(menu.queryByText('Edit quote')).toBeNull();
    expect(menu.getByTestId('quote-edit-off').textContent).toBe('To change it, undo or make a copy.');
    // One way to copy it, not two.
    expect(menu.queryByText('Duplicate')).toBeNull();
    fireEvent.click(menu.getByRole('button', { name: 'Make a copy' }));
    expect(onDuplicate).toHaveBeenCalledWith(quote);
    menu = more();
    fireEvent.click(menu.getByRole('button', { name: 'Undo' }));
    expect(onUndoOutcome).toHaveBeenCalled();
  });

  it('#144: answered by the client (no Undo here): Make a copy, and why', () => {
    render(<QuoteDetailModal quote={{ ...quote, status: 'ACCEPTED' }} onClose={vi.fn()} onEdit={vi.fn()} onDuplicate={vi.fn()} />);
    expect(more().getByTestId('quote-edit-off').textContent).toBe('The client answered. To change it, make a copy.');
  });

  it('F1: an accepted quote is changed itself; the copy is for another event', () => {
    const onEdit = vi.fn();
    const accepted = { ...quote, id: '33333333-3333-4333-8333-333333333333', status: 'ACCEPTED' } as Quote;
    render(<QuoteDetailModal quote={accepted} onClose={vi.fn()} onEdit={onEdit} onDuplicate={vi.fn()} />);
    const menu = more();
    expect(menu.queryByTestId('quote-edit-off')).toBeNull();
    expect(menu.getByText('For another event or another client.')).toBeTruthy();
    fireEvent.click(menu.getByRole('button', { name: /^Change this quote/ }));
    expect(onEdit).toHaveBeenCalledWith(accepted);
  });

  it('#142: Accepted, gig not confirmed: both steps with their results, and Try again', () => {
    const onRetryGig = vi.fn();
    const accepted = { ...quote, status: 'ACCEPTED' } as Quote;
    render(<QuoteDetailModal quote={accepted} onClose={vi.fn()} gigStep={{ eventId: 'e1', confirmed: false }} onRetryGig={onRetryGig} />);
    const step = screen.getByTestId('quote-gig-step');
    expect(within(step).getByText('Not confirmed yet')).toBeTruthy();
    expect(within(step).getByText('Accepted')).toBeTruthy();
    fireEvent.click(within(step).getByText('Try again'));
    expect(onRetryGig).toHaveBeenCalledWith(accepted);
  });

  it('#142: the gig confirmed: no step to repeat', () => {
    render(<QuoteDetailModal quote={{ ...quote, status: 'ACCEPTED' }} onClose={vi.fn()} gigStep={{ eventId: 'e1', confirmed: true }} onRetryGig={vi.fn()} />);
    expect(screen.queryByTestId('quote-gig-step')).toBeNull();
  });

  it('review M3: a gig that can never be confirmed says why, with no Try again', () => {
    const accepted = { ...quote, status: 'ACCEPTED' } as Quote;
    render(<QuoteDetailModal quote={accepted} onClose={vi.fn()} gigStep={{ eventId: 'e1', confirmed: false, reason: 'cancelled' }} onRetryGig={vi.fn()} />);
    const step = screen.getByTestId('quote-gig-step');
    expect(within(step).getByText('The gig was canceled, so it can’t be confirmed.')).toBeTruthy();
    expect(within(step).queryByText('Try again')).toBeNull();
  });

  it('review L3: while the answer is being written there is no "Make a copy" (it is no answer yet)', () => {
    render(<QuoteDetailModal quote={{ ...quote, status: 'ACCEPTED' }} onClose={vi.fn()} onEdit={vi.fn()} onDuplicate={vi.fn()} answering />);
    expect(more().queryByTestId('quote-edit-off')).toBeNull();
  });

  it.each(['answering', 'retryingGig'] as const)('review F1: once %s ends, the link row reads the gig again (Tentative must not stay under "Confirmed")', (busy) => {
    const accepted = { ...quote, id: '22222222-2222-4222-8222-222222222222', status: 'ACCEPTED' } as Quote;
    const ui = (on: boolean) => <QuoteDetailModal quote={accepted} onClose={vi.fn()} {...{ [busy]: on }} />;
    const { rerender } = render(ui(true));
    const key = () => screen.getByTestId('link').getAttribute('data-refresh');
    const before = key();
    rerender(ui(true));
    expect(key()).toBe(before);
    rerender(ui(false));
    expect(key()).not.toBe(before);
  });

  it('review M1: Undo waits for the one in flight', () => {
    render(<QuoteDetailModal quote={quote} onClose={vi.fn()} onEdit={vi.fn()} onDuplicate={vi.fn()} onUndoOutcome={vi.fn()} undoing />);
    expect((more().getByRole('button', { name: 'Undo' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
