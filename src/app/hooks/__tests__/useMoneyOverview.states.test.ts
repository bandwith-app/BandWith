/**
 * 179 review L9: the money overview of another band never shows the band
 * before's numbers while it loads, and a reload that fails under numbers
 * already on screen says they are a saved copy (with when they were read).
 */
import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const reads = vi.hoisted(() => ({ rows: vi.fn() }));
vi.mock('@/lib/services/moneyOverview', () => ({ getMoneyOverviewRows: reads.rows }));

vi.setConfig({ testTimeout: 60_000 });

import { useMoneyOverview } from '../useMoneyOverview';
import { parseOverviewRows } from '@/lib/moneyOverview';
import { MONEY_FLOW_CHANGED } from '@/lib/moneyFlow';

// These gigs are of late 2026: read in December, whatever day the tests run (in January a date says its year).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T17:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });

const rows = parseOverviewRows({
  gigs: [{ id: 'fest', title: 'Summer Fest Opening', event_date: '2026-11-25', status: 'completed', event_type: 'festival', fee: 1500, payment_status: 'paid', paid_on: '2026-11-26' }],
  payouts: [],
  deputies: [],
  expenses: [],
});

beforeEach(() => {
  reads.rows.mockReset();
  reads.rows.mockResolvedValue({ data: rows, missing: false, error: null });
});

describe('useMoneyOverview states (179 review L9)', () => {
  it('another band: loading, not the band before’s numbers', async () => {
    const { result, rerender } = renderHook(({ band }) => useMoneyOverview(band), { initialProps: { band: 'band-1' } });
    await waitFor(() => expect(result.current.status).toBe('ready'));
    reads.rows.mockReturnValueOnce(new Promise(() => {}));
    rerender({ band: 'band-2' });
    expect(result.current.status).toBe('loading');
    expect(result.current.overview).toBeNull();
  });

  it('Money flow read other numbers (an entry added, a duplicate deleted): read again at once', async () => {
    const { result } = renderHook(() => useMoneyOverview('band-1'));
    await waitFor(() => expect(result.current.flow?.in).toBe(1500));
    reads.rows.mockResolvedValue({ data: { ...rows, income: [{ id: 'shirts', type: 'income', eventId: null, date: `${new Date().getFullYear()}-02-03`, title: 'Shirts', category: 'MERCHANDISE', amount: 500, currency: null }] }, missing: false, error: null });
    act(() => void window.dispatchEvent(new Event(MONEY_FLOW_CHANGED)));
    await waitFor(() => expect(result.current.flow?.in).toBe(2000));
  });

  it('a failed reload keeps the numbers and says they are a saved copy, from when', async () => {
    const { result } = renderHook(() => useMoneyOverview('band-1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.stale).toBe(false);
    const readAt = result.current.loadedAt;
    expect(typeof readAt).toBe('number');
    reads.rows.mockResolvedValueOnce({ data: null, missing: false, error: new Error('boom') });
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.stale).toBe(true));
    expect(result.current.overview).not.toBeNull();
    expect(result.current.loadedAt).toBe(readAt);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.stale).toBe(false));
  });
});
