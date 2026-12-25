import { describe, expect, it } from 'vitest';
import { isFile, isOutside, sourcesOf } from '../sources';

describe('what a song can be played from', () => {
  it('its file first, by what the band says it is, then YouTube and Spotify', () => {
    const all = { audio_url: 'sb://song-files/a.mp3', youtube_url: 'https://youtu.be/aqz-KE-bpKQ', spotify_id: '4uLU6hMCjMI75M1A2tKUQC' };
    expect(sourcesOf(all)).toEqual(['recording', 'youtube', 'spotify']);
    expect(sourcesOf({ ...all, backing_track: true })[0]).toBe('track');
    expect(sourcesOf({})).toEqual([]);
  });
  it('a link that isn’t a video, or not a Spotify track, is not a source', () => {
    expect(sourcesOf({ youtube_url: 'https://www.youtube.com/@somebody', spotify_id: 'not one' })).toEqual([]);
  });
  it('only a file is the page’s own clock', () => {
    expect([isFile('track'), isFile('youtube'), isOutside('spotify'), isOutside('none'), isOutside(null)]).toEqual([true, false, true, false, false]);
  });
});
