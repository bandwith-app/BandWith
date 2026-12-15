/**
 * Point 8 (245): the client chose an option on the page and accepted it.
 * The accepted card names the option; a quote with no choice shows none.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ state: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));
vi.mock('@/lib/services/quoteLinks', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/quoteLinks')>()),
  getQuoteLinkState: mocks.state,
}));

import { QuoteClientLink } from '../QuoteClientLink';

const options = [
  { id: 'opt-1', name: 'Quartet', label: 'Quartet', musiciansCount: 4 },
  { id: 'opt-2', name: 'Six-piece', label: 'Six-piece', musiciansCount: 6 },
];
const base = { id: '00000000-0000-0000-0000-000000000042', quoteNumber: 'Q-2027-0042', clientName: 'Emma Carter', clientEmail: 'emma@example.com', status: 'ACCEPTED', quoteOptions: options } as any;
const link = {
  id: 'link-1', quote_id: base.id, token: 'a'.repeat(64), lang: 'en', status: 'accepted', version: 3, accepted_version: 3,
  accepted_name: 'Emma Carter', responded_at: new Date(Date.UTC(2026, 11, 15, 17, 10)).toISOString(), revoked_at: null,
  recipient_name: 'Emma Carter', recipient_email: 'emma@example.com',
};
const activity = [{ id: 'a1', kind: 'accepted', body: 'Emma Carter', channel: null, version: 3, created_at: link.responded_at, link_id: 'link-1' }];

afterEach(() => {
  cleanup();
  mocks.state.mockReset();
});

describe('QuoteClientLink: the option the client chose (245)', () => {
  it('names it on the accepted card', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity }, error: null });
    render(<QuoteClientLink quote={{ ...base, acceptedOptionId: 'opt-2' }} onSend={() => {}} notify={vi.fn()} />);
    expect((await screen.findByTestId('quote-chosen-option')).textContent).toBe('The client chose Six-piece');
  });

  it('shows nothing when no option was chosen', async () => {
    mocks.state.mockResolvedValue({ data: { link, activity }, error: null });
    render(<QuoteClientLink quote={base} onSend={() => {}} notify={vi.fn()} />);
    await screen.findAllByText(/Accepted by Emma Carter/);
    expect(screen.queryByTestId('quote-chosen-option')).toBeNull();
  });
});
