import { describe, expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { sameSong, sourcesOf, tabOf, viewFor, viewsOf } from '../views';

const chart: SongChart = { v: 1, source: 'ireal', title: 'x', sections: [{ label: 'A', bars: [{ chords: ['C'] }] }] };

describe('the tabs of a song', () => {
  it('has the chart only when the song has one, and lyrics when there is nothing else', () => {
    expect(viewsOf({ lyrics: '[C]Paper boats' })).toEqual(['lyrics']);
    expect(viewsOf({ chart })).toEqual(['structure']);
    expect(viewsOf({ lyrics: 'Paper boats', chart, score: 'a.pdf' })).toEqual(['lyrics', 'structure', 'score']);
    expect(viewsOf({})).toEqual(['lyrics']);
    expect(tabOf('chords')).toBe('lyrics');
  });
  it('opens on the wanted view or the nearest', () => {
    expect(viewFor({ lyrics: 'Paper boats' }, 'chords')).toBe('chords');
    expect(viewFor({ chart }, 'lyrics')).toBe('structure');
    expect(viewFor({ chart }, 'score')).toBe('structure');
    expect(viewFor({ score: 'a.pdf', chart }, 'lyrics')).toBe('structure');
    expect(viewFor({ lyrics: 'Paper boats' }, 'score')).toBe('chords');
  });
});

describe('where a song sounds from', () => {
  it('lists the file, then YouTube, then Spotify, and skips links that are not one', () => {
    expect(sourcesOf({ spotify_id: '4uLU6hMCjMI75M1A2tKUQC', youtube_url: 'https://youtu.be/dQw4w9WgXcQ', audio_url: 'songs/a.mp3' })).toEqual(['rec', 'youtube', 'spotify']);
    expect(sourcesOf({ youtube_url: 'https://example.com/video', spotify_id: '' })).toEqual([]);
  });
});

describe('the same song', () => {
  const songs = [{ title: 'Night Ferry', artist: 'The Hudson Rowers' }, { title: 'Slow Tide', artist: null }];
  it('is the same title with an artist that does not say otherwise', () => {
    expect(sameSong(songs, 'night ferry ', '')).toBe(songs[0]);
    expect(sameSong(songs, 'Night Ferry', 'the hudson rowers')).toBe(songs[0]);
    expect(sameSong(songs, 'Night Ferry', 'Someone Else')).toBeUndefined();
    expect(sameSong(songs, 'Slow Tide', 'Anyone')).toBe(songs[1]);
    expect(sameSong(songs, '  ', '')).toBeUndefined();
  });
});
