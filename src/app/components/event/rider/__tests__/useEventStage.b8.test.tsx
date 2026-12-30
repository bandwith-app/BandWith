/**
 * Block 8 "Stage and rider" in the gig's stage hook (Dec 20 feedback 258,
 * 259, 260): what is saved, in which order, and what the screen is told.
 * - 258: Share link first saves the suggested stage, then shares; a stage
 *   that could not be saved is never shared.
 * - 259: a stage changed after the venue agreed (the server's mark, 300) is
 *   "changed after the venue agreed"; Send the new version makes the next
 *   rider version and shares it.
 * - 260: a save over another admin's change writes nothing and offers both;
 *   "Use mine" writes my changes over theirs, keeping theirs elsewhere.
 */
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';
import { setDeviceAccount } from '@/lib/deviceAccount';
import { keepRefused, readRefusedLiveOps } from '@/lib/liveOutbox';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { asStageData, toStageRow, type StageData } from '@/lib/stagePlot';

const calls: string[] = [];
const svc = vi.hoisted(() => ({
  getEventStage: vi.fn(),
  getEventRider: vi.fn(),
  riderShareLink: vi.fn(),
  saveEventStage: vi.fn(),
  saveEventStageChecked: vi.fn(),
  newRiderVersion: vi.fn(),
}));
vi.mock('@/lib/services/eventStage', async (orig) => ({ ...(await orig<object>()), ...svc }));
vi.mock('@/lib/services/bandStage', () => ({
  getBandStage: vi.fn(async () => ({ data: null, error: null, available: true, mixes: true })),
  getBandTerms: vi.fn(async () => ({ data: '', error: null })),
  saveBandStage: vi.fn(async () => ({ error: null })),
}));
const share = vi.hoisted(() => ({ shareLink: vi.fn(), shareFile: vi.fn() }));
vi.mock('@/lib/nativeFiles', () => share);
vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<object>()),
  markRiderSent: vi.fn(async (id: string) => ({ data: { id, status: 'sent', sent_at: '2026-12-21T15:00:00Z' }, error: null })),
}));

import { mergeMine, useEventStage } from '../useEventStage';

const PLOT = { id: 'p1', name: 'Full band', widthM: 7.3, depthM: 4.9, items: [] };
const stored: StageData = { plots: [PLOT], inputs: [], mixer: 'XR18', bandBrings: ['PA'], venueProvides: ['Power'], venueAgreed: false, showInfo: {}, monitorMixes: [] };
const EMPTY: StageData = { plots: [], inputs: [], mixer: '', bandBrings: [], venueProvides: [], venueAgreed: false, showInfo: {}, monitorMixes: [] };
const rider = { id: 'r1', title: 'Technical rider', version: 3, status: 'sent', sentAt: '2026-12-01T15:00:00Z', viewedAt: null, answer: null };
const lineup = [
  { name: 'Leo M.', instrument: 'vocals' },
  { name: 'Marta C.', instrument: 'drums' },
];
const opts = { eventId: 'gig-1', bandId: 'band-1', eventTitle: 'Rooftop Session', lineup, isAdmin: true, units: 'imperial' as const };

beforeEach(() => {
  // Nothing left waiting by the test before; who is signed in is known.
  localStorage.clear();
  setOfflineQueueUser('u-1');
  calls.length = 0;
  vi.clearAllMocks();
  svc.getEventRider.mockResolvedValue({ data: rider, error: null });
  svc.riderShareLink.mockImplementation(async () => {
    calls.push('link');
    return { data: 'https://app.bandwith.fun/rider.html?t=x', error: null };
  });
  share.shareLink.mockImplementation(async () => {
    calls.push('share');
    return 'shared';
  });
  svc.saveEventStageChecked.mockImplementation(async (_e: string, _b: string, stage: StageData) => {
    calls.push('save');
    return { status: 'saved', revision: 1, stage };
  });
});

describe('258: share the link of a suggested stage', () => {
  it('saves the stage the admin sees, then shares the link', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: EMPTY, saved: false, updatedAt: null, revision: null, agreedResetAt: null }, error: null });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(svc.getEventStage).toHaveBeenCalled());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isSuggestion).toBe(true);
    const shown = result.current.stage!;
    expect(shown.plots.length).toBeGreaterThan(0);
    let res: string | undefined;
    await act(async () => {
      res = await result.current.shareRiderLink();
    });
    expect(res).toBe('shared');
    expect(calls).toEqual(['save', 'link', 'share']);
    expect(svc.saveEventStageChecked.mock.calls[0][2]).toMatchObject({ plots: shown.plots, inputs: shown.inputs });
    expect(result.current.isSuggestion).toBe(false);
  });

  it('a stage that could not be saved is not shared', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: EMPTY, saved: false, updatedAt: null, revision: null, agreedResetAt: null }, error: null });
    svc.saveEventStageChecked.mockImplementation(async () => {
      calls.push('save');
      return { status: 'failed', error: Object.assign(new Error('refused'), { code: '42501' }) };
    });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(svc.getEventStage).toHaveBeenCalled());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isSuggestion).toBe(true);
    let res: string | undefined;
    await act(async () => {
      res = await result.current.shareRiderLink();
    });
    expect(res).toBe('failed');
    expect(calls).toEqual(['save']);
  });
});

describe('259: changed after the venue agreed', () => {
  it('the server mark after the answer says so; Send the new version makes v4 and shares it', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 7, agreedResetAt: '2026-12-12T10:00:00Z' }, error: null });
    svc.getEventRider.mockResolvedValue({ data: { ...rider, answer: { answer: 'ok', version: 3, at: '2026-12-10T15:00:00Z' } }, error: null });
    svc.newRiderVersion.mockImplementation(async () => {
      calls.push('version');
      return { data: { ...rider, version: 4, status: 'draft', sentAt: null, answer: null }, error: null };
    });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.changedAfterAgreed).toBe(true));
    let res: string | undefined;
    await act(async () => {
      res = await result.current.sendNewVersion!();
    });
    expect(res).toBe('shared');
    expect(calls).toEqual(['version', 'link', 'share']);
    expect(result.current.rider?.version).toBe(4);
  });

  it('an answer given after the change counts instead', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 7, agreedResetAt: '2026-12-12T10:00:00Z' }, error: null });
    svc.getEventRider.mockResolvedValue({ data: { ...rider, answer: { answer: 'changes', version: 3, at: '2026-12-13T15:00:00Z' } }, error: null });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.rider?.answer?.answer).toBe('changes'));
    expect(result.current.changedAfterAgreed).toBe(false);
  });
});

describe('260: two admins on the same stage', () => {
  it('a save over the other change writes nothing, keeps mine, and "Use mine" writes my change over theirs', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    const theirs: StageData = { ...stored, mixer: 'X32', bandBrings: ['PA', 'Lights'], venueAgreed: true };
    svc.saveEventStageChecked.mockImplementationOnce(async () => {
      calls.push('save');
      return { status: 'conflict', theirs, revision: 6, by: 'u-marta', byName: 'Marta Reyes' };
    });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.mixer).toBe('XR18'));
    const mine = { ...stored, venueProvides: ['Power', 'Two wedges'] };
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save(mine);
    });
    expect(ok).toBe(false);
    expect(svc.saveEventStageChecked.mock.calls[0][3]).toBe(4);
    expect(result.current.conflict).toMatchObject({ byName: 'Marta Reyes', mine, theirs });
    // Nothing of theirs was overwritten by the screen.
    expect(result.current.stage?.mixer).toBe('X32');

    await act(async () => {
      ok = await result.current.resolveConflict!('mine');
    });
    expect(ok).toBe(true);
    const [, , merged, expected] = svc.saveEventStageChecked.mock.calls[1];
    expect(expected).toBe(6);
    // My line over their stage: their mixer, list and the venue's answer stay.
    expect(merged).toMatchObject({ mixer: 'X32', bandBrings: ['PA', 'Lights'], venueAgreed: true, venueProvides: ['Power', 'Two wedges'] });
    expect(result.current.conflict).toBeNull();
  });

  it('two saves of one tap (Save, then + New layout) each go over the latest revision', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    let rev = 4;
    svc.saveEventStageChecked.mockImplementation(async (_e: string, _b: string, _s: StageData, expected: number | null) =>
      expected === rev ? { status: 'saved', revision: ++rev } : { status: 'conflict', theirs: stored, revision: rev, by: 'me', byName: null, agreedResetAt: null },
    );
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.mixer).toBe('XR18'));
    let a: boolean | undefined;
    let b: boolean | undefined;
    await act(async () => {
      const save = result.current.save;
      a = await save({ ...stored, mixer: 'X32' });
      b = await save({ ...stored, mixer: 'X32', bandBrings: ['PA', 'Lights'] });
    });
    expect([a, b]).toEqual([true, true]);
    expect(svc.saveEventStageChecked.mock.calls.map((c) => c[3])).toEqual([4, 5]);
    expect(result.current.conflict ?? null).toBeNull();
  });

  it('Save then + New layout on an agreed stage keeps it not confirmed (the stale tick is not sent)', async () => {
    const agreed: StageData = { ...stored, venueAgreed: true };
    svc.getEventStage.mockResolvedValue({ data: { data: agreed, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    // The server turns the agreement off: the plot changed after it.
    svc.saveEventStageChecked.mockResolvedValueOnce({ status: 'saved', revision: 5, venueAgreed: false, agreedResetAt: '2026-12-21T18:00:00Z' });
    svc.saveEventStageChecked.mockResolvedValueOnce({ status: 'saved', revision: 6, venueAgreed: false, agreedResetAt: '2026-12-21T18:00:00Z' });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.venueAgreed).toBe(true));
    const wider = { ...agreed, plots: [{ ...PLOT, widthM: 12.2 }] };
    await act(async () => {
      await result.current.save(wider);
      // + New layout starts from the stage as the server stored it.
      const now = result.current.stored!()!;
      expect(now.venueAgreed).toBe(false);
      await result.current.save({ ...now, plots: [...now.plots, { ...PLOT, id: 'p2', name: 'Trio 2' }] });
    });
    // The first save left the tick alone, so neither sends it.
    expect(svc.saveEventStageChecked.mock.calls.map((c) => c[4])).toEqual([false, false]);
    expect(result.current.stage?.venueAgreed).toBe(false);
  });

  it('a second try after closing the question still knows which sections are mine', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    const theirs: StageData = { ...stored, mixer: 'X32', venueAgreed: true };
    svc.saveEventStageChecked.mockImplementation(async () => ({ status: 'conflict', theirs, revision: 5, by: 'u-marta', byName: 'Marta Reyes', agreedResetAt: null }));
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.mixer).toBe('XR18'));
    // The sheet was filled when it opened: the old mixer, my new venue list.
    const mine = { ...stored, venueProvides: ['Power', 'Two wedges'] };
    await act(async () => {
      await result.current.save(mine);
    });
    act(() => result.current.closeConflict!());
    // Try again from the same open sheet: still the old mixer and no tick.
    await act(async () => {
      await result.current.save(mine);
    });
    expect(result.current.conflict?.mineChanged).toEqual(['venueProvides']);
    act(() => result.current.closeConflict!());
    // Or an editor opened after their change: their mixer and tick, my list.
    await act(async () => {
      await result.current.save({ ...theirs, venueProvides: mine.venueProvides }, theirs);
    });
    expect(result.current.conflict?.mineChanged).toEqual(['venueProvides']);
    // The stale "not agreed" of the sheet is never sent as a change.
    expect(svc.saveEventStageChecked.mock.calls.map((c) => c[4])).toEqual([false, false, false]);
    svc.saveEventStageChecked.mockImplementation(async (_e: string, _b: string, s: StageData) => ({ status: 'saved', revision: 6, stage: s }));
    await act(async () => {
      await result.current.resolveConflict!('mine');
    });
    const calls = svc.saveEventStageChecked.mock.calls;
    const merged = calls[calls.length - 1][2] as StageData;
    // Marta's mixer and the venue's agreement stay; my list goes in.
    expect(merged).toMatchObject({ mixer: 'X32', venueAgreed: true, venueProvides: ['Power', 'Two wedges'] });
  });

  it('a first save that meets another admin\'s stage: Use mine keeps their stage and the venue\'s answer', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: EMPTY, saved: false, updatedAt: null, revision: null, agreedResetAt: null }, error: null });
    const theirs: StageData = { ...stored, mixer: 'X32', bandBrings: ['PA', 'Lights'], venueAgreed: true };
    svc.saveEventStageChecked.mockResolvedValueOnce({ status: 'conflict', theirs, revision: 3, by: 'u-marta', byName: 'Marta Reyes', agreedResetAt: null });
    svc.saveEventStageChecked.mockImplementation(async (_e: string, _b: string, s: StageData) => ({ status: 'saved', revision: 4, stage: s }));
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const shown = result.current.stage!;
    // I only changed the venue list on the suggestion.
    await act(async () => {
      await result.current.save({ ...shown, venueProvides: ['Power', 'Two wedges'] });
    });
    expect(result.current.conflict?.mineChanged).toEqual(['venueProvides']);
    await act(async () => {
      await result.current.resolveConflict!('mine');
    });
    const calls = svc.saveEventStageChecked.mock.calls;
    const merged = calls[calls.length - 1][2] as StageData;
    expect(merged).toMatchObject({ mixer: 'X32', bandBrings: ['PA', 'Lights'], venueAgreed: true, venueProvides: ['Power', 'Two wedges'] });
  });

  it('an editor opened after their change: setting a section back to the old value is mine', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    const theirs: StageData = { ...stored, mixer: 'X32', venueAgreed: true };
    svc.saveEventStageChecked.mockImplementation(async () => ({ status: 'conflict', theirs, revision: 5, by: 'u-marta', byName: 'Marta Reyes', agreedResetAt: null }));
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.mixer).toBe('XR18'));
    await act(async () => {
      await result.current.save({ ...stored, venueProvides: ['Power', 'Two wedges'] });
    });
    act(() => result.current.closeConflict!());
    // A new sheet, filled from their stage: I put the mixer back to XR18 and untick.
    await act(async () => {
      await result.current.save({ ...theirs, mixer: 'XR18', venueAgreed: false }, theirs);
    });
    expect(result.current.conflict?.mineChanged).toEqual(['mixer', 'venueAgreed']);
    expect(svc.saveEventStageChecked.mock.calls[1][4]).toBe(true);
    svc.saveEventStageChecked.mockImplementation(async (_e: string, _b: string, st: StageData) => ({ status: 'saved', revision: 6, stage: st }));
    await act(async () => {
      await result.current.resolveConflict!('mine');
    });
    const calls = svc.saveEventStageChecked.mock.calls;
    expect(calls[calls.length - 1][2]).toMatchObject({ mixer: 'XR18', venueAgreed: false });
  });

  it('Use mine merges layouts, channels and mixes one by one', () => {
    const trio = { ...PLOT, id: 'p2', name: 'Trio' };
    const from: StageData = { ...stored, plots: [PLOT, trio] };
    // I made Full band wider.
    const mine: StageData = { ...from, plots: [{ ...PLOT, widthM: 9 }, trio] };
    // Marta renamed Trio and added Duo.
    const theirs: StageData = { ...from, plots: [PLOT, { ...trio, name: 'Trio (acoustic)' }, { ...PLOT, id: 'p3', name: 'Duo' }] };
    const out = mergeMine(from, mine, theirs);
    expect(out.plots.map((p) => [p.id, p.name, p.widthM])).toEqual([
      ['p1', PLOT.name, 9],
      ['p2', 'Trio (acoustic)', PLOT.widthM],
      ['p3', 'Duo', PLOT.widthM],
    ]);
    // Channel details she added stay when none existed as my editor opened.
    const noDetails: StageData = { ...stored, inputs: [{ id: 'c1', source: 'Kick', mic: 'Beta 52', kind: 'mic', who: 'Leo' }] as StageData['inputs'] };
    const hers: StageData = { ...noDetails, inputDetails: { c1: { phantom: true } } as StageData['inputDetails'] };
    const myInputs: StageData = { ...noDetails, inputs: [...noDetails.inputs, { id: 'c2', source: 'Snare', mic: 'SM57', kind: 'mic', who: 'Leo' }] as StageData['inputs'], inputDetails: {} };
    expect(mergeMine(noDetails, myInputs, hers).inputDetails).toEqual({ c1: { phantom: true } });
    // A first save from a suggestion (new ids): my edited layouts replace, never sit next to, hers.
    const suggested: StageData = { ...stored, plots: [{ ...PLOT, id: 's1' }] };
    const first = mergeMine(suggested, { ...suggested, plots: [{ ...PLOT, id: 's1', widthM: 9 }] }, theirs, true);
    expect(first.plots.map((p) => p.id)).toEqual(['s1']);
    // Not a first save (theirs rebuilt with new ids): theirs stay, mine is added by id.
    const later = mergeMine(suggested, { ...suggested, plots: [{ ...PLOT, id: 's1', widthM: 9 }] }, theirs);
    expect(later.plots.map((p) => p.id)).toEqual([...theirs.plots.map((p) => p.id), 's1']);
    // Deleting a layout I had removes it, keeps hers.
    const del = mergeMine(from, { ...from, plots: [PLOT] }, theirs);
    expect(del.plots.map((p) => p.id)).toEqual(['p1', 'p3']);
  });

  it('"Use theirs" keeps their stage and drops my edit', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    const theirs: StageData = { ...stored, mixer: 'X32' };
    svc.saveEventStageChecked.mockImplementationOnce(async () => ({ status: 'conflict', theirs, revision: 5, by: null, byName: null }));
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.stage?.mixer).toBe('XR18'));
    await act(async () => {
      await result.current.save({ ...stored, mixer: 'SQ5' });
    });
    await act(async () => {
      await result.current.resolveConflict!('theirs');
    });
    expect(svc.saveEventStageChecked).toHaveBeenCalledTimes(1);
    expect(result.current.stage?.mixer).toBe('X32');
    expect(result.current.conflict).toBeNull();
  });
});

describe('260: a save that landed but whose reply was lost', () => {
  const load = { data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null };
  const conflictWith = (theirs: StageData) => ({ status: 'conflict', theirs, revision: 5, by: 'me', byName: 'Leo M.', agreedResetAt: null });

  it('the second try takes the stored stage and revision, with no question about my own save', async () => {
    svc.getEventStage.mockResolvedValue(load);
    const next = { ...stored, bandBrings: ['PA', 'Lights'] };
    svc.saveEventStageChecked
      .mockResolvedValueOnce({ status: 'failed', error: Object.assign(new Error('refused'), { code: '42501' }) })
      .mockResolvedValueOnce(conflictWith(next));
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.saved).toBe(true));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save(next, stored, 4);
    });
    expect(ok).toBe(false);
    await act(async () => {
      ok = await result.current.save(next, stored, 4);
    });
    expect(ok).toBe(true);
    expect(result.current.conflict ?? null).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.storedRevision!()).toBe(5);
    expect(result.current.stage!.bandBrings).toEqual(['PA', 'Lights']);
  });
});

describe('260: a lost reply, compared in the form the database keeps', () => {
  const load = { data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null };
  const drums = { id: 'dr', kind: 'player' as const, code: 'DR', x: 0.5, y: 0.2 };
  const riser = { id: 'ri', kind: 'riser' as const, x: 0.5, y: 0.2, widthM: 2.4, depthM: 2.4 };
  const power = { id: 'pw', kind: 'power' as const, x: 0.1, y: 0.1, count: 1 };
  it.each([
    ['a dragged item keeps more decimals than are stored', [{ ...drums, x: 0.512345678 }]],
    ['risers and power drops come back after the other items', [riser, power, drums]],
  ])('%s: no question about my own save', async (_name, items) => {
    svc.getEventStage.mockResolvedValue(load);
    const next: StageData = { ...stored, plots: [{ ...PLOT, items }] };
    const kept = asStageData(toStageRow(next));
    svc.saveEventStageChecked
      .mockResolvedValueOnce({ status: 'failed', error: Object.assign(new Error('refused'), { code: '42501' }) })
      .mockResolvedValueOnce({ status: 'conflict', theirs: kept, revision: 5, by: 'me', byName: 'Leo M.', agreedResetAt: null });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.saved).toBe(true));
    await act(async () => {
      await result.current.save(next, stored, 4);
    });
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save(next, stored, 4);
    });
    expect(ok).toBe(true);
    expect(result.current.conflict ?? null).toBeNull();
    expect(result.current.storedRevision!()).toBe(5);
  });
});

describe("260: a suggestion saved or shared while another admin saved the gig's first stage", () => {
  const unsaved = { data: { data: EMPTY, saved: false, updatedAt: null, revision: null, agreedResetAt: null }, error: null };
  const martas: StageData = { ...EMPTY, mixer: 'X32' };
  const conflictWith = (theirs: StageData) => ({ status: 'conflict', theirs, revision: 0, by: 'u-marta', byName: 'Marta Reyes', agreedResetAt: null });
  const suggested = async () => {
    svc.getEventStage.mockResolvedValue(unsaved);
    const hook = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(hook.result.current.isSuggestion && !hook.result.current.loading).toBe(true));
    return hook.result;
  };

  it('Share asks, and no link goes to the venue', async () => {
    svc.saveEventStageChecked.mockResolvedValue(conflictWith(martas));
    const result = await suggested();
    let res: string | undefined;
    await act(async () => {
      res = await result.current.shareRiderLink();
    });
    expect(res).toBe('failed');
    expect(calls).toEqual([]);
    expect(result.current.conflict).toMatchObject({ byName: 'Marta Reyes' });
  });

  it('SAVE asks: the suggestion was not saved', async () => {
    svc.saveEventStageChecked.mockResolvedValue(conflictWith(martas));
    const result = await suggested();
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save(result.current.stage!);
    });
    expect(ok).toBe(false);
    expect(result.current.conflict).toMatchObject({ byName: 'Marta Reyes' });
  });

  it('my own first save, its reply lost, still asks nothing', async () => {
    const result = await suggested();
    const shown = result.current.stage!;
    svc.saveEventStageChecked
      .mockResolvedValueOnce({ status: 'failed', error: Object.assign(new Error('refused'), { code: '42501' }) })
      .mockResolvedValueOnce(conflictWith(asStageData(toStageRow(shown))));
    await act(async () => {
      await result.current.save(shown);
    });
    let res: string | undefined;
    await act(async () => {
      res = await result.current.shareRiderLink();
    });
    expect(res).toBe('shared');
    expect(result.current.conflict ?? null).toBeNull();
  });
});

describe('307: the first read failed, then this screen saves', () => {
  const failed = async () => {
    svc.getEventStage.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useEventStage({ ...opts, eventCreatedAt: '2026-11-02T10:00:00Z' }));
    await waitFor(() => expect(result.current.settled).toBe(true));
    expect([result.current.stageRead, result.current.edited]).toEqual([false, false]);
    return result;
  };
  it('saved: the stage is known, and this gig’s own', async () => {
    const result = await failed();
    await act(async () => void (await result.current.save(stored)));
    expect([result.current.stageRead, result.current.edited]).toEqual([true, true]);
  });
  it('another admin’s met instead: the same', async () => {
    const result = await failed();
    svc.saveEventStageChecked.mockResolvedValue({ status: 'conflict', theirs: stored, revision: 2, by: 'u-2', byName: 'Marta Reyes', agreedResetAt: null });
    await act(async () => void (await result.current.save({ ...stored, mixer: 'X32' })));
    expect([result.current.stageRead, result.current.edited]).toEqual([true, true]);
  });
});

describe('offline, Dec 24: a stage saved with no signal', () => {
  it('stays on this device, is shown as waiting, and is never shared before it is sent', async () => {
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 4, agreedResetAt: null }, error: null });
    svc.saveEventStageChecked.mockResolvedValue({ status: 'failed', error: new Error('Failed to fetch') });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.saved).toBe(true));
    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.save({ ...stored, mixer: 'X32' });
    });
    expect(ok).toBe(true);
    expect(result.current.waiting).toBe(true);
    expect(result.current.error).toBeNull();
    expect(result.current.stage?.mixer).toBe('X32');
    let shared: string | undefined;
    await act(async () => {
      shared = await result.current.shareRiderLink();
    });
    expect(shared).toBe('failed');
    expect(svc.riderShareLink).not.toHaveBeenCalled();
    // Opened again before it is sent: still the version saved here.
    const again = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(again.result.current.waiting).toBe(true));
    expect(again.result.current.stage?.mixer).toBe('X32');
  });

  it('refused because Marta changed it, question closed: another edit does not take mine out of "Not saved"; saved with mine in it, it goes', async () => {
    setDeviceAccount('u-1');
    const theirs: StageData = { ...stored, mixer: 'X32' };
    svc.getEventStage.mockResolvedValue({ data: { data: theirs, saved: true, updatedAt: null, revision: 6, agreedResetAt: null }, error: null });
    const payload = { eventId: 'gig-1', bandId: 'band-1', next: { ...stored, mixer: 'M32' }, expected: 4, from: stored };
    keepRefused('u-1', { kind: 'action', what: 'stage', eventId: 'gig-1', title: 'Rooftop Session', entry: 'm1', mutation: { type: 'save_stage', payload } } as never, 'refused', 'changed');
    svc.saveEventStageChecked.mockResolvedValueOnce({ status: 'conflict', theirs, revision: 6, by: 'u-marta', byName: 'Marta Reyes' });
    const { result } = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(result.current.conflict).toBeTruthy());
    act(() => result.current.closeConflict!());
    await act(async () => void (await result.current.save({ ...theirs, bandBrings: ['PA', 'Lights'] }, theirs)));
    expect(readRefusedLiveOps('u-1')).toHaveLength(1);
    // Saved with my change in it: nothing is left to decide.
    await act(async () => void (await result.current.save({ ...theirs, mixer: 'M32' }, theirs)));
    expect(readRefusedLiveOps('u-1')).toHaveLength(0);
  });

  it('only looked at (the list’s preview), a refused save is not sent again behind a question nobody sees', async () => {
    setDeviceAccount('u-1');
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 6, agreedResetAt: null }, error: null });
    const payload = { eventId: 'gig-1', bandId: 'band-1', next: { ...stored, mixer: 'M32' }, expected: 4, from: stored };
    keepRefused('u-1', { kind: 'action', what: 'stage', eventId: 'gig-1', title: 'Rooftop Session', entry: 'm1', mutation: { type: 'save_stage', payload } } as never, 'refused', 'changed');
    const { result } = renderHook(() => useEventStage({ ...opts, preview: true }));
    await waitFor(() => expect(result.current.settled).toBe(true));
    await act(async () => {});
    expect(svc.saveEventStageChecked).not.toHaveBeenCalled();
    expect(readRefusedLiveOps('u-1')).toHaveLength(1);
  });

  it('"Use mine" on another question leaves the refused change in "Not saved"; the same change made by Marta meanwhile takes it out', async () => {
    setDeviceAccount('u-1');
    svc.getEventStage.mockResolvedValue({ data: { data: stored, saved: true, updatedAt: null, revision: 6, agreedResetAt: null }, error: null });
    const payload = { eventId: 'gig-1', bandId: 'band-1', next: { ...stored, mixer: 'M32' }, expected: 4, from: stored };
    const refuse = () => keepRefused('u-1', { kind: 'action', what: 'stage', eventId: 'gig-1', title: 'Rooftop Session', entry: 'm1', mutation: { type: 'save_stage', payload } } as never, 'refused', 'changed');
    const conflict = (theirs: StageData) => ({ status: 'conflict', theirs, revision: 7, by: 'u-marta', byName: 'Marta Reyes' });
    refuse();
    svc.saveEventStageChecked.mockResolvedValueOnce(conflict({ ...stored, mixer: 'X32' }));
    const first = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(first.result.current.conflict).toBeTruthy());
    act(() => first.result.current.closeConflict!());
    svc.saveEventStageChecked.mockResolvedValueOnce(conflict({ ...stored, mixer: 'X32', bandBrings: ['Lights'] }));
    await act(async () => void (await first.result.current.save({ ...stored, venueProvides: ['Two wedges'] }, stored)));
    await act(async () => void (await first.result.current.resolveConflict!('mine')));
    expect(readRefusedLiveOps('u-1')).toHaveLength(1);
    first.unmount();
    // Marta made the same change: nothing to ask, nothing left in "Not saved".
    svc.saveEventStageChecked.mockResolvedValueOnce(conflict({ ...stored, mixer: 'M32' }));
    const again = renderHook(() => useEventStage(opts));
    await waitFor(() => expect(readRefusedLiveOps('u-1')).toHaveLength(0));
    expect(again.result.current.conflict).toBeNull();
  });
});
