/**
 * 177 (Dec 20 feedback): "Ask for the balance" in Analytics did nothing when
 * the quote did not load (no sheet, no message), and tapping again stayed
 * stuck until the page was left. Now the sheet opens at once: it says it is
 * loading, then shows the balance, or "Couldn’t load the quote" with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

const reads = vi.hoisted(() => ({
  next: [] as { data: unknown; error: unknown }[],
  pending: null as null | ((r: { data: unknown; error: unknown }) => void),
  count: 0,
}));

vi.mock('@/lib/supabase', () => {
  const answer = (): Promise<{ data: unknown; error: unknown }> => {
    reads.count += 1;
    const r = reads.next.shift();
    if (r) return Promise.resolve(r);
    // No answer queued: the read stays open until the test answers it.
    return new Promise((resolve) => {
      reads.pending = resolve;
    });
  };
  const chain = (): any => {
    let p: Promise<{ data: unknown; error: unknown }> | null = null;
    const c: any = {
      select: () => c,
      eq: () => c,
      order: () => c,
      limit: () => c,
      then: (f: any, r: any) => {
        p = p ?? answer();
        return p.then(f, r);
      },
    };
    return c;
  };
  return { supabase: { from: () => chain() } };
});
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: (props: { quote: { id: string }; appear?: boolean }) => (
    <div data-testid="balance-sheet" data-appear={String(props.appear ?? true)}>
      {props.quote.id}
    </div>
  ),
}));

vi.setConfig({ testTimeout: 60_000 });

import { ClientsOweCard } from '../MoneyOverviewCards';
import type { OwingClient } from '@/lib/moneyOverview';

const emma: OwingClient = {
  eventId: 'wedding',
  quoteId: 'q-wedding',
  title: 'Hudson Valley Wedding',
  client: 'Emma Parker',
  gigDate: '2026-12-06',
  due: 2520,
  dueDate: '2026-12-06',
  state: 'notYet',
  since: '2026-12-06',
  late: false,
  daysLate: 0,
  asked: false,
  invoice: null,
  currency: null,
};

const quoteRow = { id: 'q-wedding', status: 'ACCEPTED', client_name: 'Emma Parker', total: 3600, musicians: [] };

beforeEach(() => {
  reads.next = [];
  reads.pending = null;
  reads.count = 0;
});
afterEach(cleanup);

const renderCard = (onOpenEvent?: (id: string) => void) =>
  render(<ClientsOweCard owing={[emma]} bandId="band-1" bandName="Velvet Static" onChanged={() => {}} onOpenEvent={onOpenEvent} />);

describe('177: the balance sheet always opens', () => {
  it('a failed quote read says so with Try again, and Try again opens the balance', async () => {
    reads.next.push({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Couldn’t load the quote');
    // Never the server's own words.
    expect(alert.textContent).not.toContain('Failed to fetch');
    expect(screen.queryByTestId('balance-sheet')).toBeNull();

    reads.next.push({ data: [quoteRow], error: null });
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect((await screen.findByTestId('balance-sheet')).textContent).toBe('q-wedding');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a slow read shows the sheet at once, saying it is loading', async () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    const sheet = await screen.findByRole('dialog', { name: 'Final balance' });
    expect(within(sheet).getByRole('status', { name: 'Loading' })).toBeTruthy();
    reads.pending?.({ data: [quoteRow], error: null });
    expect((await screen.findByTestId('balance-sheet')).textContent).toBe('q-wedding');
  });

  it('closed after a failure, the next tap reads the quote again (no longer stuck)', async () => {
    reads.next.push({ data: null, error: { message: 'boom' } });
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    await screen.findByRole('alert');
    const sheet = screen.getByRole('dialog', { name: 'Final balance' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close sheet' }));
    await vi.waitFor(() => expect(screen.queryByRole('alert')).toBeNull());

    reads.next.push({ data: [quoteRow], error: null });
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    expect((await screen.findByTestId('balance-sheet')).textContent).toBe('q-wedding');
    expect(reads.count).toBe(2);
  });
});

describe('177 review', () => {
  it('L4: the balance takes the loading sheet’s place without rising again', async () => {
    renderCard();
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    await screen.findByRole('dialog', { name: 'Final balance' });
    reads.pending?.({ data: [quoteRow], error: null });
    const sheet = await screen.findByTestId('balance-sheet');
    expect(sheet.getAttribute('data-appear')).toBe('false');
  });

  it('L5: a quote no longer there says so, with no Try again, and opens the gig', async () => {
    reads.next.push({ data: [], error: null });
    const openGig = vi.fn();
    renderCard(openGig);
    fireEvent.click(screen.getByRole('button', { name: /^Ask for the balance: / }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('This quote is no longer there');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Open the gig' }));
    expect(openGig).toHaveBeenCalledWith('wedding');
  });
});
