/**
 * Song editor redesign (12-15): one way to add a song, shared by the quick
 * add sheet, the song picker and the repertoire. The picker used to skip the
 * duplicate check, the catalogue source and the band notification.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ existing: [] as Array<{ title: string; artist: string | null }> }));
vi.mock('@/lib/supabase', () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    or: () => chain,
    ilike: async () => ({ data: db.existing, error: null }),
  };
  return { supabase: { from: () => chain } };
});
const svc = vi.hoisted(() => ({
  createSong: vi.fn(async (row: Record<string, unknown>) => ({ data: { id: 'new', ...row }, error: null as Error | null })),
  uploadSongFile: vi.fn(async (..._a: unknown[]) => ({ ref: 'song-files/b1/rec.mp3', kind: 'audio', error: null }) as { ref: string | null; kind: string | null; error: Error | null }),
  removeSongFiles: vi.fn(async (..._a: unknown[]) => {}),
}));
const sent = vi.hoisted(() => ({ readSongNow: vi.fn(), saveSongDraft: vi.fn() }));
vi.mock('@/lib/songDraftSave', () => ({ readSongNow: sent.readSongNow, saveSongDraft: sent.saveSongDraft }));
vi.mock('@/lib/services/songs', () => ({ createSong: svc.createSong, NOT_ARCHIVED: 'x' }));
vi.mock('@/lib/services/songFiles', () => ({
  uploadSongFile: svc.uploadSongFile,
  removeSongFiles: svc.removeSongFiles,
  safeHttpsUrl: (u?: string | null) => (u && /^https:\/\//.test(u.trim()) ? u.trim() : undefined),
}));

import { quickAddSong, linkFields, type QuickAddInput } from '../quickAddSong';
import { setOfflineQueueUser } from '@/lib/offline/syncQueue';

const base: QuickAddInput = { bandId: 'b1', isAdmin: true, userId: 'u1', title: 'Hudson River Blues', artist: 'Velvet Static' };

beforeEach(() => {
  // The songs an earlier test left waiting count as there.
  localStorage.clear();
  setOfflineQueueUser('u1');
  db.existing = [];
  svc.createSong.mockClear();
  svc.uploadSongFile.mockClear();
  svc.removeSongFiles.mockClear();
});

describe('quickAddSong', () => {
  it('stops once at a song already in the library, and adds a copy when asked again', async () => {
    db.existing = [{ title: 'Hudson River Blues', artist: 'Velvet Static' }];
    const first = await quickAddSong(base);
    expect(first.duplicateOf).toBe('Hudson River Blues');
    expect(svc.createSong).not.toHaveBeenCalled();
    const again = await quickAddSong({ ...base, allowDuplicate: true });
    // 317: the id is made on the phone and sent with the row (a second send meets it).
    expect(again.song?.id).toBe(svc.createSong.mock.calls[0][0].id);
  });

  it('an admin picks Ready or Learning (the server tells the band, 337)', async () => {
    const { song } = await quickAddSong({ ...base, status: 'learning', key: 'Bb', bpm: '96', durationSeconds: 210 });
    expect(svc.createSong).toHaveBeenCalledWith(expect.objectContaining({ status: 'learning', key: 'Bb', bpm: 96, duration_seconds: 210, source: 'manual', band_id: 'b1' }));
    expect(song).toBeTruthy();
  });

  it('a member suggests: status suggested, no band notice (the server tells the admins)', async () => {
    await quickAddSong({ ...base, isAdmin: false, status: 'ready' });
    expect(svc.createSong).toHaveBeenCalledWith(expect.objectContaining({ status: 'suggested' }));
  });

  it('a catalogue pick kept as picked is saved as catalog', async () => {
    await quickAddSong({ ...base, title: 'Superstition', artist: 'Stevie Wonder', catalog: { title: 'Superstition', artist: 'Stevie Wonder' } });
    expect(svc.createSong).toHaveBeenCalledWith(expect.objectContaining({ source: 'catalog' }));
  });

  it('uploads the recording, in the member’s own folder for a suggestion', async () => {
    const file = new File(['x'], 'rec.mp3', { type: 'audio/mpeg' });
    await quickAddSong({ ...base, isAdmin: false, recording: file });
    expect(svc.uploadSongFile).toHaveBeenCalledWith('b1', file, { suggestedBy: 'u1' });
    expect(svc.createSong).toHaveBeenCalledWith(expect.objectContaining({ audio_url: 'song-files/b1/rec.mp3' }));
  });

  it('removes the upload again when the song is not saved', async () => {
    svc.createSong.mockResolvedValueOnce({ data: null as never, error: Object.assign(new Error('refused'), { code: '42501' }) });
    const file = new File(['x'], 'rec.mp3', { type: 'audio/mpeg' });
    const res = await quickAddSong({ ...base, recording: file });
    expect(res.error).toBeTruthy();
    expect(svc.removeSongFiles).toHaveBeenCalledWith(['song-files/b1/rec.mp3']);
  });

  it('keeps imported lyrics and chord chart', async () => {
    await quickAddSong({ ...base, lyrics: '# Verse\n[C]Hello there\n\n\n', chordChart: { title: 'X', composer: '', key: 'C', bars: [] } as never });
    const row = svc.createSong.mock.calls[0][0];
    expect(row.lyrics).toMatch(/Hello there$/);
    expect(row.chord_chart).toBeTruthy();
  });

  it('refuses a link that is not https', async () => {
    const res = await quickAddSong({ ...base, link: 'http://example.com/a.mp3' });
    expect(res.error).toBeTruthy();
    expect(svc.createSong).not.toHaveBeenCalled();
  });
});

describe('linkFields', () => {
  it('sorts a link into Spotify, YouTube or a recording link', () => {
    expect(linkFields('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC')).toEqual({ spotify_id: '4uLU6hMCjMI75M1A2tKUQC' });
    expect(linkFields('https://youtu.be/abc')).toEqual({ youtube_url: 'https://youtu.be/abc' });
    expect(linkFields('https://example.com/demo.mp3')).toEqual({ audio_url: 'https://example.com/demo.mp3' });
    expect(linkFields('javascript:alert(1)')).toEqual({});
  });

  it('the same song added again while the first is still saving: caught as already there (317 review)', async () => {
    let finish: (v: unknown) => void = () => {};
    svc.createSong.mockImplementationOnce(() => new Promise((r) => (finish = r)) as never);
    const before = svc.createSong.mock.calls.length;
    const first = quickAddSong(base);
    await vi.waitFor(() => expect(svc.createSong.mock.calls.length).toBe(before + 1));
    const second = await quickAddSong(base);
    expect(second.duplicateOf).toBe('Hudson River Blues');
    finish({ data: { id: 'x', title: 'Hudson River Blues' }, error: null });
    await first;
  });
});

// 335: the recording and the backing track, from the start.
describe('a backing track', () => {
  const file = (n: string) => new File([new Uint8Array(8)], n, { type: 'audio/mpeg' });
  it('both files: the one the band plays with in front, the track in its own folder', async () => {
    svc.uploadSongFile.mockImplementation(async (_b: unknown, f: any, o: any) => ({ ref: `sb://song-files/b1/${o?.track ? 'track' : 'audio'}/${f.name}`, kind: 'audio', error: null }));
    await quickAddSong({ ...base, recording: file('take.mp3'), track: file('track.mp3'), more: { backing_track: true } });
    expect(svc.createSong).toHaveBeenCalledWith(expect.objectContaining({ audio_url: 'sb://song-files/b1/track/track.mp3', other_audio_url: 'sb://song-files/b1/audio/take.mp3', backing_track: true }));
  });
  it('only a track: it is the song’s file, and no second column is sent', async () => {
    svc.uploadSongFile.mockImplementation(async (_b: unknown, f: any) => ({ ref: `sb://song-files/b1/track/${f.name}`, kind: 'audio', error: null }));
    await quickAddSong({ ...base, track: file('track.mp3'), more: { backing_track: true } });
    const sent = svc.createSong.mock.calls[0][0];
    expect(sent.audio_url).toBe('sb://song-files/b1/track/track.mp3');
    expect('other_audio_url' in sent).toBe(false);
  });
});

describe('a new song with the tempo of its recording (12-26)', () => {
  it('is saved with it, on the uploaded file', async () => {
    const recording = new File(['x'], 'take.m4a');
    await quickAddSong({ ...base, bpm: '117', recording, clock: { source: 'audio', segments: [{ at: 0, bpm: 117.4 }], bar1: 2040 } });
    const row = svc.createSong.mock.calls[0][0] as { audio_url: string; bpm: number; first_downbeat_ms: number; tempo_map: { audio: string } };
    expect(row).toMatchObject({ bpm: 117, first_downbeat_ms: 2040, tempo_map: { segments: [{ at: 0, bpm: 117.4 }] } });
    expect(row.tempo_map.audio).toMatch(/^[0-9a-f]{8}$/);
  });
  it('without the file, without it', async () => {
    await quickAddSong({ ...base, bpm: '117', clock: { source: 'audio', segments: [], bar1: 2040 } });
    expect(svc.createSong.mock.calls[0][0]).not.toHaveProperty('first_downbeat_ms');
  });
});

// Fifth walk, Z1: the waiting song was sent while its sheet was open; Save refused and the words could only be thrown away.
describe('a waiting song sent while its sheet was open', () => {
  const was = { id: 's1', band_id: 'b1', title: 'Paper Comet', status: 'ready' } as never;
  // A bandmate added the key after it arrived.
  const now = { id: 's1', band_id: 'b1', title: 'Paper Comet', status: 'ready', key: 'Am', updated_at: '2026-12-28T10:00:00Z' };
  const typed: QuickAddInput = { bandId: 'b1', isAdmin: true, userId: 'u1', title: 'Paper Comet', status: 'ready', lyrics: 'Words typed here', waitingId: 's1', waiting: was };

  beforeEach(() => {
    sent.readSongNow.mockReset().mockResolvedValue(now);
    sent.saveSongDraft.mockReset().mockImplementation(async (loaded: Record<string, unknown>, draft: { lyrics: string }) => ({ saved: { ...loaded, lyrics: draft.lyrics } }));
  });

  it('saves what was changed on the sent song, and nothing else', async () => {
    const res = await quickAddSong(typed);
    expect(res.error).toBeUndefined();
    expect(res.song).toMatchObject({ id: 's1', lyrics: 'Words typed here' });
    const [loaded, draft] = sent.saveSongDraft.mock.calls[0] as unknown as [Record<string, unknown>, Record<string, unknown>];
    expect(loaded).toMatchObject({ key: 'Am' });
    expect(draft).toMatchObject({ lyrics: 'Words typed here', key: 'Am', title: 'Paper Comet' });
    expect(svc.createSong).not.toHaveBeenCalled();
  });

  it('says so, true, when the song was deleted meanwhile', async () => {
    sent.readSongNow.mockResolvedValue(null);
    const res = await quickAddSong(typed);
    expect(res.error?.message).toBe('This song is no longer in your library, so it can’t be saved. What you typed is still here.');
  });

  it('says so when a member can’t change it any more', async () => {
    const res = await quickAddSong({ ...typed, isAdmin: false, lyrics: undefined, title: 'Paper Comet 2' });
    expect(res.error?.message).toBe('This song was sent meanwhile, and only an admin can change it now. What you typed is still here.');
    expect(sent.saveSongDraft).not.toHaveBeenCalled();
  });
});
