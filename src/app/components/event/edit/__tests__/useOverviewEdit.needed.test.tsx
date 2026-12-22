/** 307 (owner, Dec 22): what a gig doesn't need, saved one check at a time from Show readiness. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';

const save = vi.fn();
vi.mock('@/lib/services/eventEdits', () => ({ saveEventFields: (...a: unknown[]) => save(...a), saveLineupEdit: vi.fn(), saveTasksEdit: vi.fn() }));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));

import { useOverviewEdit } from '../useOverviewEdit';

const onToast = vi.fn();
const setup = (notNeeded?: string[]) =>
  renderHook(() => {
    const [event, setEvent] = useState({ eventId: 'e1', band_id: 'b1', title: 'Friday at Harbor Bar', notNeeded } as any);
    const api = useOverviewEdit({ event, kind: 'gig' as any, openedAs: null, onPatched: (p) => setEvent((e: any) => ({ ...e, ...p })), onToast, reloadMembers: vi.fn(), reloadTasks: vi.fn() });
    return { api, event };
  });
const edits = () => save.mock.calls.map((c) => c[1]);

beforeEach(() => {
  onToast.mockReset();
  save.mockReset().mockImplementation(async (_id: string, e: { updates: { not_needed: string[] } }) => ({ error: null, row: { not_needed: e.updates.not_needed } }));
});

describe('leaving a check out', () => {
  it('shows at once, says it only on the row, and what was there before goes with it', async () => {
    const { result } = setup();
    let done!: Promise<boolean>;
    act(() => void (done = result.current.api.saveNeeded('rider', false)));
    expect(result.current.event.notNeeded).toEqual(['rider']);
    await act(async () => expect(await done).toBe(true));
    expect(edits()).toEqual([{ updates: { not_needed: ['rider'] }, opened: { not_needed: [] } }]);
    expect(onToast).not.toHaveBeenCalled();
  });

  it('two taps in a row: sent in order, the second over the first, and neither is lost on screen', async () => {
    let first!: (v: unknown) => void;
    save.mockImplementationOnce(() => new Promise((r) => (first = r)));
    const { result } = setup();
    let both!: Promise<boolean[]>;
    act(() => void (both = Promise.all([result.current.api.saveNeeded('rider', false), result.current.api.saveNeeded('contract', false)])));
    expect(result.current.event.notNeeded).toEqual(['rider', 'contract']);
    await act(async () => void (await Promise.resolve()));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => {
      first({ error: null, row: { not_needed: ['rider'] } });
      await both;
    });
    expect(result.current.event.notNeeded).toEqual(['rider', 'contract']);
    expect(edits()[1]).toEqual({ updates: { not_needed: ['rider', 'contract'] }, opened: { not_needed: ['rider'] } });
  });

  it('not saved: only that check goes back, and it says so', async () => {
    save.mockResolvedValueOnce({ error: new Error('no') });
    const { result } = setup(['contract']);
    await act(async () => expect(await result.current.api.saveNeeded('rider', false)).toBe(false));
    expect(result.current.event.notNeeded).toEqual(['contract']);
    expect(onToast).toHaveBeenCalledWith(expect.any(String), 'error');
  });

  it('no signal: kept, and it says it goes out later', async () => {
    save.mockResolvedValueOnce({ error: null, offline: true });
    const { result } = setup(['rider']);
    await act(async () => expect(await result.current.api.saveNeeded('rider', true)).toBe(true));
    expect(result.current.event.notNeeded).toEqual([]);
    expect(onToast).toHaveBeenCalledWith('Saved offline · Will sync when connected', 'info');
  });

  it('another admin left one out meanwhile: shown as the server has it', async () => {
    save.mockResolvedValueOnce({ error: null, row: { not_needed: ['lyrics', 'rider'] } });
    const { result } = setup();
    await act(async () => void (await result.current.api.saveNeeded('rider', false)));
    expect(result.current.event.notNeeded).toEqual(['rider', 'lyrics']);
  });
});
