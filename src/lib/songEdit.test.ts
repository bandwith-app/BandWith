/**
 * Song editor redesign (12-15): the song page's sections each save their own
 * fields, only what changed, through one save model.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const svc = vi.hoisted(() => ({
  updateSong: vi.fn(async (..._a: unknown[]) => ({ data: {}, error: null as Error | null })),
  saveLyrics: vi.fn(async (..._a: unknown[]): Promise<{ error: Error | null; conflict?: string | null }> => ({ error: null })),
  notify: vi.fn(async (..._a: unknown[]) => {}),
  remove: vi.fn(async (..._a: unknown[]) => {}),
  saveChart: vi.fn(async (..._a: unknown[]): Promise<{ error: Error | null; stale?: true }> => ({ error: null })),
}));
vi.mock('@/lib/services/songs', () => ({ updateSong: svc.updateSong, saveSongLyricsIfUnchanged: svc.saveLyrics, saveSongIfChartUnchanged: svc.saveChart }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySongUpdated: svc.notify }));
vi.mock('@/lib/services/songFiles', () => ({ removeSongFiles: svc.remove, isStoredSongFile: (r?: string | null) => !!r && r.startsWith('song-files/') }));

import { formValuesOf, splitChordsLink, joinChordsLink, openSongAt, saveSongEdit, takeSongTarget } from './songEdit';
import type { Song } from './services/songs';

const song = (over: Partial<Song> = {}): Song =>
  ({ id: 's1', band_id: 'b1', title: 'September', artist: 'Earth, Wind & Fire', status: 'ready', lyrics: 'Do you remember', notes: 'Horns on the intro', key: 'A', bpm: 126, ...over }) as Song;

beforeEach(() => {
  svc.updateSong.mockClear();
  svc.saveLyrics.mockClear();
  svc.notify.mockClear();
  svc.remove.mockClear();
  svc.saveChart.mockClear();
});

describe('saveSongEdit with chartBase (chord analyzer, 12-15)', () => {
  const opened = { v: 1, source: 'ireal', title: 'September', sections: [] };
  const found = { v: 1 as const, source: 'audio-analysis' as const, title: 'September', time: '4/4', sections: [{ label: null, bars: [{ chords: ['A', '/', '/', '/'] }] }] };
  it('writes the chart only over the one the sheet opened with', async () => {
    const res = await saveSongEdit(song({ chord_chart: opened } as Partial<Song>), { chordChart: { value: found }, key: 'A' }, { chartBase: opened });
    expect(svc.saveChart).toHaveBeenCalledWith('s1', { chord_chart: found }, { chart: opened, lyrics: undefined });
    expect(svc.updateSong).not.toHaveBeenCalled();
    expect(svc.saveLyrics).not.toHaveBeenCalled();
    expect(res.saved?.chord_chart).toEqual(found);
  });
  it('changed meanwhile: stale, nothing announced', async () => {
    svc.saveChart.mockResolvedValueOnce({ error: null, stale: true });
    const seen = vi.fn();
    window.addEventListener('bw:song-saved', seen);
    const res = await saveSongEdit(song({ chord_chart: opened } as Partial<Song>), { chordChart: { value: found } }, { chartBase: opened });
    window.removeEventListener('bw:song-saved', seen);
    expect(res).toEqual({ stale: true });
    expect(svc.notify).not.toHaveBeenCalled();
    expect(seen).not.toHaveBeenCalled();
  });
});

describe('Chords link', () => {
  it('comes back out of the notes it was folded into (it used to vanish from the form)', () => {
    expect(splitChordsLink('Horns on the intro\nChords: https://tabs.example.com/september')).toEqual({
      notes: 'Horns on the intro',
      chordsUrl: 'https://tabs.example.com/september',
    });
    expect(splitChordsLink('Accordi: https://tabs.example.com/x')).toEqual({ notes: '', chordsUrl: 'https://tabs.example.com/x' });
    expect(splitChordsLink('Just notes')).toEqual({ notes: 'Just notes', chordsUrl: '' });
  });
  it('goes back with the notes, once', () => {
    expect(joinChordsLink('Horns on the intro', 'https://tabs.example.com/september', 'Chords')).toBe('Horns on the intro\nChords: https://tabs.example.com/september');
    expect(joinChordsLink('', '', 'Chords')).toBe('');
  });
});

describe('saveSongEdit', () => {
  it('writes only the fields this section changed, and tells the band', async () => {
    const s = song();
    const res = await saveSongEdit(s, { key: 'Bb', bpm: '126' });
    expect(res.error).toBeUndefined();
    expect(svc.updateSong).toHaveBeenCalledWith('s1', { key: 'Bb' });
    expect(svc.notify).toHaveBeenCalledWith('s1', ['key']);
    expect(res.saved).toMatchObject({ key: 'Bb' });
  });
  it('nothing changed: nothing written', async () => {
    const res = await saveSongEdit(song(), { key: 'A' });
    expect(svc.updateSong).not.toHaveBeenCalled();
    expect(res.saved).toBeTruthy();
  });
  it('lyrics go only over the lyrics this section opened (a bandmate’s newer ones are never erased)', async () => {
    svc.saveLyrics.mockResolvedValueOnce({ error: null, conflict: 'Their new verse' });
    const res = await saveSongEdit(song(), { lyrics: 'My new verse' }, { lyricsBase: 'Do you remember' });
    expect(svc.saveLyrics).toHaveBeenCalledWith('s1', 'My new verse', 'Do you remember', {});
    expect(res.conflict).toBe('Their new verse');
    expect(svc.notify).not.toHaveBeenCalled();
  });
  it('a replaced stored recording is removed after the save; a link is never touched', async () => {
    await saveSongEdit(song({ audio_url: 'song-files/b1/old.mp3' }), { audioUrl: 'https://example.com/new.mp3' });
    expect(svc.updateSong).toHaveBeenCalledWith('s1', { audio_url: 'https://example.com/new.mp3' });
    expect(svc.remove).toHaveBeenCalledWith(['song-files/b1/old.mp3']);
    svc.remove.mockClear();
    await saveSongEdit(song({ audio_url: 'https://example.com/a.mp3' }), { audioUrl: null });
    expect(svc.remove).toHaveBeenCalledWith([]);
  });
  it('the live fields keep their stored values when another section saves', () => {
    const v = formValuesOf(song({ time_signature: '6/8', count_in_bars: 2, pickup_beats: 1, backing_track: true }));
    expect(v).toMatchObject({ timeSignature: '6/8', countInBars: 2, pickupBeats: 1, backingTrack: true });
  });
});

describe('openSongAt with no Repertoire on screen', () => {
  it('asks for the Repertoire with that song: it isn’t sent to its list once it has it (the second time from Home)', () => {
    const asked: unknown[] = [];
    const on = (e: Event) => asked.push((e as CustomEvent).detail);
    window.addEventListener('push-navigate', on);
    openSongAt({ id: 's9', page: true, back: () => {} });
    window.removeEventListener('push-navigate', on);
    expect(asked).toEqual([{ screen: 'repertoire', song: 's9' }]);
    expect(takeSongTarget()?.id).toBe('s9');
  });
});
