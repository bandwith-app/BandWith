/**
 * Review of block 3 (12-21): a setlist that can't be loaded never shows
 * another one's name or an empty count and can always be tried again; a band
 * changed under the Repertoire leaves none of the other band's songs, and a
 * draft open meanwhile still belongs to its own band; a song added late never
 * lands in the setlist opened since.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const band = vi.hoisted(() => ({ id: 'band-1', admin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: band.id, name: 'Velvet Static' }, isAdmin: band.admin }),
  useOptionalBand: () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const queue = vi.hoisted(() => ({
  create: vi.fn(async (a: { name: string }) => ({ setlist: { id: 'sl-new', band_id: 'band-1', name: a.name, song_count: 0 } })),
  save: vi.fn(async (_a: { bandId: string; name: string; previousName?: string; songs: { song_id: string; title?: string }[] }): Promise<any> => ({ queued: true })),
}));
vi.mock('@/lib/offline/repertoireQueue', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/repertoireQueue')>()),
  createSetlistOrQueue: queue.create,
  saveSetlistOrQueue: queue.save,
}));

const waiting = vi.hoisted(() => ({ all: [] as { type: string; payload: { setlistId: string } }[], remove: vi.fn(async () => {}) }));
vi.mock('@/lib/offline/syncQueue', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/syncQueue')>()),
  getPendingMutations: vi.fn(async () => waiting.all),
  removeQueuedMutations: waiting.remove,
}));

const song = (id: string, title: string, band_id = 'band-1') => ({ id, band_id, title, artist: 'Hudson Line', duration_seconds: 192, status: 'ready', genre: null });
const SONGS = [song('s1', 'Superstition'), song('s2', 'Ferry Lights')];
const LISTS = [
  { id: 'sl-1', band_id: 'band-1', name: 'Rooftop set', song_count: 2 },
  { id: 'sl-2', band_id: 'band-1', name: 'Wedding set', song_count: 2 },
];
const loaded = (id: string) => ({
  data: { ...LISTS.find((x) => x.id === id)!, songs: ['s1', 's2'].map((s, i) => ({ id: `${id}-r${i}`, setlist_id: id, song_id: s, position: i, set_number: 1 })) },
  error: null,
});
vi.mock('@/lib/services/songs', () => ({
  getSongs: vi.fn(), getSong: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn(),
  createSong: vi.fn(), deleteSong: vi.fn(), updateSong: vi.fn(),
  createSetlist: vi.fn(), updateSetlist: vi.fn(), deleteSetlist: vi.fn(),
  replaceSetlistSongs: vi.fn(), bulkCreateSongs: vi.fn(),
  getSongUsage: vi.fn(), getUpcomingGigsForSetlists: vi.fn(async () => ({ data: [], error: null })),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

type Fn = (...a: any[]) => void;
const sheet = vi.hoisted(() => ({ onSaved: null as null | Fn }));
vi.mock('@/app/components/songs/QuickAddSong', async (orig) => ({
  ...(await orig<typeof import('@/app/components/songs/QuickAddSong')>()),
  AddSongSheet: (p: { onSaved: Fn; onSavedMany?: Fn }) => {
    if (p.onSavedMany) sheet.onSaved = p.onSaved;
    return null;
  },
}));
const picker = vi.hoisted(() => ({ onSelect: null as null | Fn, bandId: '', bandAdmin: false }));
vi.mock('@/app/components/ui/SongPicker', () => ({
  SongPicker: (p: { onSelect: Fn; bandId?: string; bandAdmin?: boolean }) => {
    picker.onSelect = p.onSelect;
    picker.bandId = p.bandId ?? '';
    picker.bandAdmin = !!p.bandAdmin;
    return <div>the picker</div>;
  },
}));

import { SetlistManagerView } from '../SetlistManagerView';
import { deleteSetlist, getSong, getSetlist, getSetlists, getSongs } from '@/lib/services/songs';
import { flushDeletes } from '@/lib/deferredDelete';

// The pages from before 2.0, still shipped behind the server's switch (app_flags song_page_v2).
beforeEach(() => localStorage.setItem('bw-song-page-v2', 'off'));

vi.setConfig({ testTimeout: 20_000 });
const failed = { data: null, error: new Error('nope') } as never;
beforeEach(() => {
  Object.assign(band, { id: 'band-1', admin: true });
  queue.save.mockReset().mockResolvedValue({ queued: true });
  vi.mocked(getSongs).mockReset().mockImplementation((async (id: string) => ({ data: id === 'band-1' ? SONGS : [song('b2', 'Harlem Nights', 'band-2')], error: null })) as never);
  vi.mocked(getSong).mockReset().mockResolvedValue({ data: null, error: null });
  vi.mocked(getSetlists).mockReset().mockImplementation((async (id: string) => ({ data: id === 'band-1' ? LISTS : [], error: null })) as never);
  vi.mocked(getSetlist).mockReset().mockImplementation((async (id: string) => loaded(id)) as never);
});
afterEach(cleanup);

const view = () => <SetlistManagerView onClose={() => {}} />;
const lists = async () => {
  const r = render(view());
  fireEvent.click(await screen.findByRole('button', { name: /^setlists/i }));
  await screen.findByText('Rooftop set');
  return r;
};
const editRooftop = async () => {
  const r = await lists();
  fireEvent.click(screen.getByText('Rooftop set'));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
  await screen.findByDisplayValue('Rooftop set');
  return r;
};
const toBand = async (rerender: (n: React.ReactElement) => void, id: string, admin = true) => {
  Object.assign(band, { id, admin });
  await act(async () => rerender(view()));
};

describe('a setlist that can’t be loaded', () => {
  it('is called by its own name, not the one opened before, and never counts its songs', async () => {
    await lists();
    fireEvent.click(screen.getByText('Rooftop set'));
    fireEvent.click(await screen.findByRole('button', { name: 'Back to repertoire' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Practice setlist' })).toBeNull());
    vi.mocked(getSetlist).mockResolvedValueOnce(failed);
    fireEvent.click(await screen.findByText('Wedding set'));
    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('heading', { name: 'Wedding set' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Rooftop set' })).toBeNull();
    expect(screen.queryByText(/0 songs/)).toBeNull();
  });

  it('just made: Try again is there, and opens it ready to edit', async () => {
    await lists();
    fireEvent.click(screen.getAllByRole('button', { name: /new setlist/i })[0]);
    fireEvent.change(await screen.findByLabelText(/setlist name/i), { target: { value: 'Asbury Park Friday' } });
    vi.mocked(getSetlist).mockResolvedValueOnce(failed);
    fireEvent.click(screen.getByRole('button', { name: /^create setlist/i }));
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: /add songs/i })).toBeNull();
    vi.mocked(getSetlist).mockResolvedValueOnce({ data: { id: 'sl-new', band_id: 'band-1', name: 'Asbury Park Friday', songs: [] }, error: null } as never);
    fireEvent.click(again);
    expect(await screen.findByDisplayValue('Asbury Park Friday')).toBeTruthy();
  });
});

it('the songs can’t be read but the setlist can: its rows show, never “Setlist is empty”', async () => {
  vi.mocked(getSongs).mockResolvedValue(failed);
  await lists();
  fireEvent.click(screen.getByText('Rooftop set'));
  expect((await screen.findAllByText('Untitled song')).length).toBe(2);
  expect(screen.queryByText('Setlist is empty')).toBeNull();
});

describe('the band changes under the Repertoire', () => {
  it('a song saved for the other band doesn’t enter this list', async () => {
    const { rerender } = render(view());
    await screen.findByText('Superstition');
    const late = sheet.onSaved!;
    await toBand(rerender, 'band-2');
    await screen.findByText('Harlem Nights');
    await act(async () => late(song('x1', 'Hoboken Rain')));
    expect(screen.queryByText('Hoboken Rain')).toBeNull();
  });

  it('the new band can’t be read: the other band’s songs are not left there', async () => {
    const { rerender } = render(view());
    await screen.findByText('Superstition');
    vi.mocked(getSongs).mockResolvedValue(failed);
    vi.mocked(getSetlists).mockResolvedValue(failed);
    await toBand(rerender, 'band-2');
    await waitFor(() => expect(screen.queryByText('Superstition')).toBeNull());
  });

  it('a setlist open with nothing changed closes', async () => {
    const { rerender } = await editRooftop();
    await toBand(rerender, 'band-2');
    await waitFor(() => expect(screen.queryByDisplayValue('Rooftop set')).toBeNull());
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
  });

  it('a setlist open with changes asks, and saves to its own band', async () => {
    const { rerender } = await editRooftop();
    fireEvent.change(screen.getByDisplayValue('Rooftop set'), { target: { value: 'Rooftop set, late' } });
    await toBand(rerender, 'band-2');
    expect(await screen.findByText('Save the setlist changes?')).toBeTruthy();
    expect(screen.queryByText('Untitled song')).toBeNull();
    const saves = screen.getAllByRole('button', { name: /^save/i });
    fireEvent.click(saves[saves.length - 1]);
    await waitFor(() => expect(queue.save).toHaveBeenCalledTimes(1));
    expect(queue.save.mock.calls[0][0]).toMatchObject({ bandId: 'band-1', name: 'Rooftop set, late' });
  });
});

it('a song added late from one setlist never lands in the setlist opened since', async () => {
  await editRooftop();
  fireEvent.click(screen.getAllByRole('button', { name: /add songs/i })[0]);
  await screen.findByText('the picker');
  const late = picker.onSelect!;
  fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
  await waitFor(() => expect(screen.queryByText('the picker')).toBeNull());
  fireEvent.click(await screen.findByText('Wedding set'));
  await screen.findByRole('button', { name: 'Practice setlist' });
  expect(within(screen.getByTestId('setlist-display')).getByText('2 songs')).toBeTruthy();
  await act(async () => late({ id: 's9', title: 'Hoboken Rain', artist: '' }));
  expect(within(screen.getByTestId('setlist-display')).getByText('2 songs')).toBeTruthy();
});

/** The leave prompt's Save (the last one drawn). */
const saveInPrompt = async () => {
  const saves = screen.getAllByRole('button', { name: /^save/i });
  await act(async () => void fireEvent.click(saves[saves.length - 1]));
};
const changed = async () => {
  const r = await editRooftop();
  fireEvent.change(screen.getByDisplayValue('Rooftop set'), { target: { value: 'Rooftop set, late' } });
  return r;
};

describe('a draft left open after the band changed keeps its own band', () => {
  it('a setlist created just before the change doesn’t open in the new band', async () => {
    let answer = (_: unknown) => {};
    queue.create.mockImplementationOnce(() => new Promise((r) => (answer = r as never)) as never);
    const { rerender } = await lists();
    fireEvent.click(screen.getAllByRole('button', { name: /new setlist/i })[0]);
    fireEvent.change(await screen.findByLabelText(/setlist name/i), { target: { value: 'Asbury Park Friday' } });
    fireEvent.click(screen.getByRole('button', { name: /^create setlist/i }));
    await toBand(rerender, 'band-2');
    await act(async () => answer({ setlist: { id: 'sl-new', band_id: 'band-1', name: 'Asbury Park Friday', song_count: 0 } }));
    expect(vi.mocked(getSetlist)).not.toHaveBeenCalled();
    expect(screen.queryByText('Asbury Park Friday')).toBeNull();
  });

  it('only a member of the new band: the conflict can still be settled', async () => {
    const { rerender } = await changed();
    await toBand(rerender, 'band-2', false);
    await screen.findByText('Save the setlist changes?');
    queue.save.mockResolvedValue({ conflict: { name: 'Rooftop set', songs: [] } });
    await saveInPrompt();
    expect(await screen.findByRole('button', { name: /save mine/i })).toBeTruthy();
  });

  it('its picker still knows you are an admin there', async () => {
    const { rerender } = await changed();
    await toBand(rerender, 'band-2');
    fireEvent.click(await screen.findByRole('button', { name: /keep editing/i }));
    fireEvent.click(screen.getAllByRole('button', { name: /add songs/i })[0]);
    await screen.findByText('the picker');
    expect(picker).toMatchObject({ bandId: 'band-1', bandAdmin: true });
  });

  it('Save sends its songs by name, and the name it had', async () => {
    const { rerender } = await changed();
    await toBand(rerender, 'band-2');
    await screen.findByText('Save the setlist changes?');
    await saveInPrompt();
    expect(queue.save.mock.calls[0][0]).toMatchObject({ previousName: 'Rooftop set', songs: [{ title: 'Superstition' }, { title: 'Ferry Lights' }] });
  });

  it('a third band: its songs keep their names; back in its own band, nothing is asked', async () => {
    const { rerender } = await changed();
    for (const id of ['band-2', 'band-3']) {
      await toBand(rerender, id);
      fireEvent.click(await screen.findByRole('button', { name: /keep editing/i }));
      await waitFor(() => expect(screen.queryByText('Save the setlist changes?')).toBeNull());
    }
    expect(screen.queryByText('Untitled song')).toBeNull();
    expect(screen.getByText('Superstition')).toBeTruthy();
    await toBand(rerender, 'band-1');
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
    expect(screen.getByDisplayValue('Rooftop set, late')).toBeTruthy();
  });

  it('the band changes while it is being saved: no question is left over an empty page', async () => {
    let answer = (_: unknown) => {};
    queue.save.mockImplementationOnce(() => new Promise((r) => (answer = r as never)));
    const { rerender } = await changed();
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await toBand(rerender, 'band-2');
    await act(async () => answer({ queued: true }));
    await waitFor(() => expect(screen.queryByText('Save the setlist changes?')).toBeNull());
  });
});

describe('a new song from the setlist’s picker', () => {
  const addNew = async () => {
    fireEvent.click(screen.getAllByRole('button', { name: /add songs/i })[0]);
    await screen.findByText('the picker');
    return picker.onSelect!;
  };
  it('shows its title at once', async () => {
    await editRooftop();
    const pick = await addNew();
    await act(async () => pick({ id: 's9', title: 'Hoboken Rain', artist: 'Hudson Line', duration_seconds: 60 }));
    expect(await screen.findByText('Hoboken Rain')).toBeTruthy();
    expect(screen.queryByText('Untitled song')).toBeNull();
  });

  it('is read alone: the list beside stays as it is, nothing else is read again', async () => {
    await editRooftop();
    const pick = await addNew();
    const before = [vi.mocked(getSongs).mock.calls.length, vi.mocked(getSetlists).mock.calls.length];
    vi.mocked(getSong).mockResolvedValue({ data: song('s9', 'Hoboken Rain'), error: null } as never);
    await act(async () => pick({ id: 's9', title: 'Hoboken Rain', artist: '' }));
    expect(vi.mocked(getSong)).toHaveBeenCalledWith('s9');
    expect([vi.mocked(getSongs).mock.calls.length, vi.mocked(getSetlists).mock.calls.length]).toEqual(before);
  });

  it('saved after its setlist was closed: in the Songs list', async () => {
    await editRooftop();
    const pick = await addNew();
    fireEvent.click(screen.getByRole('button', { name: 'Back to repertoire' }));
    vi.mocked(getSong).mockResolvedValue({ data: song('s9', 'Hoboken Rain'), error: null } as never);
    await act(async () => pick({ id: 's9', title: 'Hoboken Rain', artist: '' }));
    fireEvent.click(screen.getByRole('button', { name: /^songs/i }));
    expect(await screen.findByText('Hoboken Rain')).toBeTruthy();
  });

  it('for Set 2, saved after “Load the latest version”: in Set 2', async () => {
    const two = { data: { ...LISTS[0], songs: ['s1', 's2'].map((s, i) => ({ id: `r${i}`, setlist_id: 'sl-1', song_id: s, position: i, set_number: i + 1 })) }, error: null };
    vi.mocked(getSetlist).mockResolvedValue(two as never);
    await changed();
    const buttons = screen.getAllByRole('button', { name: /add songs/i });
    fireEvent.click(buttons[buttons.length - 1]);
    await screen.findByText('the picker');
    const pick = picker.onSelect!;
    queue.save.mockResolvedValueOnce({ conflict: { name: 'Rooftop set', songs: [] } });
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    const latest = await screen.findByRole('button', { name: /load the latest/i });
    await act(async () => void fireEvent.click(latest));
    await act(async () => pick({ id: 's9', title: 'Hoboken Rain', artist: '' }));
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    await waitFor(() => expect(queue.save).toHaveBeenCalledTimes(2));
    expect((queue.save.mock.calls[1][0].songs as unknown as { song_id: string; set_number: number }[]).map((x) => [x.song_id, x.set_number])).toEqual([['s1', 1], ['s2', 2], ['s9', 2]]);
  });

  it('saved after “Load the latest version” of the same setlist: still in it', async () => {
    await changed();
    const pick = await addNew();
    queue.save.mockResolvedValue({ conflict: { name: 'Rooftop set', songs: [] } });
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    let answer = (_: unknown) => {};
    vi.mocked(getSetlist).mockImplementationOnce(() => new Promise((r) => (answer = r as never)) as never);
    fireEvent.click(await screen.findByRole('button', { name: /load the latest/i }));
    // One while the latest version is on its way, one after it.
    await act(async () => pick({ id: 's8', title: 'Red Bank Shuffle', artist: '' }));
    await act(async () => answer(loaded('sl-1')));
    await act(async () => pick({ id: 's9', title: 'Hoboken Rain', artist: '' }));
    expect(screen.getByText('Red Bank Shuffle')).toBeTruthy();
    expect(screen.getByText('Hoboken Rain')).toBeTruthy();
  });
});

describe('deleting a setlist as the band changes', () => {
  const remove = async () => {
    fireEvent.click(screen.getByRole('button', { name: /options/i }));
    await act(async () => void fireEvent.click(await screen.findByText('Delete setlist')));
  };
  afterEach(() => {
    waiting.all = [];
  });

  it('a delete that fails doesn’t put it back in the new band’s list', async () => {
    vi.mocked(deleteSetlist).mockResolvedValue({ error: new Error('nope') } as never);
    const { rerender } = await editRooftop();
    await remove();
    await waitFor(() => expect(screen.queryByText('Rooftop set')).toBeNull());
    await toBand(rerender, 'band-2');
    await act(async () => void (await flushDeletes()));
    expect(vi.mocked(deleteSetlist)).toHaveBeenCalledWith('sl-1');
    expect(screen.queryByText('Rooftop set')).toBeNull();
  });

  it('one still waiting on this phone, of the band left: it leaves the queue', async () => {
    waiting.all = [{ type: 'create_setlist', payload: { setlistId: 'sl-1' } }];
    const { rerender } = await changed();
    await toBand(rerender, 'band-2');
    fireEvent.click(await screen.findByRole('button', { name: /keep editing/i }));
    await remove();
    await waitFor(() => expect(waiting.remove).toHaveBeenCalled());
  });
});

describe('another setlist tapped while this one is being saved', () => {
  const tapWedding = async (fromPrompt: boolean) => {
    let answer = (_: unknown) => {};
    queue.save.mockImplementationOnce(() => new Promise((r) => (answer = r as never)));
    const r = await changed();
    if (!fromPrompt) fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    fireEvent.click(screen.getByText('Wedding set'));
    await screen.findByText('Save the setlist changes?');
    if (fromPrompt) await saveInPrompt();
    vi.mocked(getSetlist).mockClear();
    return { ...r, answer: () => act(async () => answer({ queued: true })) };
  };
  it('opens once it is saved', async () => {
    const { answer } = await tapWedding(false);
    await answer();
    await waitFor(() => expect(vi.mocked(getSetlist)).toHaveBeenCalledWith('sl-2'));
    await waitFor(() => expect(screen.queryByText('Save the setlist changes?')).toBeNull());
  });
  it('from the question’s Save too, once; not if the band changed meanwhile', async () => {
    const a = await tapWedding(true);
    await a.answer();
    await waitFor(() => expect(vi.mocked(getSetlist)).toHaveBeenCalledTimes(1));
    cleanup();
    const b = await tapWedding(true);
    await toBand(b.rerender, 'band-2');
    await b.answer();
    expect(vi.mocked(getSetlist)).not.toHaveBeenCalled();
  });
  it('nothing changed in the one being saved: the other opens and stays, with what is typed there', async () => {
    let answer = (_: unknown) => {};
    queue.save.mockImplementationOnce(() => new Promise((r) => (answer = r as never)));
    await editRooftop();
    fireEvent.click(screen.getByRole('button', { name: /save setlist/i }));
    fireEvent.click(screen.getByText('Wedding set'));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(await screen.findByDisplayValue('Wedding set'), { target: { value: 'Wedding set, Hoboken' } });
    await act(async () => answer({ queued: true }));
    // Past the editor's closing animation, which keeps it in the page for a moment.
    await act(async () => void (await new Promise((r) => setTimeout(r, 800))));
    expect(screen.getByDisplayValue('Wedding set, Hoboken')).toBeTruthy();
  });
});
