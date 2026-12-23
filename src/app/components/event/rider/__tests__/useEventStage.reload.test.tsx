/**
 * The rider is read again when the venue's answer is tapped with the gig open
 * already: a read that fails (weak signal) leaves what is on the page.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const db = vi.hoisted(() => ({ fail: false, version: 1 }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));
vi.mock('../useBandRider', async (orig) => ({ ...(await orig<object>()), useBandRiderOf: () => ({ rider: null, terms: '', available: true }) }));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<object>()),
  getEventStage: vi.fn(async () => (db.fail ? { data: null, error: new Error('down') } : { data: { data: { items: [] }, saved: true, revision: 1, updatedAt: null, agreedResetAt: null }, error: null })),
  saveEventStageChecked: vi.fn(async (_e: string, _b: string, stage: object) => ({ status: 'saved', revision: 1, stage })),
  getEventRider: vi.fn(async () => (db.fail ? { data: null, error: new Error('down') } : { data: { id: 'c-1', title: 'Rider', version: db.version, status: 'sent', sentAt: '2026-12-20', viewedAt: null }, error: null })),
}));

import { useEventStage } from '../useEventStage';

const opts = { eventId: 'evt-1', bandId: 'band-1', eventTitle: 'Rooftop wedding', lineup: [], isAdmin: true, units: 'ft' } as unknown as Parameters<typeof useEventStage>[0];

afterEach(() => {
  cleanup();
  Object.assign(db, { fail: false, version: 1 });
});

describe('useEventStage reload', () => {
  it('a failed read keeps the rider and the stage; the next good one replaces them', async () => {
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.rider?.version).toBe(1));
    const ended = vi.fn();
    db.fail = true;
    act(() => void Promise.resolve(result.current.reload()).then(ended));
    await waitFor(() => expect(ended).toHaveBeenCalledTimes(1));
    expect(result.current.rider?.version).toBe(1);
    expect(result.current.saved).toBe(true);
    expect(result.current.error).toBeNull();
    Object.assign(db, { fail: false, version: 2 });
    act(() => void result.current.reload());
    await waitFor(() => expect(result.current.rider?.version).toBe(2));
  });

  it('the first read failing still says so', async () => {
    db.fail = true;
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.error).toBeTruthy());
  });

  it('a stage saved after a failed first read stays when the next read fails too', async () => {
    db.fail = true;
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.save({ mixer: 'XR18' } as never);
    });
    expect(result.current.saved).toBe(true);
    const ended = vi.fn();
    act(() => void Promise.resolve(result.current.reload()).then(ended));
    await waitFor(() => expect(ended).toHaveBeenCalled());
    expect(result.current.saved).toBe(true);
    expect(result.current.stage?.mixer).toBe('XR18');
  });

  it('says whether the read landed; switched off and on again, a failed read says so', async () => {
    const { result, rerender } = renderHook((o: typeof opts) => useEventStage(o), { initialProps: opts });
    await waitFor(() => expect(result.current.rider).toBeTruthy());
    const ended = vi.fn();
    act(() => void Promise.resolve(result.current.reload()).then(ended));
    await waitFor(() => expect(ended).toHaveBeenLastCalledWith(true));
    db.fail = true;
    act(() => void Promise.resolve(result.current.reload()).then(ended));
    await waitFor(() => expect(ended).toHaveBeenLastCalledWith(false));
    rerender({ ...opts, disabled: true });
    rerender(opts);
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.saved).toBe(false);
  });
});
