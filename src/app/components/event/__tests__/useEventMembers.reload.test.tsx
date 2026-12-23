/**
 * reload() ends when the lineup read again is on screen: a notification ("Sam can't
 * make it") tapped with the gig already open waits for it. Made-up band.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const db = vi.hoisted(() => ({ user: 'u-2', status: 'confirmed', fail: false, wait: null as Promise<void> | null }));
vi.mock('@/lib/supabase', () => {
  const answer = async () => {
    await db.wait;
    return db.fail ? { data: null, error: { message: 'down' } } : { data: [{ user_id: db.user, status: db.status, role: 'Bass' }], error: null };
  };
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (ok: any, no: any) => answer().then(ok, no) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
const pay = vi.hoisted(() => ({
  money: vi.fn(async (): Promise<any> => ({ data: [], error: null, detailsSupported: true, receiptsSupported: true })),
  one: vi.fn(async (_event: string, userId: string) => ({ data: { user_id: userId, paid_at: '2026-12-22T20:00:00Z' }, error: null })),
  all: vi.fn(async () => ({ data: [], error: null })),
  undo: vi.fn(async () => ({ data: null, error: null })),
  received: vi.fn(async () => ({ data: null, error: null })),
  close: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventMemberPayouts: pay.money, payMember: pay.one, payEventMembers: pay.all, setMemberPayout: pay.undo, confirmPayoutReceived: pay.received, closeUnconfirmedPayout: pay.close,
}));
vi.mock('@/lib/services/lineupNames', () => ({ lineupNames: vi.fn(async () => new Map()) }));

import { lineupNames } from '@/lib/services/lineupNames';
import { useEventMembers } from '../useEventMembers';

const band = { id: 'band-1', members: [{ user_id: 'u-2', profile: { full_name: 'Sam Ortiz' }, role: 'member' }] };
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'u-1', bands: [band], selectedBand: band } as any;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  Object.assign(db, { user: 'u-2', status: 'confirmed', fail: false, wait: null });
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

  const nothing = async (h: ReturnType<typeof useEventMembers>) => {
    await act(async () => {
      expect(await h.setPaid('u-2', true, { method: 'zelle', paidOn: '2026-12-22', note: null })).toBe(false);
      expect(await h.setPaid('u-2', false)).toBe(false);
      expect(await h.markAllPaid()).toBe(false);
      expect(await h.confirmReceived()).toBe(false);
      expect(await h.closeUnconfirmed('u-2')).toBe(false);
    });
    for (const call of [pay.one, pay.all, pay.undo, pay.received, pay.close]) expect(call).not.toHaveBeenCalled();
  };

  it('an old lineup: nobody is paid, confirmed or undone from it, until a read lands', async () => {
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    // Asked "Undo this payout?" before the read failed, answered after: the same.
    const before = result.current;
    db.fail = true;
    act(() => void result.current.reload());
    await waitFor(() => expect(result.current.payoutsOld).toBe(true));
    await nothing(result.current);
    await nothing(before);
    // The next try is on its way: still the old rows.
    let answer = () => {};
    Object.assign(db, { fail: false, wait: new Promise<void>((ok) => (answer = ok)) });
    act(() => void result.current.reload());
    await waitFor(() => expect(result.current.error).toBeNull());
    await nothing(result.current);
    await act(async () => answer());
    await waitFor(() => expect(result.current.payoutsOld).toBe(false));
    await act(async () => expect(await result.current.setPaid('u-2', true)).toBe(true));
    expect(pay.one).toHaveBeenCalledTimes(1);
  });

  it('the payouts alone could not be read: who was paid is not known, nobody is paid, and they are read again by themselves', async () => {
    pay.money.mockResolvedValueOnce({ data: [], error: new Error('down'), detailsSupported: true, receiptsSupported: true });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members).toHaveLength(1));
    expect(result.current.payoutsOld).toBe(true);
    await nothing(result.current);
    await waitFor(() => expect(result.current.payoutsOld).toBe(false), { timeout: 5000 });
  });

  it('only the fees could not be read again: what the rows said of them stays, and payments come back with the new rows, not before', async () => {
    const money = (paid: boolean) => ({
      data: [{ event_id: 'evt-1', user_id: 'u-9', fee: 250, paid_at: paid ? '2026-12-22T20:00:00Z' : null, paid_method: paid ? 'cash' : null }],
      error: null, detailsSupported: true, receiptsSupported: true,
    });
    // Not on the band's roster: the name comes from a read of its own, after the fees.
    const guest = { ...opts, bands: [{ ...band, members: [] }], selectedBand: { ...band, members: [] } };
    db.user = 'u-9';
    pay.money.mockResolvedValueOnce(money(false));
    const { result } = renderHook(() => useEventMembers(guest));
    await waitFor(() => expect(result.current.members?.[0].fee).toBe(250));

    // Meanwhile someone else pays them in cash; only the fees fail to load.
    pay.money.mockResolvedValueOnce({ data: [], error: new Error('down'), detailsSupported: true, receiptsSupported: true });
    act(() => void result.current.reload());
    await waitFor(() => expect(result.current.payoutsOld).toBe(true));
    expect(result.current.members?.[0]).toMatchObject({ fee: 250, paidAt: null, feeUnknown: true });

    // The fees arrive, the name not yet: still the old rows, still no payment.
    let name = () => {};
    pay.money.mockResolvedValueOnce(money(true));
    vi.mocked(lineupNames).mockImplementationOnce(() => new Promise((ok) => (name = () => ok(new Map([['u-9', 'Ana Ruiz']])))));
    act(() => void result.current.reload());
    await waitFor(() => expect(pay.money).toHaveBeenCalledTimes(3));
    await act(() => new Promise((r) => setTimeout(r, 30)));
    expect(result.current.members?.[0].paidAt).toBeNull();
    expect(result.current.payoutsOld).toBe(true);
    await act(async () => void expect(await result.current.setPaid('u-9', true)).toBe(false));
    expect(pay.one).not.toHaveBeenCalled();

    await act(async () => name());
    await waitFor(() => expect(result.current.payoutsOld).toBe(false));
    expect(result.current.members?.[0]).toMatchObject({ fee: 250, paidAt: '2026-12-22T20:00:00Z', paidMethod: 'cash' });
    expect(result.current.members?.[0].feeUnknown).toBeFalsy();
  });

  it('paid while a read was on its way: its older answer does not undo the payment, it is read again', async () => {
    const money = (paid: boolean) => ({
      data: [{ event_id: 'evt-1', user_id: 'u-2', fee: 250, paid_at: paid ? '2026-12-22T20:00:00Z' : null }],
      error: null, detailsSupported: true, receiptsSupported: true,
    });
    pay.money.mockResolvedValueOnce(money(false));
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.[0].fee).toBe(250));

    let late = () => {};
    pay.money.mockImplementationOnce(() => new Promise((ok) => (late = () => ok(money(false))))).mockResolvedValueOnce(money(true));
    const ended = vi.fn();
    act(() => void result.current.reload().then(ended));
    await waitFor(() => expect(pay.money).toHaveBeenCalledTimes(2));
    await act(async () => void expect(await result.current.setPaid('u-2', true)).toBe(true));
    const seen: unknown[] = [];
    await act(async () => late());
    seen.push(result.current.members?.[0].paidAt);
    await waitFor(() => expect(pay.money).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(ended).toHaveBeenCalledWith(true));
    expect(ended).toHaveBeenCalledTimes(1);
    expect([...seen, result.current.members?.[0].paidAt]).toEqual(['2026-12-22T20:00:00Z', '2026-12-22T20:00:00Z']);
  });
});
