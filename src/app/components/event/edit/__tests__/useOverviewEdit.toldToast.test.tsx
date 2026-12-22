/**
 * Review of #736, M2 / case 194 (as drawn): after a new date, time or place
 * is saved, the toast says who was told ("Saved. 4 people told"), not only
 * "Event updated!". The event screen counts them; the save hands it the
 * toast when it asks, and never runs it for a save kept offline.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const save = vi.fn();
vi.mock('@/lib/services/eventEdits', () => ({
  saveEventFields: (...a: unknown[]) => save(...a),
  saveLineupEdit: vi.fn(),
  saveTasksEdit: vi.fn(),
}));
vi.mock('@/lib/services/rehearsalSkip', () => ({ moveRehearsalDateOnly: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => null }));
vi.mock('@/lib/haptics', () => ({ haptic: { confirm: vi.fn(), tap: vi.fn() } }));

import { useOverviewEdit } from '../useOverviewEdit';

const event = { eventId: 'e1', band_id: 'b1', title: 'Rooftop Session', date: '2027-01-23' } as any;
const setup = (onFieldsSaved: (p: Record<string, unknown>) => boolean | void) => {
  const onToast = vi.fn();
  const { result } = renderHook(() =>
    useOverviewEdit({ event, kind: 'gig' as any, openedAs: null, onPatched: vi.fn(), onFieldsSaved, onToast, reloadMembers: vi.fn(), reloadTasks: vi.fn() }),
  );
  return { result, onToast };
};

beforeEach(() => save.mockReset().mockResolvedValue({ error: null }));

describe('194: the toast after a change says who was told', () => {
  it('when the event screen tells who was told, "Event updated!" is not shown over it', async () => {
    const told = vi.fn(() => true);
    const { result, onToast } = setup(told);
    await act(async () => {
      expect(await result.current.saveFields({ venue_name: 'Westlight' }, event)).toBeNull();
    });
    expect(told).toHaveBeenCalledWith({ venue_name: 'Westlight' });
    expect(onToast).not.toHaveBeenCalledWith('Event updated!', 'success');
  });

  it('a change nobody needs to hear of keeps "Event updated!"', async () => {
    const { result, onToast } = setup(() => false);
    await act(async () => {
      await result.current.saveFields({ title: 'Rooftop' }, event);
    });
    expect(onToast).toHaveBeenCalledWith('Event updated!', 'success');
  });

  it('a save kept offline says so, and nobody is counted as told', async () => {
    save.mockResolvedValue({ error: null, offline: true });
    const told = vi.fn(() => true);
    const { result, onToast } = setup(told);
    await act(async () => {
      await result.current.saveFields({ venue_name: 'Westlight' }, event);
    });
    expect(told).not.toHaveBeenCalled();
    expect(onToast).toHaveBeenCalledWith('Saved offline · Will sync when connected', 'info');
  });
});
