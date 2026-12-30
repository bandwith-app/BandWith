import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * A setlist on the song page (Repertoire 2.0, block 5): the page plays each song, the session says
 * which one it is on. Nothing opens the reader; closed or with the phone locked it goes on as before.
 */
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({
  resolveSongFileUrl: async (ref: string) => `https://files.example/${ref}`,
  playableAudioUrl: (u: string) => u,
  googleDriveFileId: () => null,
}));

import { playerState, playTrack, stopPlayer } from '../audioPlayer';
import { currentLyricsDoc } from '../lyrics';
import {
  __resetPracticeSession,
  closePracticePage,
  endPractice,
  openPracticeReader,
  practiceSession,
  practiceSides,
  practiceStep,
  returnToPractice,
  setlistGoesOn,
  setSetlistGoesOn,
  setSongGoesOn,
  songGoesOn,
  startPractice,
  takePracticePage,
} from '../practiceSession';

const song = (id: string, title: string, audio = true) => ({ id, title, lyrics: `${title} words`, bpm: 100, audio_url: audio ? `${id}.m4a` : null });
const SET = [song('s1', 'Ferry Lights'), song('s2', 'Superstition', false), song('s3', 'Valerie')];
const open = (index = 0, start = false) => startPractice(SET, index, { name: 'Rooftop set', setlistId: 'sl', page: true, start });
const now = () => practiceSession()?.songs[practiceSession()!.index].title;
const play = async (i: number) => {
  await playTrack(SET[i], SET[i].audio_url!);
  await vi.waitFor(() => expect(playerState().status).toBe('playing'));
};
const hide = (v: 'hidden' | 'visible') => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });

let audio: HTMLMediaElement;
let paused = true;
const ends = () => {
  paused = true;
  audio.dispatchEvent(new Event('pause'));
  audio.dispatchEvent(new Event('ended'));
};
beforeEach(() => {
  paused = true;
  localStorage.clear();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    audio = this;
    paused = false;
    this.dispatchEvent(new Event('playing'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (paused) return;
    paused = true;
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockImplementation(() => 40);
});
afterEach(() => {
  hide('visible');
  closePracticePage();
  stopPlayer();
  __resetPracticeSession();
  vi.restoreAllMocks();
});

describe('open on its page', () => {
  it('opens on the song tapped: nothing plays, no reader', () => {
    open(1);
    expect(now()).toBe('Superstition');
    expect(practiceSession()!.start).toBeUndefined();
    expect(playerState().track).toBeNull();
    expect(currentLyricsDoc()).toBeNull();
  });

  it('Play setlist: its first song is asked to start, the page does it', () => {
    open(0, true);
    expect(practiceSession()!.start).toMatchObject({ wait: false });
    expect(playerState().track).toBeNull();
  });

  it('by hand every song is there, also one with no recording; the one before leaves the player', async () => {
    open();
    await play(0);
    expect(practiceSides()).toEqual({ previous: false, next: true });
    practiceStep(1);
    expect(now()).toBe('Superstition');
    expect(practiceSession()!.start).toBeUndefined();
    expect(playerState().track).toBeNull();
  });

  it('a song ends: the next one starts by itself, after a moment', async () => {
    open();
    await play(0);
    ends();
    expect(now()).toBe('Superstition');
    const first = practiceSession()!.start!;
    expect(first.wait).toBe(true);
    practiceStep(1, { auto: true, ended: true });
    expect(now()).toBe('Valerie');
    expect(practiceSession()!.start!.n).not.toBe(first.n);
  });

  it('switched off: a song that ends stays there', async () => {
    setSetlistGoesOn('sl', false);
    open();
    await play(0);
    ends();
    expect(now()).toBe('Ferry Lights');
    practiceStep(1);
    expect(now()).toBe('Superstition');
  });

  it('each setlist has its own: off in one, another goes on', async () => {
    setSetlistGoesOn('another', false);
    open();
    await play(0);
    ends();
    expect(now()).toBe('Superstition');
  });

  it('switched off before 2.1, for every setlist: off where nothing was chosen, and one switched on goes on', () => {
    localStorage.setItem('bw-setlist-goes-on', 'off');
    expect(setlistGoesOn('sl')).toBe(false);
    setSetlistGoesOn('sl', true);
    expect(setlistGoesOn('sl')).toBe(true);
    expect(setlistGoesOn('another')).toBe(false);
  });

  it('after one song with a backing track: its own choice, in this setlist only', async () => {
    const track = { ...SET[0], rowId: 'r1', backing_track: true };
    setSongGoesOn('sl', track, false);
    expect(songGoesOn('sl', track)).toBe(false);
    expect(songGoesOn('another', track)).toBe(true);
    // Another row of the same song, and a song with no backing track, do as the setlist.
    expect(songGoesOn('sl', { ...track, rowId: 'r2' })).toBe(true);
    setSongGoesOn('sl', { ...SET[1], rowId: 'r3' }, false);
    expect(songGoesOn('sl', { ...SET[1], rowId: 'r3', backing_track: false })).toBe(true);
    // The setlist chosen again is for all of its songs.
    setSetlistGoesOn('sl', true);
    expect(songGoesOn('sl', track)).toBe(true);
  });

  it('a song with a backing track that waits: it ends and stays there; chosen again, the next one starts', async () => {
    startPractice([SET[0], SET[2]].map((s, i) => ({ ...s, rowId: `r${i}`, backing_track: i === 0 })), 0, { name: 'Set', setlistId: 'sl', page: true });
    setSongGoesOn('sl', practiceSession()!.songs[0], false);
    await play(0);
    ends();
    expect(now()).toBe('Ferry Lights');
    setSongGoesOn('sl', practiceSession()!.songs[0], true);
    await play(0);
    ends();
    expect(now()).toBe('Valerie');
  });

  it('the last one ends: it is over, still open on it', async () => {
    open(2);
    await play(2);
    ends();
    expect(practiceSession()).toMatchObject({ index: 2, done: true });
  });

  it('another song played from the list, or the player closed: the page stays where it is', async () => {
    open(1);
    await playTrack(song('x', 'Another'), 'x.m4a');
    expect(now()).toBe('Superstition');
    endPractice();
    expect(now()).toBe('Superstition');
  });
});

describe('without its page', () => {
  it('the phone locked: the next recording starts at once, over the song that has none', async () => {
    open();
    await play(0);
    hide('hidden');
    ends();
    expect(now()).toBe('Valerie');
    await vi.waitFor(() => expect(playerState()).toMatchObject({ track: { id: 's3' }, status: 'playing' }));
    expect(practiceSession()!.start).toBeUndefined();
  });

  it('Back with its recording playing: it goes on; its page can be asked for again', async () => {
    open();
    await play(0);
    closePracticePage();
    expect(now()).toBe('Ferry Lights');
    openPracticeReader();
    expect(currentLyricsDoc()).toBeNull();
    expect(takePracticePage()).toBe(true);
    expect(takePracticePage()).toBe(false);
  });

  it('Back with nothing in the player: the setlist is over', () => {
    open(1);
    closePracticePage();
    expect(practiceSession()).toBeNull();
  });

  it('Resume with its page closed by hand: the setlist goes on, the page stays closed until it is asked for', async () => {
    open();
    await play(0);
    closePracticePage();
    const was = practiceSession()!;
    stopPlayer();
    returnToPractice(was, () => {});
    expect(takePracticePage()).toBe(false);
    openPracticeReader();
    expect(takePracticePage()).toBe(true);
    expect(practiceSession()!.closed).toBeUndefined();
  });

  it('left with its page open (the Repertoire goes): Resume brings the page back', async () => {
    open();
    await play(0);
    closePracticePage(true);
    returnToPractice(practiceSession()!, () => {});
    expect(takePracticePage()).toBe(true);
  });

  it('Resume brings back the page, on that song, without starting it twice', async () => {
    open(2, true);
    const was = practiceSession()!;
    closePracticePage();
    returnToPractice(was, () => {});
    expect(practiceSession()).toMatchObject({ index: 2, start: undefined });
    expect(takePracticePage()).toBe(true);
  });
});
