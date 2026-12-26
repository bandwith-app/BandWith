/**
 * Case 250 (12-20 feedback, L-C8 S-B11): a gig with no setlist yet. When
 * linking the new setlist to the gig failed, every Save made another copy in
 * the library (2, 3, 4, 5 setlists); a link that touched no row closed as
 * saved; picking a saved setlist with no songs did nothing. Now there is one
 * copy, "Saved, but not linked to the gig yet" with Try again, and an empty
 * setlist says so.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { renderHook, act, render, screen, fireEvent, cleanup, waitFor, within } from '@testing-library/react';

const svc = vi.hoisted(() => ({
  replaceSetlistSongs: vi.fn(),
  createSetlist: vi.fn(),
  getSetlist: vi.fn(),
  getSetlists: vi.fn(async () => ({ data: [] as unknown[], error: null })),
  link: vi.fn(),
}));
vi.mock('@/lib/services/songs', () => ({
  replaceSetlistSongs: svc.replaceSetlistSongs,
  createSetlist: svc.createSetlist,
  getSetlist: svc.getSetlist,
  getSetlists: svc.getSetlists,
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), confirm: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
// events.update(...).eq('id', gig).select('id'): the link; events.select(...) for the saved-setlist sheet.
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      update: (row: unknown) => ({
        eq: (_c: string, id: string) => {
          const res = svc.link(row, id);
          return Object.assign(Promise.resolve(res), { select: async () => res });
        },
      }),
      select: () => ({ eq: () => ({ not: async () => ({ data: [], error: null }) }) }),
    }),
  },
}));

import { GigSetlistEditor, useGigSetlistDraft, type GigSetlistDraft } from '../GigSetlistEditor';
import { keepUnsavedParts, unsavedParts } from '@/lib/unsavedEventParts';
import { getPendingMutations, setOfflineQueueUser } from '@/lib/offline/syncQueue';

const picked = [{ id: 'S', title: 'Superstition', artist: 'Stevie Wonder' }];

beforeEach(() => {
  localStorage.clear();
  setOfflineQueueUser('u-1');
  svc.createSetlist.mockReset();
  svc.createSetlist.mockResolvedValue({ data: { id: 'sl-new' }, error: null });
  svc.replaceSetlistSongs.mockReset();
  svc.replaceSetlistSongs.mockResolvedValue({ error: null, previous: [] });
  svc.link.mockReset();
});
afterEach(cleanup);

const hook = (onSaved = vi.fn()) => {
  const r = renderHook(() => useGigSetlistDraft({ songs: [], setlistId: null, eventId: 'gig-1', bandId: 'b1', eventTitle: 'Rooftop Session', onSaved }));
  act(() => r.result.current.add(null, picked as never));
  return { ...r, onSaved };
};

describe('A new gig setlist is made once (case 250)', () => {
  it('the link fails three times: one setlist in the library, the songs kept in it, and the link tried again', async () => {
    svc.link.mockReturnValue({ data: null, error: { code: '42501', message: 'permission denied' } });
    const { result, onSaved } = hook();
    for (let i = 0; i < 3; i++) {
      let ok = true;
      await act(async () => {
        ok = await result.current.save();
      });
      expect(ok).toBe(false);
    }
    expect(svc.createSetlist).toHaveBeenCalledTimes(1);
    expect(svc.link).toHaveBeenCalledTimes(3);
    expect(svc.link).toHaveBeenLastCalledWith({ setlist_id: 'sl-new' }, 'gig-1');
    expect(onSaved).not.toHaveBeenCalled();
    expect(result.current.linkPending).toBe(true);
    // Then the link goes through: saved, on that one setlist.
    svc.link.mockReturnValue({ data: [{ id: 'gig-1' }], error: null });
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(svc.createSetlist).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith(expect.any(Array), 'sl-new');
    expect(result.current.linkPending).toBe(false);
  });

  it('no signal at the link: kept with that one setlist, linked when it is back (offline, case 19)', async () => {
    svc.link.mockReturnValue({ data: null, error: { message: 'Failed to fetch' } });
    const { result, onSaved } = hook();
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    const [made] = svc.createSetlist.mock.calls[0];
    expect(onSaved).toHaveBeenCalledWith(expect.any(Array), made.id);
    const [m] = await getPendingMutations();
    expect(m).toMatchObject({ type: 'update_event', payload: { eventId: 'gig-1', extras: { setlist: { clientId: made.id, songs: [{ song_id: 'S' }] } } } });
  });

  it('a link that touched no row is not saved: "Saved, but not linked to the gig yet"', async () => {
    svc.link.mockReturnValue({ data: [], error: null });
    const { result, onSaved } = hook();
    await act(async () => {
      expect(await result.current.save()).toBe(false);
    });
    expect(onSaved).not.toHaveBeenCalled();
    expect(result.current.linkPending).toBe(true);
    expect(result.current.error).toBe('Saved, but not linked to the gig yet');
  });

  it('songs changed before trying again: they go into the same setlist, not a new one', async () => {
    svc.link.mockReturnValueOnce({ data: [], error: null }).mockReturnValue({ data: [{ id: 'gig-1' }], error: null });
    const { result } = hook();
    await act(async () => {
      await result.current.save();
    });
    act(() => result.current.add(null, [{ id: 'V', title: 'Valerie', artist: 'Amy Winehouse' }] as never));
    await act(async () => {
      expect(await result.current.save()).toBe(true);
    });
    expect(svc.createSetlist).toHaveBeenCalledTimes(1);
    expect(svc.replaceSetlistSongs).toHaveBeenCalledWith(
      'sl-new',
      [
        { song_id: 'S', set_number: 1, key: null },
        { song_id: 'V', set_number: 1, key: null },
      ],
      expect.anything(),
    );
  });

  it('the editor shows it next to its list, with Try again', async () => {
    svc.link.mockReturnValue({ data: [], error: null });
    const Harness: React.FC<{ onDraft: (d: GigSetlistDraft) => void }> = ({ onDraft }) => {
      const draft = useGigSetlistDraft({ songs: [], setlistId: null, eventId: 'gig-1', bandId: 'b1', onSaved: vi.fn() });
      onDraft(draft);
      return <GigSetlistEditor draft={draft} />;
    };
    let draft!: GigSetlistDraft;
    render(<Harness onDraft={(d) => (draft = d)} />);
    act(() => draft.add(null, picked as never));
    await act(async () => {
      await draft.save();
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Saved, but not linked to the gig yet');
    svc.link.mockReturnValue({ data: [{ id: 'gig-1' }], error: null });
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(svc.createSetlist).toHaveBeenCalledTimes(1);
  });
});

describe('Picking a saved setlist with no songs says so (case 250)', () => {
  it('"Rooftop set" has no songs: the editor says it, nothing changes', async () => {
    svc.getSetlists.mockResolvedValue({ data: [{ id: 'sl-2', name: 'Rooftop set', song_count: 0 }], error: null });
    svc.getSetlist.mockResolvedValue({ data: { id: 'sl-2', name: 'Rooftop set', songs: [] }, error: null });
    const Harness: React.FC = () => {
      const draft = useGigSetlistDraft({ songs: [], setlistId: null, eventId: 'gig-1', bandId: 'b1', onSaved: vi.fn() });
      return <GigSetlistEditor draft={draft} templatesBandId="b1" />;
    };
    render(<Harness />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start from a saved setlist' }));
    fireEvent.click(await screen.findByText('Rooftop set'));
    expect(await screen.findByText('“Rooftop set” has no songs yet.')).toBeTruthy();
  });
});

// R3: a setlist saved by hand, then Try again linked the wizard's one over it.
describe('a setlist saved by hand', () => {
  it('the one kept for Try again is dropped', async () => {
    keepUnsavedParts('gig-1', [{ key: 'setlist', retry: async () => true }]);
    svc.link.mockReturnValue({ data: [{ id: 'gig-1' }], error: null });
    const { result } = hook();
    await act(async () => {
      await result.current.save();
    });
    expect(unsavedParts('gig-1')).toEqual([]);
  });
});
