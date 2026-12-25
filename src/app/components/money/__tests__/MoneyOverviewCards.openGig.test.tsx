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
vi.setConfig({ testTimeout: 60_000 });

import { ClientsOweCard } from '../MoneyOverviewCards';

const owing = [{
  eventId: 'evt-1', currency: null, quoteId: 'q-1', client: 'Jordan Lee', title: 'Rooftop wedding', gigDate: '2027-06-12',
  due: 2100, dueDate: '2027-06-01', late: false, daysLate: 0, asked: false, invoice: null,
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
