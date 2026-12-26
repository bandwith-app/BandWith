/**
 * Case 40 (12-20 feedback, DF9): saving the lyrics with one word changed
 * dropped every line timing, and said nothing while saving. Now the save
 * carries the timing over to the new words and says so: "Saved. Timing
 * kept", or which line to tap again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
  updateSong: vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null as Error | null })),
  saveLyrics: vi.fn(async (..._a: unknown[]): Promise<{ error: Error | null; conflict?: string | null }> => ({ error: null })),
  saveChart: vi.fn(async (..._a: unknown[]): Promise<{ error: Error | null; stale?: true }> => ({ error: null })),
  toast: vi.fn(),
  told: vi.fn(async (..._a: unknown[]) => {}),
}));
vi.mock('@/lib/services/songs', () => ({ updateSong: svc.updateSong, saveSongLyricsIfUnchanged: svc.saveLyrics, saveSongIfChartUnchanged: svc.saveChart }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: svc.told }));
vi.mock('@/lib/services/songFiles', () => ({ removeSongFiles: async () => {}, isStoredSongFile: () => false }));
vi.mock('@/lib/appToast', () => ({ showAppToast: svc.toast }));
// What the server holds now (null: the read fails, the save uses what the editor opened with).
const db = vi.hoisted(() => ({ stored: null as null | { lyrics: string | null; line_timing: unknown } }));
vi.mock('@/lib/supabase', () => {
  const chain = {
    select: () => chain,
    eq: () => chain,
    maybeSingle: async () => (db.stored ? { data: db.stored, error: null } : { data: null, error: { message: 'offline' } }),
  };
  return { supabase: { from: () => chain } };
});

import { saveSongEdit } from '../songEdit';
import { liveLines, lyricsHash, timingFromBars, validLineTiming } from '../lineTiming';
import { tapLines } from '../syncLines';
import { rowThenLines } from '../__fixtures__/liveReadySongs';
import type { Song } from '../services/songs';

const LYRICS = rowThenLines.lyrics;
const synced = timingFromBars(LYRICS, [0, 2, 2, 2, 2, 0, 2, 2], 4);
const song = (over: Partial<Song> = {}): Song =>
  ({ id: 's1', band_id: 'b1', title: 'Ferry Lights', status: 'ready', lyrics: LYRICS, bpm: 120, line_timing: synced, ...over }) as Song;

beforeEach(() => {
  db.stored = null;
  svc.saveLyrics.mockClear();
  svc.toast.mockClear();
});

describe('telling the band of a save', () => {
  it('once, by the save itself; or left to who asks to tell it later', async () => {
    svc.told.mockClear();
    await saveSongEdit(song(), { key: 'D' });
    expect(svc.told).toHaveBeenCalledWith('s1', ['key']);
    svc.told.mockClear();
    const tell = vi.fn();
    await saveSongEdit(song(), { key: 'D' }, { tell });
    expect(tell).toHaveBeenCalledWith(['key']);
    expect(svc.told).not.toHaveBeenCalled();
  });
});

describe('saving the lyrics keeps the line timing (case 40)', () => {
  it('one word changed: the timing is saved with the words, for them, and "Saved. Timing kept"', async () => {
    const edited = LYRICS.replace('Every horn a little louder', 'Every bell a little louder');
    const res = await saveSongEdit(song(), { lyrics: edited });
    const fields = svc.saveLyrics.mock.calls[0][3] as Record<string, unknown>;
    expect(validLineTiming(fields.line_timing, edited)).not.toBeNull();
    expect(validLineTiming(res.saved?.line_timing, edited)).not.toBeNull();
    expect(res.timing).toEqual({ kept: true, retap: [] });
    expect(svc.toast).toHaveBeenCalledWith('Saved. Timing kept', 'success');
  });

  it('a line added: the others keep their time, and the toast names the line to tap again', async () => {
    const edited = LYRICS.replace('Calling everyone I know', 'Calling everyone I know\nOne more for the road');
    const res = await saveSongEdit(song(), { lyrics: edited });
    // Kept by liveLines index; said as the Lyrics timing screen numbers it (the lines tapped).
    const at = liveLines(edited).findIndex((l) => l.text === 'One more for the road');
    const n = tapLines(edited).findIndex((l) => l.text === 'One more for the road') + 1;
    expect(res.timing).toEqual({ kept: true, retap: [at] });
    expect(svc.toast).toHaveBeenCalledWith(`Saved. Line ${n} · Tap its time again`, 'success');
  });

  it('a song with no timing, or the lyrics not changed: nothing about timing', async () => {
    await saveSongEdit(song({ line_timing: null }), { lyrics: `${LYRICS}\nMore` });
    expect((svc.saveLyrics.mock.calls[0][3] as Record<string, unknown>).line_timing).toBeUndefined();
    expect(svc.toast).not.toHaveBeenCalled();
  });

  it('a bandmate changed the lyrics meanwhile (conflict): nothing said about timing', async () => {
    svc.saveLyrics.mockResolvedValueOnce({ error: null, conflict: 'Their verse' });
    const edited = LYRICS.replace('horn', 'bell');
    const res = await saveSongEdit(song(), { lyrics: edited });
    expect(res.conflict).toBe('Their verse');
    expect(svc.toast).not.toHaveBeenCalled();
  });

  it('opened with no timing, but a bandmate tapped it since: the stored timing is carried (review 12-21)', async () => {
    db.stored = { lyrics: LYRICS, line_timing: synced };
    const edited = LYRICS.replace('Every horn a little louder', 'Every bell a little louder');
    const res = await saveSongEdit(song({ line_timing: null }), { lyrics: edited });
    const fields = svc.saveLyrics.mock.calls[0][3] as Record<string, unknown>;
    expect(validLineTiming(fields.line_timing, edited)).not.toBeNull();
    expect(res.timing).toEqual({ kept: true, retap: [] });
  });
});

describe('lines timed by a .lrc file, saved from where their timing isn’t known (review 12-22)', () => {
  it('a BPM accepted from a suggestion: they keep their moment of the recording', async () => {
    const words = 'Hold the light\nTill the morning';
    db.stored = {
      lyrics: words,
      bpm: 60,
      audio_url: 'b1/take.m4a',
      line_timing: { v: 1, hash: lyricsHash(words), at: [10, 20], mode: 'tap', from: 'lrc', ms: [10_000, 20_000] },
    } as never;
    await saveSongEdit(song({ lyrics: words, bpm: 60, line_timing: undefined }), { bpm: '120' });
    expect(svc.updateSong).toHaveBeenLastCalledWith('s1', expect.objectContaining({ bpm: 120, line_timing: expect.objectContaining({ at: [20, 40] }) }));
  });
});
