import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

// What the app keeps in memory for a band or a link, when the account on the
// device changes before or after the answer.
const h = vi.hoisted(() => ({
  notes: [] as ((v: unknown) => void)[],
  claims: [] as ((v: unknown) => void)[],
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));
vi.mock('@/lib/services/rehearsalNotes', () => ({
  fetchOpenBandNotes: vi.fn(() => new Promise((r) => { h.notes.push(r); })),
  fetchMyHiddenNotes: vi.fn(async () => null),
  saveNote: vi.fn(), deleteNote: vi.fn(), setPractised: vi.fn(), setNoteOk: vi.fn(), setNoteHidden: vi.fn(),
}));
vi.mock('@/lib/livePackStore', () => ({ openBandNotesFromPacks: vi.fn(async () => null) }));
vi.mock('@/lib/services/deputies', () => ({ claimDeputy: vi.fn(() => new Promise((r) => { h.claims.push(r); })) }));

import { useBandNotes } from '@/app/components/event/useBandNotes';
import { claimPendingDeputyToken, resetDeputyClaimForTests, savePendingDeputyToken, useDeputyClaim } from '../deputyClaim';
import { setDeviceAccount, __resetDeviceAccount } from '../deviceAccount';

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const note = { id: 'n1', bandId: 'b1', body: 'Lena: watch the bridge' };
const TOKEN = 'a'.repeat(64);

beforeEach(() => {
  localStorage.clear();
  h.notes.length = 0;
  h.claims.length = 0;
  resetDeputyClaimForTests();
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  cleanup();
  __resetDeviceAccount();
});

describe('kept in memory for the account that asked', () => {
  it('a band’s open notes: B asks for their own, also when A’s answer comes late', async () => {
    const mine = renderHook(() => useBandNotes('b1', 'A'));
    await settle();
    mine.unmount();
    setDeviceAccount('B');
    await act(async () => { h.notes[0]([note]); });
    const theirs = renderHook(() => useBandNotes('b1', 'B'));
    await settle();
    expect(h.notes).toHaveLength(2);
    expect(theirs.result.current.notes).toEqual([]);
  });

  it('a sub-gig link A opened: B is not told its result', async () => {
    savePendingDeputyToken(TOKEN);
    const claim = renderHook(() => useDeputyClaim());
    let run: Promise<unknown> = Promise.resolve();
    await act(async () => { run = claimPendingDeputyToken(); });
    setDeviceAccount('B');
    await act(async () => { h.claims[0]({ data: { status: 'linked' }, error: null }); await run; });
    expect(claim.result.current.result).toBeNull();
  });

  it('a result A already had goes with A', async () => {
    savePendingDeputyToken(TOKEN);
    const claim = renderHook(() => useDeputyClaim());
    await act(async () => { const run = claimPendingDeputyToken(); h.claims[0]({ data: { status: 'linked' }, error: null }); await run; });
    expect(claim.result.current.result).toEqual({ status: 'linked' });
    await act(async () => { setDeviceAccount(null); });
    expect(claim.result.current.result).toBeNull();
  });
});
