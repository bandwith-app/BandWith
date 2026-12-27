/**
 * The send sheet opened from the wizard and from a gig's page learns that the quote went: a second tap there never
 * starts again from "Draft". The gig's page reads its quote again; the wizard's sheet gets the status it was told.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const row = vi.hoisted(() => ({ id: 'q-1', status: 'draft', client_name: 'Jordan Lee', currency: 'USD', total: 4200, musicians: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const chain: any = { select: () => chain, eq: () => chain, order: () => chain, limit: async () => ({ data: [{ ...row }], error: null }) };
  return { supabase: { from: () => chain } };
});

import { useLinkedQuote } from '@/app/components/event/QuoteSections';
import EventDetailSrc from '../EventDetail.tsx?raw';
import AppSrc from '@/app/AuthenticatedApp.tsx?raw';

afterEach(cleanup);
let again = () => {};
const Probe = () => {
  const { quote, reload } = useLinkedQuote('e1', undefined, true);
  again = reload;
  return <p data-testid="status">{quote?.status ?? 'none'}</p>;
};
const sheet = (src: string) => src.slice(src.indexOf('<QuoteShareModal'), src.indexOf('/>', src.indexOf('<QuoteShareModal')));

describe('the sheet’s screen knows the quote went', () => {
  it('the gig’s page reads its quote again', async () => {
    render(<Probe />);
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('DRAFT'));
    row.status = 'accepted';
    act(() => again());
    await waitFor(() => expect(screen.getByTestId('status').textContent).toBe('ACCEPTED'));
  });

  it('both sheets pass it on', () => {
    expect(sheet(EventDetailSrc)).toMatch(/onSent=\{[\s\S]*reloadLinkedQuote\(\)/);
    expect(sheet(AppSrc)).toMatch(/onSent=\{\(id, status\)[\s\S]*setSharingQuote\(\(q\) => \(q && String\(q\.id\) === id \? \{ \.\.\.q, status \} : q\)\)/);
  });
});
