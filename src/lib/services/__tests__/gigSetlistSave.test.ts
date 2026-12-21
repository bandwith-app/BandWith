import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({ replaceSetlistSongs: vi.fn() }));
vi.mock('../songs', () => ({ replaceSetlistSongs: mocks.replaceSetlistSongs }));

import { saveExistingGigSetlist, SetlistConflictError, SetlistUnknownError } from '../gigSetlistSave';

const one = [{ song_id: 'song-respect', set_number: 1 }];

beforeEach(() => {
  mocks.replaceSetlistSongs.mockReset();
  mocks.replaceSetlistSongs.mockResolvedValue({ error: null, previous: [] });
});

// Urgent 12-20, case 233 (L-A4): the old Edit rehearsal page never read the
// rehearsal's songs and saved with no loaded version, so one song replaced a
// nine-song setlist. A save that doesn't know what it replaces writes nothing.
describe('saveExistingGigSetlist: never over a setlist it did not load (233)', () => {
  it('no loaded version: refused, nothing written', async () => {
    await expect(saveExistingGigSetlist('sl-9', one)).rejects.toBeInstanceOf(SetlistUnknownError);
    await expect(saveExistingGigSetlist('sl-9', one, null)).rejects.toBeInstanceOf(SetlistConflictError);
    expect(mocks.replaceSetlistSongs).not.toHaveBeenCalled();
  });

  it('the Edit rehearsal page (starts from no songs): checked against an empty setlist', async () => {
    mocks.replaceSetlistSongs.mockResolvedValue({ error: null, conflict: { name: 'Weekly focus', songs: [{ song_id: 'a', set_number: 1 }] } });
    await expect(saveExistingGigSetlist('sl-9', one, { id: 'sl-9', songs: [] })).rejects.toBeInstanceOf(SetlistConflictError);
    expect(mocks.replaceSetlistSongs).toHaveBeenCalledWith('sl-9', one, { expected: { songs: [] } });
  });

  it('a setlist that really is empty still takes its first songs', async () => {
    await expect(saveExistingGigSetlist('sl-9', one, { id: 'sl-9', songs: [] })).resolves.toEqual([]);
  });

  it('a loaded version is sent as expected (188), as before', async () => {
    const loaded = { id: 'sl-9', songs: [{ song_id: 'a', set_number: 1, id: 'row-a' }] };
    await saveExistingGigSetlist('sl-9', one, loaded);
    expect(mocks.replaceSetlistSongs).toHaveBeenCalledWith('sl-9', one, { expected: { songs: loaded.songs } });
  });
});

// Review of urgent 233 (item 4): "Only this date" gives the one-off its own
// copy of the setlist under a new id. The version the wizard loaded follows
// it, or the songs would be refused as someone else's setlist.
describe('the loaded setlist after "Only this date"', () => {
  it("points at the one-off's copy, with the songs it knew", async () => {
    const { loadedAfterMove } = await import('../gigSetlistSave');
    expect(loadedAfterMove({ id: 'sl-series', songs: [] }, 'sl-copy')).toEqual({ id: 'sl-copy', songs: [] });
    expect(loadedAfterMove({ id: 'sl-series', songs: [] }, null)).toEqual({ id: null, songs: [] });
  });

  it('stays unknown when the editor never loaded one', async () => {
    const { loadedAfterMove } = await import('../gigSetlistSave');
    expect(loadedAfterMove(undefined, 'sl-copy')).toBeUndefined();
    expect(loadedAfterMove(null, 'sl-copy')).toBeNull();
  });

  it('then saves over the copy instead of refusing', async () => {
    const { loadedAfterMove, saveExistingGigSetlist } = await import('../gigSetlistSave');
    const loaded = loadedAfterMove({ id: 'sl-series', songs: [] }, 'sl-copy');
    await expect(saveExistingGigSetlist('sl-copy', [{ song_id: 's1', set_number: 1 }], loaded)).resolves.toBeDefined();
  });
});

// Review of 233 (item 5): "the setlist already has songs" only when it does.
describe('a refused save says whether the setlist really has songs', () => {
  it('songs on the server: hasSongs', async () => {
    mocks.replaceSetlistSongs.mockResolvedValue({ error: null, conflict: { name: 'Weekly focus', songs: [{ song_id: 'a', set_number: 1 }] } });
    const err = await saveExistingGigSetlist('sl-9', one, { id: 'sl-9', songs: [] }).catch((e) => e);
    expect(err).toBeInstanceOf(SetlistConflictError);
    expect(err.hasSongs).toBe(true);
  });

  it('changed but empty, or another setlist linked: not hasSongs', async () => {
    mocks.replaceSetlistSongs.mockResolvedValue({ error: null, conflict: { name: 'Renamed', songs: [] } });
    const empty = await saveExistingGigSetlist('sl-9', one, { id: 'sl-9', songs: [{ song_id: 'a', set_number: 1 }] }).catch((e) => e);
    expect(empty.hasSongs).toBe(false);
    const other = await saveExistingGigSetlist('sl-9', one, { id: 'sl-1', songs: [] }).catch((e) => e);
    expect(other).toBeInstanceOf(SetlistConflictError);
    expect(other.hasSongs).toBe(false);
  });
});
