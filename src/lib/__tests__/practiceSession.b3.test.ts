/**
 * Cases 51 and 52 (12-20 feedback, PT26): a setlist practiced in order.
 * Before, a song ended and you went back to look for the next one. Now the
 * reader knows where it is in the setlist ("2 of 3 · Rooftop set"), steps
 * back and forth, and the next song opens and starts by itself when one ends.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const ended = vi.hoisted(() => ({ listener: null as null | ((trackId: string) => void) }));
const playTrack = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('../audioPlayer', () => ({
  playTrack,
  stopPlayer: vi.fn(),
  restartPlayer: vi.fn(),
  togglePlay: vi.fn(),
  onPlayerChange: () => () => undefined,
  playerState: () => ({ track: null, ref: null, status: 'idle', position: 0, duration: 0, error: null, sourceUrl: null }),
  onPlayerEnded: (l: (trackId: string) => void) => {
    ended.listener = l;
    return () => {
      ended.listener = null;
    };
  },
}));

import { __resetPracticeSession, practiceStep, startPractice } from '../practiceSession';
import { closeLyrics, currentLyricsDoc } from '../lyrics';

const SONGS = [
  { id: 's1', title: 'Superstition', lyrics: 'Rooftop lights tonight', bpm: 100, audio_url: null },
  { id: 's2', title: 'Ferry Lights', lyrics: 'Ferry lights across the water', bpm: 120, audio_url: 'sb://song-files/b/ferry.m4a' },
  { id: 's3', title: 'Valerie', lyrics: 'Harbor wind keeps calling', bpm: 112, audio_url: 'sb://song-files/b/valerie.m4a' },
];

afterEach(() => {
  __resetPracticeSession();
  closeLyrics();
  playTrack.mockClear();
});

describe('52 practicing a setlist', () => {
  it('the reader knows where it is in the setlist and what comes next', () => {
    startPractice(SONGS, 0, { name: 'Rooftop set' });
    expect(currentLyricsDoc()?.title).toBe('Superstition');
    expect(currentLyricsDoc()?.queue).toEqual({ index: 0, total: 3, name: 'Rooftop set', next: 'Ferry Lights' });
    expect(currentLyricsDoc()?.practice?.bpm).toBe(100);
  });

  it('its place goes with the recording: "Change the recording" can open the song', () => {
    startPractice([{ ...SONGS[1], band_id: 'b' }], 0, { name: 'Rooftop set' });
    expect(playTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 's2', bandId: 'b' }), 'sb://song-files/b/ferry.m4a');
  });

  it('next and previous; the recording of each song plays', () => {
    startPractice(SONGS, 0, { name: 'Rooftop set' });
    expect(practiceStep(1)).toBe(true);
    expect(currentLyricsDoc()?.title).toBe('Ferry Lights');
    expect(currentLyricsDoc()?.queue).toMatchObject({ index: 1, next: 'Valerie' });
    expect(playTrack).toHaveBeenCalledWith(expect.objectContaining({ id: 's2' }), 'sb://song-files/b/ferry.m4a');
    expect(practiceStep(-1)).toBe(true);
    expect(currentLyricsDoc()?.title).toBe('Superstition');
    expect(practiceStep(-1)).toBe(false);
  });

  it('a song’s recording ends: the next one opens and starts by itself; the last one stays', () => {
    startPractice(SONGS, 1, { name: 'Rooftop set' });
    ended.listener?.('s2');
    expect(currentLyricsDoc()?.title).toBe('Valerie');
    expect(currentLyricsDoc()?.autoStart).toBe(true);
    expect(currentLyricsDoc()?.queue).toMatchObject({ index: 2, next: null });
    ended.listener?.('s3');
    expect(currentLyricsDoc()?.title).toBe('Valerie');
  });

  it('one song from its page: no setlist, nothing comes next', () => {
    startPractice([SONGS[1]], 0);
    expect(currentLyricsDoc()?.queue).toBeUndefined();
    ended.listener?.('s2');
    expect(currentLyricsDoc()?.title).toBe('Ferry Lights');
  });
});

describe('a setlist practiced plays each song in its key there', () => {
  it('the player and the reader are told the song and the key of its row', () => {
    startPractice([{ ...SONGS[1], band_id: 'b', setKey: 'G' }], 0, { name: 'Rooftop set' });
    const its = { song: expect.objectContaining({ id: 's2' }), setKey: 'G' };
    expect(playTrack).toHaveBeenCalledWith(expect.objectContaining(its), SONGS[1].audio_url);
    expect(currentLyricsDoc()?.played).toEqual(its);
  });
});
