import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Practice setlist on a computer (owner, 12-22), with the app's real player, reader and session:
 * the lyrics closed, the setlist stopped at the end of the song and nothing could move it on; the
 * browser's own player knew neither the song nor the setlist, only jumps by seconds.
 */
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({
  resolveSongFileUrl: async (ref: string) => `https://files.example/${ref}`,
  playableAudioUrl: (u: string) => u,
  googleDriveFileId: () => null,
}));

import { holdPlayer, onPlayerChange, playerState, playTrack, rewindPlayer, stopPlayer, togglePlay } from '../audioPlayer';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { closeLyrics, currentLyricsDoc } from '../lyrics';
import { startMediaControls } from '../mediaControls';
import { __resetPracticeSession, endPractice, openPracticeReader, practiceSession, practiceSides, practiceStep, resumePractice, startPractice, updatePractice } from '../practiceSession';

const song = (id: string, title: string, audio = true) => ({ id, title, artist: 'Hudson Line', lyrics: `${title} words`, bpm: 100, audio_url: audio ? `${id}.m4a` : null });
const FERRY = song('s1', 'Ferry Lights');
const SILENT = song('s2', 'Superstition', false);
const VALERIE = song('s3', 'Valerie');
/** Its file can't be played here (a Drive link in a browser). */
const BROKEN = song('broken', 'Lantern Street');
const SET = [FERRY, SILENT, VALERIE];
const start = (songs = SET, index = 0) => startPractice(songs, index, { name: 'Rooftop set', setlistId: 'sl' });

type Handler = ((d: Partial<MediaSessionActionDetails>) => void) | null;
let media: { metadata: { title: string; artist: string; album: string; artwork: { src: string }[] } | null; playbackState: string; positions: unknown[]; handlers: Record<string, Handler> };
let audio: HTMLMediaElement;
let paused = true;
let online = true;
let time = 0;
let stopControls = () => {};
let band = 'Velvet Static';

/** The file has come and plays. */
const arrives = async () => {
  await vi.waitFor(() => expect(playerState().status).toBe('playing'));
};
const ends = () => {
  paused = true;
  audio.dispatchEvent(new Event('pause'));
  audio.dispatchEvent(new Event('ended'));
};

beforeEach(() => {
  paused = true;
  online = true;
  time = 0;
  band = 'Velvet Static';
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    audio = this;
    if (this.src.includes('broken')) {
      this.dispatchEvent(new Event('error'));
      throw new DOMException('no', 'NotSupportedError');
    }
    paused = false;
    this.dispatchEvent(new Event('playing'));
  });
  // As a browser may: the pause is heard before the next song is in the player.
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (paused) return;
    paused = true;
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'duration', 'get').mockImplementation(() => 40);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => time);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation((v: number) => {
    time = v;
  });
  media = { metadata: null, playbackState: 'none', positions: [], handlers: {} };
  Object.defineProperty(navigator, 'mediaSession', {
    configurable: true,
    value: Object.assign(media, {
      setPositionState: (p?: unknown) => media.positions.push(p),
      setActionHandler: (a: string, h: Handler) => {
        media.handlers[a] = h;
      },
    }),
  });
  vi.stubGlobal('MediaMetadata', class {
    constructor(d: object) {
      Object.assign(this, d);
    }
  });
  stopControls = startMediaControls(() => band);
});
afterEach(() => {
  __resetPracticeSession();
  closeLyrics();
  stopPlayer();
  stopControls();
  __resetDeviceAccount();
  delete (navigator as { mediaSession?: unknown }).mediaSession;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a setlist practiced with the lyrics closed', () => {
  it('a song ends: the next one with a recording starts, the lyrics stay closed', async () => {
    start();
    await arrives();
    closeLyrics();
    ends();
    expect(playerState().track?.title).toBe('Valerie');
    await arrives();
    expect(practiceSession()?.index).toBe(2);
    expect(currentLyricsDoc()).toBeNull();
  });

  it('previous and next pass over a song with no recording; with the lyrics open they stop on it', async () => {
    start();
    await arrives();
    expect(practiceSides()).toEqual({ previous: false, next: true });
    closeLyrics();
    expect(practiceStep(1)).toBe(true);
    expect(practiceSession()?.index).toBe(2);
    expect(practiceSides()).toEqual({ previous: true, next: false });
    await arrives();
    expect(practiceStep(-1)).toBe(true);
    expect(practiceSession()?.index).toBe(0);
    openPracticeReader();
    expect(currentLyricsDoc()?.queue).toMatchObject({ index: 0, total: 3, name: 'Rooftop set' });
    practiceStep(1);
    expect(currentLyricsDoc()?.title).toBe('Superstition');
    expect(playerState().track).toBeNull();
    expect(practiceSession()?.index).toBe(1);
  });

  it('closed on a song with no recording: it waits there for Next; with none in the whole setlist it ends', async () => {
    start(SET, 1);
    closeLyrics();
    expect(practiceSides()).toEqual({ previous: true, next: true });
    resumePractice();
    expect(currentLyricsDoc()?.title).toBe('Superstition');
    closeLyrics();
    practiceStep(1);
    await arrives();
    expect(playerState().track?.title).toBe('Valerie');

    start([SILENT, song('s4', 'Paper Boats', false)]);
    expect(practiceSession()).not.toBeNull();
    closeLyrics();
    expect(practiceSession()).toBeNull();
  });

  it('a recording that can’t play here is passed over when the setlist comes to it by itself, either way', async () => {
    start([FERRY, BROKEN, VALERIE]);
    await arrives();
    closeLyrics();
    ends();
    await vi.waitFor(() => expect(playerState()).toMatchObject({ track: { title: 'Valerie' }, status: 'playing' }));
    expect(practiceSession()?.index).toBe(2);
    practiceStep(-1, { auto: true });
    await vi.waitFor(() => expect(playerState()).toMatchObject({ track: { title: 'Ferry Lights' }, status: 'playing' }));
    expect(currentLyricsDoc()).toBeNull();
  });

  it('chosen by hand it stays and says why; the last one that can’t play ends the setlist', async () => {
    start([FERRY, BROKEN]);
    await arrives();
    closeLyrics();
    practiceStep(1);
    await vi.waitFor(() => expect(playerState().status).toBe('error'));
    expect(practiceSession()).toMatchObject({ index: 1, done: false });
    practiceStep(-1);
    await arrives();
    ends();
    await vi.waitFor(() => expect(practiceSession()).toMatchObject({ index: 1, done: true }));
    expect(playerState().status).toBe('error');
  });

  it('the signal goes: none of the next songs plays, it waits on the one that failed; Resume goes on from there', async () => {
    start([FERRY, VALERIE, song('s4', 'Paper Boats'), song('s5', 'Harbor Lights')]);
    await arrives();
    closeLyrics();
    ends();
    await arrives();
    online = false;
    audio.dispatchEvent(new Event('error'));
    await new Promise((r) => setTimeout(r, 30));
    expect(practiceSession()).toMatchObject({ index: 1, done: false });
    expect(playerState()).toMatchObject({ track: { title: 'Valerie' }, status: 'error' });
    online = true;
    resumePractice();
    await arrives();
    expect(playerState().track?.title).toBe('Valerie');

    // The last song: it waits too, the setlist isn't over.
    practiceStep(1);
    await arrives();
    practiceStep(1);
    await arrives();
    online = false;
    audio.dispatchEvent(new Event('error'));
    await new Promise((r) => setTimeout(r, 30));
    expect(practiceSession()).toMatchObject({ index: 3, done: false });
  });

  it('a recording that starts and fails, none of the next plays: tried once more, never round and round', async () => {
    start([FERRY, VALERIE, BROKEN]);
    await arrives();
    closeLyrics();
    let started = 0;
    const off = onPlayerChange(() => {
      const p = playerState();
      if (p.track?.title !== 'Valerie' || p.status !== 'playing' || started > 8) return;
      started++;
      setTimeout(() => audio.dispatchEvent(new Event('error')), 1);
    });
    ends();
    await new Promise((r) => setTimeout(r, 200));
    off();
    expect(started).toBe(2);
    expect(practiceSession()).toMatchObject({ index: 1, done: false });
    expect(playerState()).toMatchObject({ track: { title: 'Valerie' }, status: 'error' });
  });

  it('gone back to a song, then it fails while it plays: on to the next, not further back', async () => {
    start([FERRY, VALERIE, song('s4', 'Paper Boats')], 2);
    await arrives();
    closeLyrics();
    practiceStep(-1, { auto: true });
    await arrives();
    audio.dispatchEvent(new Event('error'));
    await vi.waitFor(() => expect(playerState()).toMatchObject({ track: { title: 'Paper Boats' }, status: 'playing' }));
  });

  it('waiting on a song given a recording meanwhile: Resume plays it', async () => {
    start(SET, 1);
    closeLyrics();
    updatePractice('sl', [FERRY, song('s2', 'Superstition'), VALERIE], 'Rooftop set');
    resumePractice();
    await arrives();
    expect(playerState().track?.title).toBe('Superstition');
    expect(currentLyricsDoc()).toBeNull();
  });

  it('Play refused after the next song was chosen: it doesn’t mark that one paused', async () => {
    start([FERRY, VALERIE]);
    await arrives();
    closeLyrics();
    holdPlayer();
    let refuse = () => {};
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementationOnce(() => new Promise((_, no) => (refuse = () => no(new DOMException('aborted', 'AbortError')))));
    togglePlay();
    practiceStep(1);
    const seen: string[] = [];
    const off = onPlayerChange(() => seen.push(playerState().status));
    refuse();
    await arrives();
    off();
    expect(seen).not.toContain('paused');
  });

  it('changed and saved while it plays: it goes on in the new order', async () => {
    const boats = song('s4', 'Paper Boats');
    start([FERRY, VALERIE]);
    await arrives();
    closeLyrics();
    updatePractice('other', [boats], 'Other');
    updatePractice('sl', [boats, VALERIE], 'Without the song that plays');
    expect(practiceSession()).toMatchObject({ index: 0, name: 'Rooftop set' });
    updatePractice('sl', [VALERIE, FERRY, boats], 'Late set');
    expect(practiceSession()).toMatchObject({ index: 1, name: 'Late set' });
    expect(playerState()).toMatchObject({ track: { title: 'Ferry Lights' }, status: 'playing' });
    ends();
    await vi.waitFor(() => expect(playerState().track?.title).toBe('Paper Boats'));
  });

  it('the same song twice in a row plays twice', async () => {
    start([FERRY, FERRY]);
    await arrives();
    closeLyrics();
    time = 40;
    ends();
    expect(practiceSession()?.index).toBe(1);
    expect(time).toBe(0);
    expect(playerState().status).toBe('playing');
  });

  it('its last song ends: done, until it plays again; started again it starts over', async () => {
    start(SET, 2);
    await arrives();
    closeLyrics();
    ends();
    expect(practiceSession()).toMatchObject({ index: 2, done: true });
    togglePlay();
    expect(practiceSession()?.done).toBe(false);
    ends();
    start([VALERIE, FERRY]);
    expect(playerState().status).toBe('playing');
  });

  it('closing the player ends it, in the reader too', async () => {
    start();
    await arrives();
    stopPlayer();
    expect(practiceSession()).toBeNull();
    expect(currentLyricsDoc()).toMatchObject({ title: 'Ferry Lights', queue: null });
    start();
    closeLyrics();
    endPractice();
    expect(practiceSession()).toBeNull();
    expect(playerState().track).toBeNull();
  });

  it('another song played from its page ends it, and plays on', async () => {
    start();
    await arrives();
    closeLyrics();
    void playTrack({ id: 's9', title: 'Paper Boats' }, 's9.m4a');
    expect(practiceSession()).toBeNull();
    await arrives();
    ends();
    expect(playerState().track?.title).toBe('Paper Boats');
  });
});

describe('the system’s media controls', () => {
  it('say the song and the setlist, and move between songs, not by seconds', async () => {
    start();
    await arrives();
    closeLyrics();
    expect(media.metadata).toMatchObject({ title: 'Ferry Lights', artist: 'Hudson Line', album: 'Rooftop set' });
    // Our icon today, not the old logo (/images/app-icon.png), seen in Chrome's own player.
    expect(media.metadata?.artwork.map((a) => a.src)).toEqual(['/apple-touch-icon.png', '/brand/app-icon.png']);
    expect(media.playbackState).toBe('playing');
    expect(media.handlers.previoustrack).toBeNull();
    expect(media.handlers.seekforward).toBeNull();
    media.handlers.nexttrack!({});
    expect(media.metadata?.title).toBe('Valerie');
    // On its way, still playing: the controls don't blink between two songs.
    expect(media.playbackState).toBe('playing');
    await arrives();
    expect(media.handlers.nexttrack).toBeNull();
    expect(media.handlers.previoustrack).toBeTypeOf('function');
    expect(currentLyricsDoc()).toBeNull();
  });

  it('one song: its band, jumps by seconds, no other song', async () => {
    void playTrack({ id: 's1', title: 'Ferry Lights' }, 's1.m4a');
    await arrives();
    expect(media.metadata).toMatchObject({ title: 'Ferry Lights', album: 'Velvet Static' });
    // Another band is opened while it plays: it is still the first one's song.
    band = 'Hudson Line';
    media.handlers.pause!({});
    expect(playerState().status).toBe('paused');
    expect(media.playbackState).toBe('paused');
    expect(media.metadata?.album).toBe('Velvet Static');
    media.handlers.play!({});
    expect(playerState().status).toBe('playing');
    expect(media.handlers.nexttrack).toBeNull();
    media.handlers.seekforward!({});
    expect(time).toBe(10);
    media.handlers.seekto!({ seekTime: 25 });
    expect(time).toBe(25);
  });

  it('Pause while the next song is on its way: it comes and waits; Play starts it', async () => {
    start([FERRY, VALERIE]);
    await arrives();
    closeLyrics();
    media.handlers.nexttrack!({});
    expect(playerState().status).toBe('loading');
    media.handlers.pause!({});
    expect(media.playbackState).toBe('paused');
    await new Promise((r) => setTimeout(r, 20));
    expect(playerState()).toMatchObject({ track: { title: 'Valerie' }, status: 'paused' });
    media.handlers.play!({});
    expect(playerState().status).toBe('playing');

    // Paused and played again before it has come: it starts when it comes.
    media.handlers.previoustrack!({});
    media.handlers.pause!({});
    media.handlers.play!({});
    expect(playerState().status).toBe('loading');
    await arrives();
    expect(playerState().track?.title).toBe('Ferry Lights');
  });

  it('paused, then its recording fails: nothing starts by itself', async () => {
    start([FERRY, BROKEN, VALERIE]);
    await arrives();
    closeLyrics();
    media.handlers.nexttrack!({});
    media.handlers.pause!({});
    await new Promise((r) => setTimeout(r, 20));
    media.handlers.play!({});
    await new Promise((r) => setTimeout(r, 20));
    expect(playerState()).toMatchObject({ track: { title: 'Lantern Street' }, status: 'error' });
  });

  it('the place is told when it jumps, not at every tick', async () => {
    void playTrack({ id: 's1', title: 'Ferry Lights' }, 's1.m4a');
    await arrives();
    audio.dispatchEvent(new Event('durationchange'));
    const told = media.positions.length;
    expect(media.positions[told - 1]).toEqual({ duration: 40, playbackRate: 1, position: 0 });
    time = 0.2;
    audio.dispatchEvent(new Event('timeupdate'));
    expect(media.positions).toHaveLength(told);
    time = 30;
    audio.dispatchEvent(new Event('timeupdate'));
    expect(media.positions).toHaveLength(told + 1);
    rewindPlayer();
    expect(media.positions[media.positions.length - 1]).toMatchObject({ position: 0 });
  });

  it.each([
    ['stop', () => media.handlers.stop!({})],
    ['the player closed', () => stopPlayer()],
    ['another account in', () => setDeviceAccount('B')],
    ['signed out', () => setDeviceAccount(null)],
  ])('%s: nothing is left', async (_, leave) => {
    setDeviceAccount('A');
    start();
    await arrives();
    leave();
    expect(practiceSession()).toBeNull();
    expect(playerState().track).toBeNull();
    expect(media.metadata).toBeNull();
    expect(media.playbackState).toBe('none');
    expect(Object.values(media.handlers).every((h) => h === null)).toBe(true);
    expect(media.positions[media.positions.length - 1]).toBeUndefined();
  });
});

it('a webview with no Media Session is left alone', async () => {
  delete (navigator as { mediaSession?: unknown }).mediaSession;
  expect(() => startMediaControls(() => null)()).not.toThrow();
});
