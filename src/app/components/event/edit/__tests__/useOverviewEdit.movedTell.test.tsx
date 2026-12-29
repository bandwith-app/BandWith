/**
 * Case 284: a date moved with "only this date" on the event page: the subs who
 * are not emailed are listed for the admin, at once (there is no Undo notice).
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const tell = vi.hoisted(() => vi.fn());
const move = vi.hoisted(() => vi.fn());
const saveFields = vi.hoisted(() => vi.fn());
const online = vi.hoisted(() => vi.fn(() => true));
vi.mock('@/lib/offline/networkState', async (orig) => ({ ...(await orig<typeof import('@/lib/offline/networkState')>()), getIsNetworkOnline: online }));
vi.mock('@/lib/services/eventEdits', () => ({ saveEventFields: saveFields, saveLineupEdit: vi.fn(), saveTasksEdit: vi.fn() }));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: move }));
vi.mock('@/lib/services/eventRowSave', () => ({ rowClashes: async () => [], saveEventRow: vi.fn() }));
vi.mock('@/lib/rehearsalTell', () => ({ tellSubsNotEmailed: tell, rehearsalWhen: (d: string) => d }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));

import { useOverviewEdit } from '../useOverviewEdit';

const event = { eventId: 'reh-1', band_id: 'b1', title: 'Rehearsal', date: '2027-01-12' } as any;
const run = async (values: { date: string; patch: Record<string, unknown> } = { date: '2027-01-14', patch: {} }) => {
  const { result } = renderHook(() =>
    useOverviewEdit({ event, kind: 'rehearsal' as any, openedAs: null, onPatched: vi.fn(), onToast: vi.fn(), reloadMembers: vi.fn() }),
  );
  await act(async () => {
    await result.current.moveDateOnly!({ ...values, opened: event });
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

describe('356: changed on its own, on the same day', () => {
  it.each([[{ fee: 80 }], [{ notes: 'Amp 2 is broken' }]])('%o: no sub has anything to hear', async (patch) => {
    tell.mockClear();
    move.mockResolvedValue({ error: null });
    await run({ date: '2027-01-12', patch });
    expect(move).toHaveBeenCalled();
    expect(tell).not.toHaveBeenCalled();
  });

  it('a new time or place on it is still said to who gets no email', async () => {
    for (const patch of [{ start_time: '19:30' }, { venue_name: 'Studio 4' }]) {
      tell.mockClear();
      move.mockResolvedValue({ error: null });
      await run({ date: '2027-01-12', patch });
      expect(tell).toHaveBeenCalledTimes(1);
    }
  });
});

describe('B1: one date changed on its own', () => {
  const hook = (onDateAlone = vi.fn()) => {
    const { result } = renderHook(() =>
      useOverviewEdit({ event, kind: 'rehearsal' as any, openedAs: null, onPatched: vi.fn(), onToast: vi.fn(), reloadMembers: vi.fn(), onDateAlone }),
    );
    return { result, onDateAlone };
  };

  it('is an event of its own now: the page goes there', async () => {
    move.mockResolvedValue({ error: null, eventId: 'alone-1' });
    const { result, onDateAlone } = hook();
    await act(async () => { await result.current.moveDateOnly!({ date: '2027-01-12', patch: { start_time: '19:30' }, opened: event }); });
    expect(onDateAlone).toHaveBeenCalledWith('alone-1');
  });

  it('with no signal: refused and said, never kept to be sent later as an edit of the series', async () => {
    move.mockClear();
    online.mockReturnValue(false);
    const { result } = hook();
    let said: string | null = null;
    await act(async () => { said = await result.current.moveDateOnly!({ date: '2027-01-12', patch: { start_time: '19:30' }, opened: event }); });
    expect(said).toMatch(/needs a connection/);
    expect(move).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
    online.mockReturnValue(true);
  });
});
