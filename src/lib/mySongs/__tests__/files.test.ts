import { describe, expect, it } from 'vitest';
import type { SongLink } from '@/lib/services/mySongs';
import { bandFilesOf, recordingStopped, withBandFiles } from '../files';

const link = (band: string, x: Partial<SongLink>): SongLink => ({ id: band, song_id: 'mine', band_id: band, band_name: band, source_song_id: `${band}-song`, base: {}, member: true, song: {}, files: null, proposal: null, recording: true, ...x });
const files = (audio_url: string | null, chart_url: string | null = null, score = false) => ({ audio_url, chart_url, score });
const none = { audio_url: null as string | null, chart_url: null as string | null };

describe('the bands’ files on a song of mine', () => {
  it('each from the first band that has it, with whose it is', () => {
    const got = bandFilesOf([link('Velvet Static', { files: files(null, 'chart.pdf') }), link('Night Owls', { files: files('take.mp3', 'other.pdf', true) })]);
    expect(got).toEqual({ audio_url: 'take.mp3', other_audio_url: null, backing_track: false, recordingFrom: 'Night Owls', recordingBandId: 'Night Owls', chart_url: 'chart.pdf', chartFrom: 'Velvet Static', score: { bandId: 'Night Owls', songId: 'Night Owls-song' } });
    expect(bandFilesOf([link('Velvet Static', {})])).toBeNull();
  });
  it('mine first; the song itself is never changed', () => {
    const lent = bandFilesOf([link('Velvet Static', { files: files('take.mp3', 'chart.pdf') })]);
    expect(withBandFiles(none, lent)).toEqual({ audio_url: 'take.mp3', chart_url: 'chart.pdf' });
    expect(withBandFiles({ ...none, audio_url: 'mine.mp3' }, lent)).toEqual({ audio_url: 'mine.mp3', chart_url: 'chart.pdf' });
    expect(none).toEqual({ audio_url: null, chart_url: null });
    expect(withBandFiles(none, null)).toBe(none);
  });
});

describe('the band’s recording stopped', () => {
  it.each([
    ['I left the band', none, [link('a', { member: false, song: null })], true],
    ['the band took it away', none, [link('a', { files: files(null) })], true],
    ['another band still lends one', none, [link('a', {}), link('b', { files: files('take.mp3') })], false],
    ['I have my own', { ...none, audio_url: 'mine.mp3' }, [link('a', {})], false],
    ['there never was one', none, [link('a', { recording: false })], false],
  ] as const)('%s', (_, song, links, said) => {
    expect(recordingStopped(song, links)).toBe(said);
  });
});
