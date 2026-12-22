/**
 * reload() ends when the lineup read again is on screen: a notification ("Sam can't
 * make it") tapped with the gig already open waits for it. Made-up band.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const db = vi.hoisted(() => ({ status: 'confirmed', fail: false, wait: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => {
  const answer = async () => {
    await db.wait;
    return db.fail ? { data: null, error: { message: 'down' } } : { data: [{ user_id: 'u-2', status: db.status, role: 'Bass' }], error: null };
  };
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (ok: any, no: any) => answer().then(ok, no) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
vi.mock('@/lib/services/payouts', () => ({ getEventMemberPayouts: vi.fn(async () => ({ data: [], error: null })), markEventPayouts: vi.fn(), setMemberPayout: vi.fn() }));
vi.mock('@/lib/services/lineupNames', () => ({ lineupNames: vi.fn(async () => new Map()) }));

import { useEventMembers } from '../useEventMembers';

const band = { id: 'band-1', members: [{ user_id: 'u-2', profile: { full_name: 'Sam Ortiz' }, role: 'member' }] };
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'u-1', bands: [band], selectedBand: band } as any;

afterEach(() => {
  cleanup();
  Object.assign(db, { status: 'confirmed', fail: false, wait: null });
});

describe('useEventMembers reload', () => {
  it('ends only once the new answers are there', async () => {
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.[0].status).toBe('confirmed'));
    let answer = () => {};
    db.status = 'declined';
    db.wait = new Promise((ok) => (answer = ok));
    const ended = vi.fn();
    act(() => void result.current.reload().then(ended));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(ended).not.toHaveBeenCalled();
    await act(async () => answer());
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    expect(result.current.members?.[0].status).toBe('declined');
  });

  it('ends also when the read fails, and when there is no lineup to read', async () => {
    const { result, rerender } = renderHook((o: any) => useEventMembers(o), { initialProps: opts });
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    const ended = vi.fn();
    db.fail = true;
    act(() => void result.current.reload().then(ended));
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    expect(result.current.error).toBeTruthy();
    // Weak signal: the lineup on the page stays, and it is read again by itself.
    expect(result.current.members).toHaveLength(1);
    // Old until a read lands, also while the next try is on its way.
    expect(ended).toHaveBeenLastCalledWith(false);
    expect(result.current.stale).toBe(true);
    let answer = () => {};
    Object.assign(db, { fail: false, wait: new Promise<void>((ok) => (answer = ok)) });
    act(() => void result.current.reload().then(ended));
    await waitFor(() => expect(result.current.error).toBeNull());
    expect(result.current.stale).toBe(true);
    await act(async () => answer());
    await waitFor(() => expect(ended).toHaveBeenLastCalledWith(true));
    expect(result.current.stale).toBe(false);
    rerender({ ...opts, disabled: true });
    act(() => void result.current.reload().then(ended));
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(3));
  });
});
