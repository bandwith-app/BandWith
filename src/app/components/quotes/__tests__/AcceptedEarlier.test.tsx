/** 2.0: an earlier version accepted is said on the gig and on the notice too, a line for each thing that is not the same. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ links: [] as any[], yeses: [] as any[], quote: null as any }));
const query = (rows: () => any[]) => {
  const q: any = { select: () => q, in: () => q, eq: () => q, order: () => q, then: (ok: any, no: any) => Promise.resolve({ data: rows(), error: null }).then(ok, no) };
  return q;
};
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: (t: string) => query(() => (t === 'quote_links' ? h.links : t === 'quote_activity' ? h.yeses : [])) } }));
vi.mock('@/lib/services/quotes', async (orig) => ({ ...(await orig<typeof import('@/lib/services/quotes')>()), getQuote: async () => ({ data: h.quote, error: null }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { AcceptedEarlierCard } from '../AcceptedEarlier';
import { NotificationDetailModal } from '@/app/components/notifications/NotificationDetailModal';
import { buildClientQuoteSnapshot } from '@/lib/services/quoteLinks';
import { appQuoteToDbRecord } from '@/lib/services/quotes';

const was = {
  id: 'q1', status: 'ACCEPTED', clientName: 'Nora Patel', eventName: 'Winter Party', eventDate: '2027-01-16', eventTimeStart: '20:00', venueName: 'Old Mill', venueCity: 'Beacon, NY',
  musicianCount: 4, numberOfSets: 2, setDuration: 45, clientNotes: 'Load in from the back.', specialTerms: 'Two parking spots.', cancellationPolicy: 'moderate', validUntil: '2026-12-10',
  total: 2400, subtotal: 2400, baseFee: 2400, vatRate: 0, currency: 'USD', depositRequired: false, musicians: [], customItems: [],
} as any;
const LINES: [string, any, string, string][] = [
  ['place', { venueName: 'Harbor Hall' }, 'Accepted: Old Mill. Your quote says Harbor Hall.', 'Place'],
  ['city', { venueCity: 'Hudson, NY' }, 'Accepted: Beacon, NY. Your quote says Hudson, NY.', 'City'],
  ['lineup', { musicianCount: 6 }, 'Accepted: ', 'Lineup'],
  ['sets', { numberOfSets: 3 }, 'Accepted: ', 'Sets'],
  ['notes', { clientNotes: 'Load in from the front.' }, 'notes', 'Notes'],
  ['terms', { specialTerms: 'One parking spot.' }, 'terms', 'Terms'],
  ['valid until', { validUntil: '2026-12-20' }, 'Dec 10', 'Valid until'],
];
beforeEach(() => {
  h.links = [{ quote_id: 'q1', lang: 'en', accepted_snapshot: buildClientQuoteSnapshot(was, 'en') }];
  h.yeses = [{ quote_id: 'q1', actor_id: null }];
});
afterEach(cleanup);

const inbox = () =>
  render(
    <NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[
      { id: 'n1', type: 'quote_accepted', title: 'Quote accepted', body: 'Nora Patel accepted the quote', data: { quote_id: 'q1' }, created_at: new Date().toISOString(), read: false } as any,
    ]} />,
  );

describe.each(LINES)('an earlier %s', (_name, change, line, part) => {
  it('on the gig, with one step: the quote', async () => {
    const open = vi.fn();
    render(<AcceptedEarlierCard quote={{ ...was, ...change }} onOpenQuote={open} />);
    const card = await screen.findByTestId('ed-accepted-earlier');
    expect(card.textContent).toContain(line);
    expect(card.querySelectorAll('p').length).toBe(1);
    expect(card.querySelectorAll('button').length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Open the quote' }));
    expect(open).toHaveBeenCalled();
  });
  it('on the notice', async () => {
    h.quote = { ...appQuoteToDbRecord({ ...was, ...change }, 'b1'), id: 'q1', status: 'accepted' };
    inbox();
    expect(await screen.findByText(`They accepted an earlier version. Not the same now: ${part}.`)).toBeTruthy();
  });
});

it('the same quote: nothing on the gig, nothing on the notice', async () => {
  h.quote = { ...appQuoteToDbRecord(was, 'b1'), id: 'q1', status: 'accepted' };
  render(<AcceptedEarlierCard quote={was} />);
  inbox();
  await new Promise((r) => setTimeout(r, 40));
  expect(screen.queryByTestId('ed-accepted-earlier')).toBeNull();
  expect(screen.queryByText(/earlier version/)).toBeNull();
});
