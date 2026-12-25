import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../storage', () => ({
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => store.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => void store.set(k, v),
}));
vi.mock('../../supabase', () => ({ supabase: {}, isDemoMode: false }));
import { rowsInOrder, savedOrder } from '../repertoire';
import { audioKey, songTempo } from '../../tempoMap';
import { keptLiveSetlist, packIsBehind, savedLiveSongs, withKeptSongs } from '../keptLiveSetlist';

const row = (id: string, song_id: string, position: number, set_number = 1) => ({ id, setlist_id: 'sl', song_id, position, set_number, created_at: '' });
const song = (id: string, title: string, more = {}) => ({ id, band_id: 'b', title, status: 'ready', ...more });
beforeEach(() => {
  store.clear();
  store.set('bw:u:b:repertoire', {
    songs: [song('s1', 'Superstition', { key: 'Em', bpm: 100, lyrics: 'la la' }), song('s2', 'Ferry Lights'), song('s3', 'Valerie')],
    setlists: [
      { id: 'sl', band_id: 'b', name: 'Friday', rows: [row('r3', 's3', 1, 2), row('r2', 's2', 2), row('r1', 's1', 1), row('r4', 'gone', 3)] },
      { id: 'half', band_id: 'b', name: 'Not read whole' },
    ],
    savedAt: Date.parse('2026-12-24T18:46:00Z'),
  });
});

describe('the setlist of a gig never opened with a signal', () => {
  it('comes from the kept repertoire, in order across the sets, with what Live needs', async () => {
    const kept = await keptLiveSetlist('u', 'b', 'sl', 'Unknown Song');
    expect(kept?.songs.map((s) => s.title)).toEqual(['Superstition', 'Ferry Lights', 'Unknown Song', 'Valerie']);
    expect(kept?.songs[0]).toMatchObject({ id: 'r1', songId: 's1', key: 'Em', bpm: 100, lyrics: 'la la', setNumber: 1 });
    expect(kept?.savedAt).toBe('2026-12-24T18:46:00.000Z');
  });
  it('a song added with no signal has its lyrics and chords; the others stay as they are', async () => {
    const there = { id: 'r9', songId: 's3', title: 'Valerie', key: 'Eb' };
    const out = await withKeptSongs([there, { songId: 's1', title: 'Superstition', setNumber: 2 }], 'u', 'b');
    expect(out[0]).toBe(there);
    expect(out[1]).toMatchObject({ songId: 's1', title: 'Superstition', key: 'Em', lyrics: 'la la', setNumber: 2 });
  });
  it('the order changed with no signal: every song keeps this gig’s note, who sings and its newer words', async () => {
    const mine = { songId: 's1', title: 'Superstition', setNumber: 1, lyrics: 'the new words', setlistNotes: 'Half step down', setlistVocalParts: { a: 1 } };
    expect((await withKeptSongs([mine], 'u', 'b'))[0]).toBe(mine);
  });
  it('the setlist changed after the pack was downloaded: Live has the songs read last, and the pack isn’t up to date', async () => {
    const pack = { setlistId: 'sl', songs: [{ songId: 's1', title: 'Superstition', setNumber: 1 }], savedAt: '2026-12-21T12:00:00Z' };
    const rows = (store.get('bw:u:b:repertoire') as { setlists: { rows: unknown[] }[] }).setlists[0].rows;
    rows.pop();
    expect((await savedLiveSongs(pack, 'u', 'b', 'sl', '?'))?.songs).toHaveLength(3);
    expect(await packIsBehind(pack, 'u', 'b')).toBe(true);
    // Downloaded after the repertoire was read, or the only one that has every song: the pack.
    expect(await savedLiveSongs({ ...pack, savedAt: '2026-12-24T20:00:00Z' }, 'u', 'b', 'sl', '?')).toMatchObject({ songs: pack.songs });
    expect(await packIsBehind({ ...pack, savedAt: '2026-12-24T20:00:00Z', rowsAt: '2026-12-24T18:40:00Z' }, 'u', 'b')).toBe(true);
    // One of its songs isn't on this device: the pack plays, and it still isn't up to date.
    rows.push(row('r4', 'gone', 3));
    expect(await savedLiveSongs(pack, 'u', 'b', 'sl', '?')).toBe(pack);
    expect(await packIsBehind(pack, 'u', 'b')).toBe(true);
    expect((await savedLiveSongs(null, 'u', 'b', 'sl', '?'))?.songs).toHaveLength(4);
  });
  it('the repertoire read after the pack, the setlist the same: the pack; another order: its songs keep their tempo map', async () => {
    const audio = 'sb://song-files/b/one.mp3';
    const tempoMap = { v: 1, audio: audioKey(audio), source: 'click', segments: [{ at: 0, bpm: 100 }, { at: 60_000, bpm: 120 }] };
    const kept = store.get('bw:u:b:repertoire') as { songs: { audio_url?: string }[]; setlists: { rows: { position: number }[] }[] };
    kept.songs[0].audio_url = audio;
    kept.setlists[0].rows.pop();
    const pack = { setlistId: 'sl', savedAt: '2026-12-21T12:00:00Z', songs: [
      { songId: 's1', title: 'Superstition', setNumber: 1, audio, tempoMap }, { songId: 's2', title: 'Ferry Lights', setNumber: 1 }, { songId: 's3', title: 'Valerie', setNumber: 2 },
    ] };
    expect(songTempo(pack.songs[0])?.segments).toHaveLength(2);
    expect(await savedLiveSongs(pack, 'u', 'b', 'sl', '?')).toBe(pack);
    kept.setlists[0].rows[1].position = 0;
    const live = await savedLiveSongs(pack, 'u', 'b', 'sl', '?');
    expect(live?.songs.map((s) => s.songId)).toEqual(['s2', 's1', 's3']);
    expect(songTempo(live!.songs[1])?.segments).toHaveLength(2);
  });
  it('the order saved in the setlist editor: every song keeps this gig’s note and who sings', () => {
    const before = [{ ...row('r1', 's1', 1), notes: 'Half step down' }, row('r2', 's2', 2)] as never;
    expect(rowsInOrder('sl', [{ id: 'r2', song_id: 's2', set_number: 1 }, { id: 'r1', song_id: 's1', set_number: 1 }, { id: 'r5', song_id: 's3', set_number: 1 }], before)).toMatchObject([
      { id: 'r2', position: 1 }, { id: 'r1', position: 2, notes: 'Half step down' }, { id: 'r5', position: 3 },
    ]);
  });
  it('reordered in Repertoire after a pack that is newer than the repertoire: Live has the order just saved', async () => {
    const kept = store.get('bw:u:b:repertoire') as { setlists: Record<string, unknown>[] };
    const pack = { setlistId: 'sl', savedAt: '2026-12-24T19:00:00Z', songs: ['s1', 's2'].map((songId) => ({ songId, title: songId, setNumber: 1 })) };
    Object.assign(kept.setlists[0], savedOrder(kept.setlists[0] as never, [{ id: 'r2', song_id: 's2', set_number: 1 }, { id: 'r1', song_id: 's1', set_number: 1 }], Date.parse('2026-12-24T19:10:00Z')));
    expect((await savedLiveSongs(pack, 'u', 'b', 'sl', '?'))?.songs.map((s) => s.songId)).toEqual(['s2', 's1']);
    expect(await packIsBehind(pack, 'u', 'b')).toBe(true);
    // Downloaded again after it: the pack.
    expect(await savedLiveSongs({ ...pack, savedAt: '2026-12-24T19:20:00Z' }, 'u', 'b', 'sl', '?')).toMatchObject({ songs: pack.songs });
  });
  it('a setlist not read last time is as old as its songs; an archived song still in it is there', async () => {
    const kept = store.get('bw:u:b:repertoire') as { setlists: { rowsAt?: number }[]; archived?: unknown[] };
    kept.setlists[0].rowsAt = Date.parse('2026-12-20T12:00:00Z');
    kept.archived = [song('gone', 'Old Friend')];
    const live = await keptLiveSetlist('u', 'b', 'sl', '?');
    expect(live).toMatchObject({ savedAt: '2026-12-20T12:00:00.000Z', whole: true });
    expect(live?.songs[2].title).toBe('Old Friend');
  });
  it('nothing kept, or not whole: null, so the page says it could not be loaded', async () => {
    expect(await keptLiveSetlist('u', 'b', 'half', '?')).toBeNull();
    expect(await keptLiveSetlist('u', 'b', 'other', '?')).toBeNull();
    expect(await keptLiveSetlist('someone', 'b', 'sl', '?')).toBeNull();
  });
});
