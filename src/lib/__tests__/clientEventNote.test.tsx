/**
 * Walk 12-28, G11: a Free admin sends the month's one client event without knowing it. The line says it before the
 * send, only when the plan counts, there is room and this gig's client has nothing yet (the server says that).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ ent: null as unknown, counts: { data: true as unknown, error: null as unknown }, rpc: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { rpc: (...a: unknown[]) => { h.rpc(...a); return Promise.resolve(h.counts); } } }));
vi.mock('@/lib/usePlan', () => ({ usePlan: (id: string | null) => (id ? h.ent : null) }));

import { clientEventLine, useClientEventNote } from '../clientEventNote';
import { PUBLIC_LIMITS as LIMITS } from '../plans';

const ent = (used: number, limit: number | null, over = {}) => ({ enforced: true, plan: 'free', isAdmin: true, limits: { client_events_month: limit }, usage: { client_events_month: used }, ...over }) as never;
const NOW = new Date(2027, 0, 12);
const FREE = LIMITS.free.clientEvents;

afterEach(() => {
  cleanup();
  h.rpc.mockClear();
  h.counts = { data: true, error: null };
});

describe('the line before a send', () => {
  it('Free: this one uses the month', () => {
    expect(FREE).toBe(1);
    expect(clientEventLine(ent(0, FREE), NOW)).toBe('Uses this month’s client event. The next one opens on February 1.');
  });
  it('more than one a month: how many, and the last one', () => {
    expect(clientEventLine(ent(0, 3), NOW)).toBe('Counts as one of this month’s 3 client events.');
    expect(clientEventLine(ent(2, 3), NOW)).toBe('Uses this month’s last client event. The next ones open on February 1.');
  });
  it('nothing where the plan doesn’t count, is off, is full, or for a member', () => {
    expect(clientEventLine(ent(0, null), NOW)).toBeNull();
    expect(clientEventLine(ent(0, 1, { enforced: false }), NOW)).toBeNull();
    expect(clientEventLine(ent(1, 1), NOW)).toBeNull();
    expect(clientEventLine(ent(0, 1, { isAdmin: false }), NOW)).toBeNull();
    expect(clientEventLine(null, NOW)).toBeNull();
  });
});

describe('useClientEventNote', () => {
  it('asks the server about what goes out', async () => {
    h.ent = ent(0, 1);
    const { result } = renderHook(() => useClientEventNote('b1', true, { contractId: 'c1' }));
    expect(result.current).toBeNull();
    await waitFor(() => expect(result.current).toMatch(/^Uses this month’s client event\./));
    expect(h.rpc).toHaveBeenCalledWith('bw_send_counts', { p_quote_id: null, p_contract_id: 'c1', p_event_id: null });
  });
  it('the gig counted already, or a server without the function: no line', async () => {
    h.ent = ent(0, 1);
    for (const answer of [{ data: false, error: null }, { data: null, error: { code: 'PGRST202' } }]) {
      h.counts = answer;
      h.rpc.mockClear();
      const { result } = renderHook(() => useClientEventNote('b1', true, { quoteId: 'q1' }));
      await waitFor(() => expect(h.rpc).toHaveBeenCalled());
      await Promise.resolve();
      expect(result.current).toBeNull();
      cleanup();
    }
  });
  it('a new quote with no gig says it at once; closed, or with no limits, nothing is asked', () => {
    h.ent = ent(0, 1);
    expect(renderHook(() => useClientEventNote('b1', true, {})).result.current).toMatch(/^Uses this month/);
    expect(renderHook(() => useClientEventNote('b1', false, { quoteId: 'q1' })).result.current).toBeNull();
    h.ent = ent(0, null);
    expect(renderHook(() => useClientEventNote('b1', true, { quoteId: 'q1' })).result.current).toBeNull();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});
