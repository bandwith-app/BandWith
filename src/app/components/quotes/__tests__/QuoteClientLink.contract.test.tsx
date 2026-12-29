/** The third walk, S1: an accepted quote kept offering "Prepare contract" for a gig that had one, even signed, and one tap made a second. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const m = vi.hoisted(() => ({ rows: [] as object[], error: null as Error | null, gig: vi.fn(), link: null as object | null }));
vi.mock('@/lib/supabase', () => {
  const read = { select: () => read, eq: () => read, then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: m.error ? null : m.rows, error: m.error }).then(ok) };
  return { supabase: { rpc: vi.fn(), from: () => read } };
});
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: async () => ({ data: { link: m.link, activity: [] }, error: null }),
  getBalanceGig: m.gig,
}));
import { QuoteClientLink } from '../QuoteClientLink';

const quote = { id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-42', clientName: 'Emma Parker', status: 'ACCEPTED', eventDate: '2099-01-02' } as any;
const row = (over: object) => ({ id: 'c1', event_id: 'g1', type: 'contract', status: 'draft', created_at: '2026-12-01T10:00:00Z', expires_at: null, event_date: '2099-01-02', ...over });
const show = () => {
  const open = vi.fn();
  render(<QuoteClientLink quote={quote} onSend={() => {}} onPrepareContract={open} onCreateGig={() => {}} />);
  return open;
};

beforeEach(() => {
  m.error = null;
  m.link = null;
  m.gig.mockResolvedValue({ data: { id: 'g1', status: 'confirmed', currency: 'USD', event_date: '2099-01-02' }, error: null });
});
afterEach(cleanup);

describe('the contract on an accepted quote', () => {
  it.each([
    ['none', [], 'Prepare contract'],
    ['only a rider', [row({ type: 'rider', status: 'sent' })], 'Prepare contract'],
    ['a draft', [row({})], 'Finish the contract'],
    ['sent', [row({ status: 'sent' })], 'Contract sent, waiting'],
    ['opened by the client', [row({ status: 'viewed' })], 'Contract sent, waiting'],
    ['ran out unsigned', [row({ status: 'sent', expires_at: '2026-01-01' })], 'Contract not signed yet'],
    ['signed, and a newer draft', [row({ status: 'signed' }), row({ id: 'c2', created_at: '2026-12-05T10:00:00Z' })], 'Contract signed'],
  ])('%s', async (_name, rows, words) => {
    m.rows = rows;
    const open = show();
    fireEvent.click(await screen.findByRole('button', { name: words }));
    // The gig it was found by: the quote itself may not know it yet.
    expect(open).toHaveBeenCalledWith('g1');
  });

  it('not read: never "Prepare contract"', async () => {
    m.error = new Error('offline');
    show();
    expect(await screen.findByRole('button', { name: 'Contract' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Prepare contract' })).toBeNull();
  });

  // Seen in the pictures of 2.1: "Contract signed", and right under it "not a signature: formal signing stays in Contracts".
  it.each([
    ['Contract signed', 'signed', false],
    ['Contract sent, waiting', 'sent', true],
  ])('%s: that the yes is no signature is said: %s, %s', async (button, status, said) => {
    m.rows = [row({ status })];
    m.link = { id: 'l1', quote_id: quote.id, token: 't'.repeat(64), lang: 'en', status: 'accepted', version: 1, accepted_version: 1, revoked_at: null, accepted_name: 'Emma Parker', responded_at: '2026-11-16T15:00:00Z' };
    show();
    expect(await screen.findByRole('button', { name: button })).toBeTruthy();
    expect(screen.queryAllByText(/^A recorded acceptance, not a signature/)).toHaveLength(said ? 1 : 0);
  });
});
