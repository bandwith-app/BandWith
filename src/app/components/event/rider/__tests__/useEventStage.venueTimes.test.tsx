/**
 * Doors and curfew from the gig's own times (walk of the 2.1 pieces): only what was changed is
 * written, so another admin's Day of show stays; taken off again, the gig is as it was.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { asStageData, toStageRow, type StageData } from '@/lib/stagePlot';

const db = vi.hoisted(() => ({ row: null as null | Record<string, unknown>, revision: 0 }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));
vi.mock('../useBandRider', async (orig) => ({ ...(await orig<object>()), useBandRiderOf: () => ({ rider: null, terms: '', available: true, loaded: true }) }));
vi.mock('@/lib/services/eventStage', async (orig) => ({
  ...(await orig<object>()),
  getEventStage: vi.fn(async () => ({ data: { data: asStageData(db.row as never), saved: !!db.row, revision: db.row ? db.revision : null, updatedAt: null, agreedResetAt: null }, error: null })),
  saveEventStageChecked: vi.fn(async (_e: string, _b: string, next: StageData) => {
    db.row = toStageRow(next) as never;
    db.revision += 1;
    return { status: 'saved', revision: db.revision };
  }),
  getEventRider: vi.fn(async () => ({ data: null, error: null })),
}));

import { useEventStage } from '../useEventStage';

const lineup = [{ name: 'Sam', instrument: 'Bass' }, { name: 'Alex', instrument: 'Drums' }];
const opts = { eventId: 'evt-1', bandId: 'band-1', eventTitle: 'Friday at Harbor Bar', lineup, isAdmin: true, units: 'ft' } as unknown as Parameters<typeof useEventStage>[0];
const open = async () => {
  const hook = renderHook(() => useEventStage(opts));
  await waitFor(() => expect(hook.result.current.stageRead).toBe(true));
  return hook;
};

afterEach(() => {
  cleanup();
  Object.assign(db, { row: null, revision: 0 });
});

describe('doors and curfew from the times', { timeout: 30000 }, () => {
  it('another admin wrote the curfew meanwhile: saving the doors keeps it', async () => {
    const { result } = await open();
    db.row = { show_info: { curfew: '23:45' } };
    db.revision = 1;
    await act(async () => void (await result.current.saveVenueTimes!({ doors: '20:00' })));
    expect(db.row!.show_info).toEqual({ doors: '20:00', curfew: '23:45' });
  });

  it('added and taken off again: the suggested stage is still there', async () => {
    const { result } = await open();
    const before = result.current.stage!.inputs.length;
    expect(before).toBeGreaterThan(0);
    await act(async () => void (await result.current.saveVenueTimes!({ doors: '20:00' })));
    await act(async () => void (await result.current.saveVenueTimes!({ doors: '' })));
    expect(result.current.saved).toBe(false);
    expect(result.current.stage!.inputs.length).toBe(before);
  });
});
