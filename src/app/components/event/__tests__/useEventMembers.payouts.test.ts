/**
 * Plan F3: the lineup carries how and when each musician was paid, and
 * marking paid (one or all) sends the method, the date and the note.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, waitFor, act, cleanup } from '@testing-library/react';

const db = vi.hoisted(() => ({
  rows: [
    { user_id: 'u-1', status: 'confirmed', role: 'Drums' },
    { user_id: 'u-2', status: 'confirmed', role: 'Bass' },
  ],
  payouts: vi.fn(),
  setOne: vi.fn(),
  markAll: vi.fn(),
  payOne: vi.fn(),
  confirm: vi.fn(),
  close: vi.fn(),
  undo: vi.fn(),
  toast: vi.fn(),
}));
vi.mock('@/lib/appToast', () => ({ showAppToast: db.toast }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: db.rows, error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn(async () => ({ data: [], error: null })) } };
});
const { undoOutcome: realUndoOutcome } = await vi.importActual<typeof import('@/lib/services/payouts')>('@/lib/services/payouts');
vi.mock('@/lib/services/payouts', () => ({
  getEventMemberPayouts: db.payouts,
  setMemberPayout: db.setOne,
  // 221: paying goes through bw_pay_member / bw_pay_event_members (the service falls back to 207's on an older database).
  payMember: db.payOne,
  payEventMembers: db.markAll,
  confirmPayoutReceived: db.confirm,
  closeUnconfirmedPayout: db.close,
  undoPayoutReceived: db.undo,
  isSharesLocked: (e: { code?: string } | null) => e?.code === 'BW221',
  isTooEarlyToClose: (e: { code?: string } | null) => e?.code === 'BW222',
  isPayoutFlaggedMissing: (e: { code?: string } | null) => e?.code === 'BW223',
  undoOutcome: (...a: [unknown, boolean?]) => realUndoOutcome(...a),
}));

import { useEventMembers } from '../useEventMembers';

const band = { id: 'band-1', members: [{ user_id: 'u-1', name: 'Marta C.', role: 'member' }, { user_id: 'u-2', name: 'Jonah R.', role: 'member' }] };
const opts = { eventId: 'evt-1', bandId: 'band-1', currentUserId: 'admin', bands: [band], selectedBand: band };
const none = { paid_at: null, paid_method: null, paid_on: null, paid_note: null };
const loaded = (detailsSupported = true) => ({
  data: [
    { event_id: 'evt-1', user_id: 'u-1', fee: 250, paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: 'Sent after the gig' },
    { event_id: 'evt-1', user_id: 'u-2', fee: 250, ...none },
  ],
  error: null,
  detailsSupported,
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('useEventMembers: how and when', () => {
  it('each musician carries method, date and note', async () => {
    db.payouts.mockResolvedValue(loaded());
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    expect(result.current.members![0]).toMatchObject({ paidAt: '2026-11-28T20:00:00Z', paidMethod: 'zelle', paidOn: '2026-11-28', paidNote: 'Sent after the gig' });
    expect(result.current.members![1]).toMatchObject({ paidAt: null, paidMethod: null, paidOn: null, paidNote: null });
    expect(result.current.payoutDetailsSupported).toBe(true);
  });

  it('marking one paid sends the details and shows what the server kept', async () => {
    db.payouts.mockResolvedValue(loaded());
    db.payOne.mockResolvedValue({ data: { user_id: 'u-2', paid_at: 'T', paid_method: 'cash', paid_on: '2026-11-30', paid_note: null }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.setPaid('u-2', true, { method: 'cash', paidOn: '2026-11-30', note: null });
    });
    expect(ok).toBe(true);
    expect(db.payOne).toHaveBeenCalledWith('evt-1', 'u-2', { method: 'cash', paidOn: '2026-11-30', note: null });
    expect(result.current.members![1]).toMatchObject({ paidAt: 'T', paidMethod: 'cash', paidOn: '2026-11-30' });
  });

  it('unmarking clears them', async () => {
    db.payouts.mockResolvedValue(loaded());
    db.setOne.mockResolvedValue({ data: { user_id: 'u-1', ...none }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.setPaid('u-1', false);
    });
    expect(result.current.members![0]).toMatchObject({ paidAt: null, paidMethod: null, paidOn: null, paidNote: null });
  });

  it('a refusal puts the row back and says why', async () => {
    db.payouts.mockResolvedValue(loaded());
    db.payOne.mockResolvedValue({ data: null, error: new Error('Only band admins can mark payouts') });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.setPaid('u-2', true, { method: 'cash', paidOn: '2026-11-30', note: null });
    });
    expect(ok).toBe(false);
    expect(result.current.members![1].paidAt).toBeNull();
    expect(result.current.markError).toMatch(/admins/);
  });

  it('mark all sends one method and date for everyone owed', async () => {
    db.payouts.mockResolvedValue(loaded());
    db.markAll.mockResolvedValue({ data: [{ user_id: 'u-2', paid_at: 'T', paid_method: 'check', paid_on: '2026-11-30', paid_note: null }], error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.markAllPaid({ method: 'check', paidOn: '2026-11-30', note: null });
    });
    expect(db.markAll).toHaveBeenCalledWith('evt-1', { method: 'check', paidOn: '2026-11-30', note: null });
    expect(result.current.members![1]).toMatchObject({ paidAt: 'T', paidMethod: 'check', paidOn: '2026-11-30' });
    expect(result.current.members![0].paidMethod).toBe('zelle');
  });

  it('a database before 207 says the details are not there', async () => {
    db.payouts.mockResolvedValue(loaded(false));
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    expect(result.current.payoutDetailsSupported).toBe(false);
  });
});

/**
 * M1 (221): marking paid means "sent"; the payout closes when the member
 * confirms. The shares are locked while the client has not paid in full.
 */
describe('useEventMembers: sent, received, locked (221)', () => {
  const with221 = () => ({
    data: [
      { event_id: 'evt-1', user_id: 'u-1', fee: 250, paid_at: '2026-11-28T20:00:00Z', paid_method: 'zelle', paid_on: '2026-11-28', paid_note: null, received_at: null, received_by_member: false },
      { event_id: 'evt-1', user_id: 'u-2', fee: 250, ...none, received_at: null, received_by_member: false },
    ],
    error: null,
    detailsSupported: true,
    receiptsSupported: true,
  });

  it('a payout sent and not confirmed carries receivedAt null; before 221 it is left out', async () => {
    db.payouts.mockResolvedValue(with221());
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    expect(result.current.receiptsSupported).toBe(true);
    expect(result.current.members![0].receivedAt).toBeNull();
    cleanup();
    db.payouts.mockResolvedValue(loaded());
    const old = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(old.result.current.members?.length).toBe(2));
    expect(old.result.current.receiptsSupported).toBe(false);
    expect('receivedAt' in old.result.current.members![0]).toBe(false);
  });

  it('paying someone leaves the payout open until they confirm', async () => {
    db.payouts.mockResolvedValue(with221());
    db.payOne.mockResolvedValue({ data: { user_id: 'u-2', paid_at: 'T', paid_method: 'venmo', paid_on: '2026-11-30', paid_note: null }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.setPaid('u-2', true, { method: 'venmo', paidOn: '2026-11-30', note: null });
    });
    expect(result.current.members![1]).toMatchObject({ paidAt: 'T', paidMethod: 'venmo', receivedAt: null });
  });

  it('an admin paying their own share closes it at once', async () => {
    db.payouts.mockResolvedValue(with221());
    db.payOne.mockResolvedValue({ data: { user_id: 'u-2', paid_at: 'T', paid_method: 'cash', paid_on: '2026-11-30', paid_note: null }, error: null });
    const { result } = renderHook(() => useEventMembers({ ...opts, currentUserId: 'u-2' }));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.setPaid('u-2', true, { method: 'cash', paidOn: '2026-11-30', note: null });
    });
    expect(result.current.members![1].receivedAt).toBeTruthy();
  });

  // 12-20 #188: the server's own English sentence was printed as it came.
  it.each([
    ['22008', 'The payout date is out of range', 'Could not save the changes. Try again.'],
    ['42501', 'Only band admins can mark payouts', 'Could not save the changes. Only band admins can do this.'],
    [undefined, 'TypeError: Failed to fetch', 'Could not save the changes. Check your connection and try again.'],
  ])('a refusal is a plain sentence, never the server text (%s)', async (code, message, shown) => {
    db.payouts.mockResolvedValue(loaded());
    db.payOne.mockResolvedValue({ data: null, error: Object.assign(new Error(message), { code }) });
    db.markAll.mockResolvedValue({ data: [], error: Object.assign(new Error(message), { code }) });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => { await result.current.setPaid('u-2', true, { method: 'cash', paidOn: '2026-11-30', note: null }); });
    expect(result.current.markError).toBe(shown);
    await act(async () => { await result.current.markAllPaid({ method: 'cash', paidOn: '2026-11-30', note: null }); });
    expect(result.current.markError).toBe(shown);
  });

  it('the client has not paid in full: refused, the row goes back, the reason is in words', async () => {
    db.payouts.mockResolvedValue(with221());
    db.payOne.mockResolvedValue({ data: null, error: Object.assign(new Error('The client has not paid this gig in full yet'), { code: 'BW221' }) });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.setPaid('u-2', true, { method: 'cash', paidOn: '2026-11-30', note: null });
    });
    expect(ok).toBe(false);
    expect(result.current.members![1].paidAt).toBeNull();
    expect(result.current.markError).toMatch(/shares unlock/);
  });

  it('"Received" closes the viewer’s own payout', async () => {
    db.payouts.mockResolvedValue(with221());
    db.confirm.mockResolvedValue({ data: { event_id: 'evt-1', user_id: 'u-1', received_at: '2026-11-29T15:00:00Z', by_member: true }, error: null });
    const { result } = renderHook(() => useEventMembers({ ...opts, currentUserId: 'u-1' }));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.confirmReceived();
    });
    expect(ok).toBe(true);
    expect(db.confirm).toHaveBeenCalledWith('evt-1');
    expect(result.current.members![0].receivedAt).toBe('2026-11-29T15:00:00Z');
  });

  // 12-20 #176: a "Received" tapped by mistake on the gig is undone from the toast.
  it('"Received" offers Undo, which opens the payout again', async () => {
    db.payouts.mockResolvedValue(with221());
    db.confirm.mockResolvedValue({ data: { event_id: 'evt-1', user_id: 'u-1', received_at: '2026-11-29T15:00:00Z', by_member: true }, error: null });
    db.undo.mockResolvedValue({ error: null });
    db.toast.mockReset();
    const { result } = renderHook(() => useEventMembers({ ...opts, currentUserId: 'u-1' }));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.confirmReceived();
    });
    expect(db.toast).toHaveBeenCalledWith('Marked as received', 'success', expect.objectContaining({ label: 'Undo' }));
    const action = db.toast.mock.calls[0][2] as { onClick: () => Promise<void> };
    await act(async () => {
      await action.onClick();
    });
    expect(db.undo).toHaveBeenCalledWith('evt-1');
    expect(result.current.members![0].receivedAt).toBeNull();
  });

  // Review 12-21: the gig page's undo says what to do next.
  const received = async () => {
    db.payouts.mockResolvedValue(with221());
    db.confirm.mockResolvedValue({ data: { event_id: 'evt-1', user_id: 'u-1', received_at: '2026-11-29T15:00:00Z', by_member: true }, error: null });
    db.toast.mockReset();
    const hook = renderHook(() => useEventMembers({ ...opts, currentUserId: 'u-1' }));
    await waitFor(() => expect(hook.result.current.members?.length).toBe(2));
    await act(async () => {
      await hook.result.current.confirmReceived();
    });
    return { hook, undo: db.toast.mock.calls[0][2] as { onClick: () => Promise<void> } };
  };
  const lastToast = () => db.toast.mock.calls[db.toast.mock.calls.length - 1] as [string, string, { label: string; onClick: () => Promise<void> }?];

  it('an Undo the server refuses (too late) sends to an admin, with no Try again', async () => {
    const { hook, undo } = await received();
    db.undo.mockResolvedValue({ error: Object.assign(new Error('late'), { code: 'BW224' }) });
    await act(async () => {
      await undo.onClick();
    });
    expect(lastToast()).toEqual(['Couldn’t undo. Ask an admin of the band to fix it.', 'error']);
    expect(hook.result.current.members![0].receivedAt).toBe('2026-11-29T15:00:00Z');
  });

  it('an Undo that does not reach the server offers Try again, which undoes it', async () => {
    const { hook, undo } = await received();
    db.undo.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValueOnce({ error: null });
    await act(async () => {
      await undo.onClick();
    });
    const [msg, , retry] = lastToast();
    expect(msg).toBe('Couldn’t undo. Try again.');
    await act(async () => {
      await retry!.onClick();
    });
    expect(db.undo).toHaveBeenCalledTimes(2);
    expect(hook.result.current.members![0].receivedAt).toBeNull();
  });

  it('Try again finds nothing left to undo (the first one went through): it reads as undone', async () => {
    const { hook, undo } = await received();
    db.undo.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValueOnce({ error: Object.assign(new Error('none'), { code: 'P0002' }) });
    await act(async () => {
      await undo.onClick();
    });
    await act(async () => {
      await lastToast()[2]!.onClick();
    });
    expect(lastToast()[0]).toBe('Couldn’t undo. Try again.');
    expect(db.toast).toHaveBeenCalledTimes(2);
    expect(hook.result.current.members![0].receivedAt).toBeNull();
  });

  it('an admin closes a payout nobody confirmed: paid, and marked as closed by an admin', async () => {
    db.payouts.mockResolvedValue(with221());
    db.close.mockResolvedValue({ data: { event_id: 'evt-1', user_id: 'u-1', received_at: '2026-12-30T10:00:00Z', by_member: false, by_admin: true }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.closeUnconfirmed('u-1');
    });
    expect(ok).toBe(true);
    expect(db.close).toHaveBeenCalledWith('evt-1', 'u-1');
    expect(result.current.members![0]).toMatchObject({ receivedAt: '2026-12-30T10:00:00Z', closedByAdmin: true });
    expect(result.current.closing).toBeNull();
  });

  it('the musician confirmed in the meantime: the row shows their confirmation, not an admin close', async () => {
    db.payouts.mockResolvedValue(with221());
    db.close.mockResolvedValue({ data: { event_id: 'evt-1', user_id: 'u-1', received_at: '2026-12-29T10:00:00Z', by_member: true, by_admin: false }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.closeUnconfirmed('u-1');
    });
    expect(result.current.members![0]).toMatchObject({ receivedAt: '2026-12-29T10:00:00Z', closedByAdmin: false });
  });

  it('too early, or the server did not answer: the payout stays open and the reason is in words', async () => {
    db.payouts.mockResolvedValue(with221());
    db.close.mockResolvedValue({ data: null, error: Object.assign(new Error('A payout can be closed 30 days after it was sent'), { code: 'BW222' }) });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.closeUnconfirmed('u-1');
    });
    expect(ok).toBe(false);
    expect(result.current.members![0].receivedAt).toBeNull();
    expect(result.current.markError).toMatch(/30 days/);
    db.close.mockResolvedValue({ data: null, error: new Error('offline') });
    await act(async () => {
      await result.current.closeUnconfirmed('u-1');
    });
    expect(result.current.members![0].receivedAt).toBeNull();
    expect(result.current.markError).toMatch(/connection/);
  });

  // Codex audit 12-17 (02 #5), migration 261: the server refuses to close a
  // payout the musician flagged as not arrived (BW223).
  it('flagged as not arrived: the payout stays open and the reason is in words', async () => {
    db.payouts.mockResolvedValue(with221());
    db.close.mockResolvedValue({ data: null, error: Object.assign(new Error('The musician says this payout has not arrived'), { code: 'BW223' }) });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.closeUnconfirmed('u-1');
    });
    expect(ok).toBe(false);
    expect(result.current.members![0].receivedAt).toBeNull();
    expect(result.current.markError).toBe('The musician says this payout hasn’t arrived. Send it again before you close it.');
  });

  it('a payout closed by an admin loads as closed by an admin', async () => {
    const data = with221();
    Object.assign(data.data[0], { received_at: '2026-12-30T10:00:00Z', closed_by_admin: true });
    db.payouts.mockResolvedValue(data);
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    expect(result.current.members![0]).toMatchObject({ receivedAt: '2026-12-30T10:00:00Z', closedByAdmin: true });
    expect(result.current.members![1].closedByAdmin).toBeFalsy();
  });

  it('a "Received" that does not reach the server leaves the payout open', async () => {
    db.payouts.mockResolvedValue(with221());
    db.confirm.mockResolvedValue({ data: null, error: new Error('offline') });
    const { result } = renderHook(() => useEventMembers({ ...opts, currentUserId: 'u-1' }));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.confirmReceived();
    });
    expect(result.current.members![0].receivedAt).toBeNull();
    expect(result.current.markError).toBeTruthy();
  });

  it('unmarking a payout takes its confirmation away too', async () => {
    const data = with221();
    data.data[0].received_at = '2026-11-29T15:00:00Z' as never;
    db.payouts.mockResolvedValue(data);
    db.setOne.mockResolvedValue({ data: { user_id: 'u-1', ...none }, error: null });
    const { result } = renderHook(() => useEventMembers(opts));
    await waitFor(() => expect(result.current.members?.length).toBe(2));
    await act(async () => {
      await result.current.setPaid('u-1', false);
    });
    expect(db.setOne).toHaveBeenCalledWith('evt-1', 'u-1', false);
    expect(result.current.members![0]).toMatchObject({ paidAt: null, receivedAt: null });
  });
});
