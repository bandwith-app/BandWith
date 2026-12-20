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
