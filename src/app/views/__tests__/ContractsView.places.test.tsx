/** The documents by whose turn it is: yours first, then the client's, then what is done (folded when long). */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

const doc = (id: string, title: string, over: Record<string, unknown>) => ({
  id, band_id: 'b-1', event_id: null, title, type: 'contract', status: 'draft', event_name: null, content: 'Two sets of 45 minutes.', version: 1, created_at: '2026-11-01T10:00:00Z', ...over,
});
const signed = (n: number) => doc(`s-${n}`, `Signed agreement ${n}`, { status: 'signed', sent_at: '2026-10-01T10:00:00Z', signed_at: '2026-10-05T10:00:00Z', file_url: 'signed.pdf' });
let docs: unknown[] = [];
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({ data: docs, error: null })),
  listLinkableEvents: vi.fn(async () => []),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ContractsView } from '../ContractsView';

afterEach(cleanup);
const titles = (el: HTMLElement) => within(el).queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);

describe('Contracts & docs, by whose turn it is', () => {
  it('a draft is my turn, a sent one waits for the client, a signed one is done; in this order', async () => {
    docs = [signed(1), doc('w', 'Gala agreement', { status: 'sent', sent_at: '2026-11-10T10:00:00Z' }), doc('d', 'Rooftop agreement', {})];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const turn = await screen.findByTestId('docs-turn');
    const waiting = screen.getByTestId('docs-waiting');
    const done = screen.getByTestId('docs-done');
    expect([titles(turn), titles(waiting), titles(done)]).toEqual([['Rooftop agreement'], ['Gala agreement'], ['Signed agreement 1']]);
    expect(turn.compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(waiting.compareDocumentPosition(done) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('more than three done, with others: folded with their number, opened with a tap', async () => {
    docs = [doc('d', 'Rooftop agreement', {}), ...[1, 2, 3, 4].map(signed)];
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const head = within(await screen.findByTestId('docs-done')).getByRole('button', { name: /^Done · 4/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(titles(screen.getByTestId('docs-done'))).toEqual([]);
    fireEvent.click(head);
    expect(titles(screen.getByTestId('docs-done'))).toHaveLength(4);
  });

  it('only done ones: nothing is folded', async () => {
    docs = [1, 2, 3, 4].map(signed);
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    expect(titles(await screen.findByTestId('docs-done'))).toHaveLength(4);
  });
});
