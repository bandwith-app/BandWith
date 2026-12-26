import { describe, expect, it } from 'vitest';
import { filesOf, isTrackFile, placeFiles, songHeard, songWith, timingsOf } from '../songAudio';
import { songFor, sourcesOf } from '../songPage/sources';
import { audioKey } from '../tempoMap';
import { draftChanges, draftOf } from '../songDraft';
import { replacedFiles } from '../songPayload';
import { withBandFiles, type BandFiles } from '../mySongs/files';
import { demoTwoFiles } from '../demo/demoSongFiles';
import type { Song } from '../services/songs';

const TAKE = 'sb://song-files/velvet/audio/1-take.mp3';
const TRACK = 'sb://song-files/velvet/track/2-track.wav';
const OLD_TRACK = 'sb://song-files/velvet/audio/3-track.wav';
const slot = (ref: string | null) => ({ ref, file: null, link: '' });
const song = (more: Partial<Song> = {}) => ({ id: 's', band_id: 'velvet', title: 'Harbor Lights', status: 'ready', audio_url: TAKE, backing_track: false, ...more }) as Song;

describe('a song and its two files (335)', () => {
  it('one file is the recording, whatever it is used for; added as a track, the track', () => {
    expect(isTrackFile(TRACK)).toBe(true);
    expect(isTrackFile('https://example.com/track/x.mp3')).toBe(false);
    expect(filesOf(song())).toEqual({ recording: TAKE, track: null });
    expect(filesOf(song({ backing_track: true }))).toEqual({ recording: TAKE, track: null });
    expect(filesOf(song({ audio_url: TRACK }))).toEqual({ recording: null, track: TRACK });
    expect(filesOf({})).toEqual({ recording: null, track: null });
  });
  it('with two, the folder says it, or else the switch', () => {
    expect(filesOf(song({ other_audio_url: TRACK }))).toEqual({ recording: TAKE, track: TRACK });
    expect(filesOf(song({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true }))).toEqual({ recording: TAKE, track: TRACK });
    expect(filesOf(song({ audio_url: OLD_TRACK, other_audio_url: TAKE, backing_track: true }))).toEqual({ recording: TAKE, track: OLD_TRACK });
    expect(filesOf(song({ audio_url: TAKE, other_audio_url: OLD_TRACK }))).toEqual({ recording: TAKE, track: OLD_TRACK });
  });
  it('the one the band plays with goes in front; one alone too', () => {
    const both = { recording: TAKE, track: TRACK };
    expect(placeFiles(both, true)).toEqual({ audio_url: TRACK, other_audio_url: TAKE });
    expect(placeFiles(both, false)).toEqual({ audio_url: TAKE, other_audio_url: TRACK });
    expect(placeFiles({ recording: null, track: TRACK }, false)).toEqual({ audio_url: TRACK, other_audio_url: null });
    expect(placeFiles({ recording: TAKE, track: null }, true)).toEqual({ audio_url: TAKE, other_audio_url: null });
  });
  it('sources: one file as always, two apart; what is heard first is the recording', () => {
    expect(sourcesOf(song())).toEqual(['recording']);
    expect(sourcesOf(song({ backing_track: true }))).toEqual(['track']);
    const two = song({ audio_url: OLD_TRACK, other_audio_url: TAKE, backing_track: true, first_downbeat_ms: 300 } as Partial<Song>);
    expect(sourcesOf(two)).toEqual(['recording', 'track']);
    const heard = songHeard(two);
    expect(heard).toMatchObject({ audio_url: TAKE, other_audio_url: OLD_TRACK, first_downbeat_ms: null });
    // The same song, said again: nothing turns back.
    expect(songHeard(heard)).toBe(heard);
    expect(filesOf(heard)).toEqual(filesOf(two));
    expect(songFor(heard, 'track').audio_url).toBe(OLD_TRACK);
    expect(songWith(song({ backing_track: true }), 'track')).toEqual(song({ backing_track: true }));
  });
  it('the timings are the file’s own; a file the song no longer has gets none', () => {
    const own = { tempo_map: { audio: audioKey(TRACK) }, first_downbeat_ms: 300 };
    const others = { tempo_map: { audio: audioKey(TAKE) }, first_downbeat_ms: 1200 };
    const row = { audio_url: TRACK, other_audio_url: TAKE, backing_track: true, ...own, other_audio_timing: others };
    expect(timingsOf(row, TRACK)?.first_downbeat_ms).toBe(300);
    expect(timingsOf(row, TAKE)?.first_downbeat_ms).toBe(1200);
    expect(timingsOf({ ...row, other_audio_timing: null }, TAKE)).toEqual({});
    expect(timingsOf(row, OLD_TRACK)).toBeNull();
    // A song of mine that plays the band's: by the file's mark, whichever way the band has turned them since.
    const mine = { ...row, audio_url: null, other_audio_url: null };
    expect(timingsOf(mine, TAKE)?.first_downbeat_ms).toBe(1200);
    expect(timingsOf({ ...mine, backing_track: false }, TRACK)?.first_downbeat_ms).toBe(300);
    const unmarked = { audio_url: null, backing_track: true, first_downbeat_ms: 300, other_audio_timing: { first_downbeat_ms: 1200 } };
    expect(timingsOf(unmarked, TRACK)?.first_downbeat_ms).toBe(300);
    expect(timingsOf(unmarked, TAKE)?.first_downbeat_ms).toBe(1200);
    // The band has another recording now: bar 1 of the one before isn't its own.
    expect(timingsOf(mine, OLD_TRACK)).toBeNull();
    expect(timingsOf({ audio_url: null, ...others }, OLD_TRACK)).toBeNull();
  });
});

describe('the editor’s save', () => {
  const change = (s: Song, patch: object) => draftChanges(s, { ...draftOf(s), ...patch });
  it('a track added: it goes in front, the recording beside it', () => {
    expect(change(song(), { track: slot(TRACK), backingTrack: true })).toEqual({ backing_track: true, audio_url: TRACK, other_audio_url: TAKE });
    expect(change(song(), { track: slot(TRACK) })).toEqual({ other_audio_url: TRACK });
  });
  it('one file: the columns of always, and nothing else', () => {
    expect(change(song(), { backingTrack: true })).toEqual({ backing_track: true });
    expect(change(song(), { audio: slot(null) })).toEqual({ audio_url: null });
    expect(change(song(), { title: 'New' })).toEqual({ title: 'New' });
  });
  it('turned, replaced, removed', () => {
    const two = song({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    expect(change(two, { title: 'New' })).toEqual({ title: 'New' });
    expect(change(two, { backingTrack: false })).toEqual({ backing_track: false, audio_url: TAKE, other_audio_url: TRACK });
    expect(change(two, { track: slot(OLD_TRACK) })).toEqual({ audio_url: OLD_TRACK, other_audio_url: TAKE });
    expect(change(two, { track: slot(null) })).toEqual({ audio_url: TAKE, other_audio_url: null });
    expect(change(two, { audio: slot(null) })).toEqual({ other_audio_url: null });
  });
  it('a file that changed place stays in storage; one let go is removed', () => {
    const opened = { audioUrl: TRACK, otherAudioUrl: TAKE, chartUrl: null };
    expect(replacedFiles(opened, { audio_url: TAKE, other_audio_url: TRACK })).toEqual([]);
    expect(replacedFiles(opened, { audio_url: TAKE, other_audio_url: null })).toEqual([TRACK]);
    expect(replacedFiles(opened, { audio_url: OLD_TRACK })).toEqual([TRACK]);
    expect(replacedFiles({ audioUrl: TAKE, chartUrl: 'c' }, { chart_url: null })).toEqual(['c']);
  });
});

describe('a band’s two files on a song of mine', () => {
  const lent = (more: Partial<BandFiles>) => ({ audio_url: null, other_audio_url: null, backing_track: false, recordingFrom: 'Velvet Static', recordingBandId: 'velvet', chart_url: null, chartFrom: '', score: null, ...more }) as BandFiles;
  const mine = (more: Partial<Song> = {}) => song({ audio_url: undefined, ...more });
  it('both are played, the way mine says, also after the band turns them', () => {
    const before = lent({ audio_url: TRACK, other_audio_url: TAKE, backing_track: true });
    const after = lent({ audio_url: TAKE, other_audio_url: TRACK });
    for (const l of [before, after]) {
      expect(withBandFiles(mine({ backing_track: true }), l)).toMatchObject({ audio_url: TRACK, other_audio_url: TAKE });
      expect(withBandFiles(mine(), l)).toMatchObject({ audio_url: TAKE, other_audio_url: TRACK });
    }
  });
  it('one file: as before; my own recording stays mine beside the band’s track', () => {
    expect(withBandFiles(mine({ backing_track: true }), lent({ audio_url: TAKE, backing_track: true }))).toEqual({ ...mine({ backing_track: true }), audio_url: TAKE, chart_url: null });
    const own = song({ chart_url: 'sb://song-files/me/chart/c.pdf' });
    expect(withBandFiles(own, lent({ audio_url: OLD_TRACK }))).toBe(own);
    expect(withBandFiles(own, lent({ audio_url: TRACK, other_audio_url: OLD_TRACK, backing_track: true }))).toMatchObject({ audio_url: TAKE, other_audio_url: TRACK });
  });
});

describe('the demo keeps them as the database does', () => {
  const row = { audio_url: TRACK, other_audio_url: TAKE, backing_track: true, first_downbeat_ms: 300, tempo_map: null, track_arrangement: null, line_timing: null, other_audio_timing: { first_downbeat_ms: 1200 } };
  const write = (old: Record<string, unknown>, patch: object) => {
    const next = { ...old, ...patch };
    demoTwoFiles(next, old);
    return next;
  };
  it('turned by the switch alone, once; the timings follow', () => {
    const off = write(row, { backing_track: false });
    expect(off).toMatchObject({ audio_url: TAKE, other_audio_url: TRACK, first_downbeat_ms: 1200, other_audio_timing: { first_downbeat_ms: 300 } });
    expect(write(off, { backing_track: false })).toMatchObject({ audio_url: TAKE });
    expect(write(off, { ...row, backing_track: false, other_audio_url: TRACK })).toMatchObject({ audio_url: TAKE, other_audio_url: TRACK, first_downbeat_ms: 1200 });
  });
  it('the front file removed: the other takes its place and nothing starts on stage', () => {
    expect(write(row, { audio_url: null })).toMatchObject({ audio_url: TAKE, other_audio_url: null, backing_track: false, first_downbeat_ms: 1200 });
  });
});
