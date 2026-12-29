import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Walk 11, M1: a recording removed while it played went on sounding, with no Pause on the song's page,
// and Resume played the removed file again. With the app's real player.
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async (ref: string) => `https://files.example/${ref}`, playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));

import { renderHook } from '@testing-library/react';
import { playerState, playTrack, stopPlayer } from '../audioPlayer';
import { forgetTakenOff } from '../takenOffFiles';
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
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
    expect(playerState().track).toBeNull();
  });

  it('put back (Undo of the delete): it plays again', async () => {
    const read = await listen();
    read([other]);
    read([song, other]);
    await playTrack({ id: 's1', title: 'Ferry Lights' }, 'take.mp3');
    expect(playerState().status).toBe('playing');
  });

  it('a track added, another song changed, another band on screen: it goes on', async () => {
    const read = await listen();
    read([{ ...song, audio_url: 'track.mp3', other_audio_url: 'take.mp3' }, { ...other, audio_url: 'x.mp3' }]);
    read(null, null);
    read([], 'band-2');
    expect(playerState().status).toBe('playing');
  });
});
