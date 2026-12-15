/**
 * Point 8 (245): the server keeps the client's chosen option on the quote
 * (quotes.presentation.acceptedOptionId). The app reads it, and a later save
 * of the quote keeps it (presentation is written whole).
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn() } }));

import { appQuoteToDbRecord, dbQuoteToAppQuote } from '../quotes';
type DbQuote = Parameters<typeof dbQuoteToAppQuote>[0];

describe('the chosen option on the quote', () => {
  it('is read from presentation and kept by the next save', () => {
    const app = dbQuoteToAppQuote({
      id: 'q1',
      band_id: 'b1',
      client_name: 'Emma Carter',
      status: 'accepted',
      presentation: { acceptedOptionId: 'opt-2', includeProposalSummary: false },
      options: [{ id: 'opt-2', name: 'Six-piece' }],
    } as unknown as DbQuote);
    expect(app.acceptedOptionId).toBe('opt-2');
    const row = appQuoteToDbRecord(app, 'b1') as { presentation?: Record<string, unknown> | null };
    expect(row.presentation?.acceptedOptionId).toBe('opt-2');
  });
});
