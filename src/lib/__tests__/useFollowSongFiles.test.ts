import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Walk 11, M1: a recording removed while it played went on sounding, with no Pause on the song's page,
// and Resume played the removed file again. With the app's real player.
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async (ref: string) => `https://files.example/${ref}`, playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));

import { renderHook } from '@testing-library/react';
import { playerState, playTrack, stopPlayer } from '../audioPlayer';
import { closeLyrics, currentLyricsDoc, openLyrics } from '../lyrics';
import '../practiceSession';
import { forgetTakenOff, songFilesChanged } from '../takenOffFiles';
import { useFollowSongFiles } from '../useFollowSongFiles';

const song = { id: 's1', title: 'Ferry Lights', audio_url: 'take.mp3', other_audio_url: null as string | null };
const other = { id: 's2', title: 'Low Tide', audio_url: 'tide.mp3', other_audio_url: null as string | null };
let paused = true;
beforeEach(() => {
  paused = true;
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    paused = false;
    this.dispatchEvent(new Event('playing'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => void (paused = true));
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
});
afterEach(() => {
  stopPlayer();
  forgetTakenOff();
  vi.restoreAllMocks();
});

type Songs = (typeof song)[];
const listen = async (songs: Songs = [song, other]) => {
  const list = renderHook(({ key, rows }: { key: string | null; rows: Songs | null }) => useFollowSongFiles(key, rows), { initialProps: { key: 'band-1' as string | null, rows: songs as Songs | null } });
  await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
  expect(playerState().status).toBe('playing');
  return (rows: Songs | null, key: string | null = 'band-1') => list.rerender({ key, rows });
};

describe('the file that sounds is taken off its song', () => {
  it.each([
    ['removed', [{ ...song, audio_url: null as unknown as string }, other]],
    ['replaced', [{ ...song, audio_url: 'new.mp3' }, other]],
    ['with its song, deleted', [other]],
  ])('%s: it stops, and nothing starts it again', async (_how, rows) => {
    const read = await listen();
    read(rows as Songs);
    expect(playerState().track).toBeNull();
    expect(paused).toBe(true);
    // A screen that still has it asks for it: nothing sounds, and it is said (never a Play that does nothing).
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
    expect(paused).toBe(true);
    expect(playerState()).toMatchObject({ status: 'error', error: 'This recording was changed or removed. Open the song to hear the current one.' });
  });

  it('put back (Undo of the delete): it plays again', async () => {
    const read = await listen();
    read([other]);
    read([song, other]);
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
    expect(playerState().status).toBe('playing');
  });

  it('seen there again by a screen opened afresh: its mark is gone', async () => {
    const read = await listen();
    read([other]);
    read(null, null);
    read([song, other]);
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
    expect(playerState().status).toBe('playing');
  });

  it('an older answer that comes after a newer save puts nothing back and stops nothing', async () => {
    const at = (audio_url: string, day: number) => [{ ...song, audio_url, updated_at: `2026-03-0${day}T10:00:00.000000+00:00` }, other] as Songs;
    const read = await listen(at('take.mp3', 1));
    read(at('new.mp3', 2));
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'new.mp3');
    read(at('take.mp3', 1));
    expect(playerState()).toMatchObject({ status: 'playing', ref: 'new.mp3' });
    // Removed by a later save: that one counts.
    read(at('', 3));
    expect(playerState().track).toBeNull();
  });

  it('a time stamped by the phone is not compared: the server’s row counts', async () => {
    const read = await listen([{ ...song, updated_at: '2099-01-01T10:00:00.000Z' }, other] as Songs);
    read([{ ...song, audio_url: 'new.mp3', updated_at: '2026-03-01T10:00:00.000000+00:00' }, other] as Songs);
    expect(playerState().track).toBeNull();
  });

  it('a track added, another song changed, another band on screen: it goes on', async () => {
    const read = await listen();
    read([{ ...song, audio_url: 'track.mp3', other_audio_url: 'take.mp3' }, { ...other, audio_url: 'x.mp3' }]);
    read(null, null);
    read([], 'band-2');
    expect(playerState().status).toBe('playing');
  });
});

// The reader opened to practice keeps the recording it was opened with.
describe('the reader’s recording replaced on its song', () => {
  it('its Start takes the new one; removed, there is none to start', () => {
    openLyrics({ songId: 's1', title: 'Ferry Lights', lyrics: '', practice: { audio: 'take.mp3', bpm: 90 } } as never);
    songFilesChanged('s1', ['take.mp3'], ['new.mp3'], 'new.mp3');
    expect(currentLyricsDoc()?.practice).toMatchObject({ audio: 'new.mp3', bpm: 90 });
    songFilesChanged('s1', ['new.mp3'], [], null);
    expect(currentLyricsDoc()?.practice?.audio).toBeFalsy();
    closeLyrics();
  });
});
