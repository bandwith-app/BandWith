/**
 * Case 284: a date moved with "only this date" on the event page: the subs who
 * are not emailed are listed for the admin, at once (there is no Undo notice).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const tell = vi.hoisted(() => vi.fn());
const move = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/eventEdits', () => ({ saveEventFields: vi.fn(), saveLineupEdit: vi.fn(), saveTasksEdit: vi.fn() }));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: move }));
vi.mock('@/lib/services/eventRowSave', () => ({ rowClashes: async () => [], saveEventRow: vi.fn() }));
vi.mock('@/lib/rehearsalTell', () => ({ tellSubsNotEmailed: tell, rehearsalWhen: (d: string) => d }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));

import { useOverviewEdit } from '../useOverviewEdit';

const event = { eventId: 'reh-1', band_id: 'b1', title: 'Rehearsal', date: '2027-01-12' } as any;
const run = async () => {
  const { result } = renderHook(() =>
    useOverviewEdit({ event, kind: 'rehearsal' as any, openedAs: null, onPatched: vi.fn(), onToast: vi.fn(), reloadMembers: vi.fn(), reloadTasks: vi.fn() }),
  );
  await act(async () => {
    await result.current.moveDateOnly!({ date: '2027-01-14', patch: {}, opened: event });
  });
};

describe('284: "only this date" moved on the event page', () => {
  it('lists the subs who are not emailed, for the date that moved', async () => {
    move.mockResolvedValue({ error: null });
    await run();
    expect(tell).toHaveBeenCalledWith({ what: 'skipped', bandId: 'b1', eventId: 'reh-1', date: '2027-01-12', whenLabel: '2027-01-12' });
  });

  it('says nothing when the move failed', async () => {
    tell.mockClear();
    move.mockResolvedValue({ error: new Error('nope') });
    await run();
    expect(tell).not.toHaveBeenCalled();
  });
});
