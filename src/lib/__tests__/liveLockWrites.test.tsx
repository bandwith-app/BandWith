/** Locked in Live, what writes in somebody's name waits for the unlock: rehearsal notes among it. */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const h = vi.hoisted(() => ({ locked: true, queued: vi.fn(() => true) }));
vi.mock('@/lib/liveLock', () => ({ lockGate: () => h.locked }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel: () => {} } }));
vi.mock('@/lib/services/rehearsalNotes', () => ({ fetchOccurrenceNotes: async () => [], saveNote: vi.fn(), deleteNote: vi.fn(), setNoteHidden: vi.fn(), setNoteOk: vi.fn(), setPractised: vi.fn() }));
vi.mock('@/lib/rehearsalNotesOutbox', async (orig) => ({ ...(await orig<object>()), queueNoteOp: h.queued, flushOutbox: async () => ({ sent: 0, dropped: 0 }) }));

import { useRehearsalNotes } from '@/app/components/event/useRehearsalNotes';
import { useNoteSheets } from '@/app/components/dashboard/RehearsalNotes';

const options = { enabled: true, bandId: 'b1', eventId: 'e1', date: '2026-11-16', userId: 'u1', isAdmin: true };

describe('rehearsal notes while locked in Live', () => {
  it('no mark, no tick, no new note, no editor', async () => {
    h.locked = true;
    const { result } = renderHook(() => {
      const controls = useRehearsalNotes(options);
      return { controls, sheets: useNoteSheets(controls) };
    });
    await act(async () => {});
    act(() => {
      expect(result.current.controls.mark({ songId: 's1', songTitle: 'S', markedAtS: 1 })).toBeNull();
      result.current.controls.practised('n1', true);
      result.current.sheets.newNote();
      result.current.sheets.setEditing({ id: 'n1' } as never);
    });
    expect(h.queued).not.toHaveBeenCalled();
    expect(result.current.sheets.editing).toBeNull();
    h.locked = false;
    act(() => void result.current.controls.mark({ songId: 's1', songTitle: 'S', markedAtS: 1 }));
    expect(h.queued).toHaveBeenCalledTimes(1);
  });
});
