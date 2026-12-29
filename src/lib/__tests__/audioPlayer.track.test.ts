import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Track: a file that has to be made (another key, or the click on the right) and can't be.
const m = vi.hoisted(() => ({ make: vi.fn(async (): Promise<string> => Promise.reject(new Error('no'))), why: 'failed' }));
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({ resolveSongFileUrl: async () => 'https://files.example/base.mp3', playableAudioUrl: (u: string) => u, googleDriveFileId: () => null }));
vi.mock('../track/mix', () => ({ mixedUrl: m.make, whyNot: () => m.why }));
vi.mock('../tempoFinder/listen', () => ({ soundBytes: async () => new ArrayBuffer(0) }));

import { renderHook } from '@testing-library/react';
import { changeAtNextPlay, playerState, playTrack, seekTo, stopPlayer, togglePlay, usePlayer } from '../audioPlayer';
import { howPlays, setPlaying } from '../track/playing';

const REF = 'sb://song-files/base.mp3';
beforeEach(() => {
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => true);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
  setPlaying(REF, { shift: 2, split: false, meter: { time: '4/4' }, plan: { key: 'A', track: 1, click: 1 } } as never);
});
afterEach(() => {
  setPlaying(REF, null);
  stopPlayer();
  vi.restoreAllMocks();
});

describe('a file in another key that can’t be made', () => {
  it('never plays as it is by itself: it says so, and plays it only when asked', async () => {
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    const player = () => renderHook(() => usePlayer()).result.current;
    expect(player()).toMatchObject({ status: 'error', other: { label: 'Play in A' } });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    player().other!.play();
    await vi.waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(player().status).not.toBe('error');
  });
});

describe('a file over 7 minutes (walk 8 B6)', () => {
  afterEach(() => {
    m.why = 'failed';
  });
  it('gives that reason, and still offers the file as it is', async () => {
    m.why = 'long';
    m.make.mockImplementationOnce(async () => null as never);
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    const player = renderHook(() => usePlayer()).result.current;
    expect(player).toMatchObject({ status: 'error', error: 'Longer than 7 minutes: its key can’t be changed. Use a file already in the key you play.', other: { label: 'Play in A' } });
  });
});

// The key comes with the song, whoever taps Play (a setlist row, a practice list, a suggestion, Resume).
describe('a song played from anywhere sounds in the key of its song page', () => {
  const FILE = 'sb://song-files/row.mp3';
  const plan = { v: 1, file: FILE, bpm: 120, segments: [], bar1: 0, from: 'audio', ok: { grid: false, sections: false, lyrics: false }, sections: [{ name: 'Verse', bars: 4, lines: [] }], key: 'A', track: 1, click: 1 };
  const song = { audio_url: FILE, backing_track: true, track_plan: plan, key: 'B' };
  const tapped = { id: 's2', title: 'Ferry Lights', song };
  const player = () => renderHook(() => usePlayer()).result.current;
  afterEach(() => setPlaying(FILE, null));

  it('its own key: never the file as it is by itself', async () => {
    await playTrack(tapped, FILE);
    expect(howPlays(FILE)?.shift).toBe(2);
    expect(player()).toMatchObject({ status: 'error', other: { label: 'Play in A' } });
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });
  it('the setlist’s key, when the row has one', async () => {
    await playTrack({ ...tapped, setKey: 'G' }, FILE);
    expect(howPlays(FILE)?.shift).toBe(-2);
  });
  it('again later, with nothing left in memory of the page (Resume)', async () => {
    await playTrack(tapped, FILE);
    const held = player().track!;
    stopPlayer();
    setPlaying(FILE, null);
    await playTrack(held, FILE, 30);
    expect(howPlays(FILE)?.shift).toBe(2);
  });
  it('a recording never changes key', async () => {
    await playTrack({ ...tapped, song: { ...song, backing_track: false } }, FILE);
    expect(howPlays(FILE)).toBeNull();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });
  it('says “Preparing” while the file is made', async () => {
    let done!: (url: string) => void;
    m.make.mockImplementationOnce(() => new Promise<string>((r) => (done = r)));
    const playing = playTrack(tapped, FILE);
    await vi.waitFor(() => expect(player()).toMatchObject({ status: 'loading', preparing: true }));
    done('blob:made');
    await playing;
    expect(player().preparing).toBeFalsy();
  });
});

describe('no signal and the track not on this device (walk 9 E2)', () => {
  const offline = () => vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => false);
  const split = () => setPlaying(REF, { shift: 0, split: true, meter: { time: '4/4' }, plan: { key: 'A', track: 1, click: 1, ok: { grid: true } } } as never);

  it('says that at once, not that the click couldn’t be prepared', async () => {
    offline();
    split();
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    expect(playerState()).toMatchObject({ status: 'error', noSignal: true, error: "No internet, and this song isn't saved on this device. Once you're back online, open its Options, then Files, and tap “Save on this device”." });
    expect(playerState().other).toBeFalsy();
  });

  it('a file already made and kept here plays', async () => {
    offline();
    split();
    m.make.mockImplementationOnce(async () => 'blob:kept');
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    expect(playerState().status).not.toBe('error');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });
});

describe('back to stereo while it sounds (walk 9 E3)', () => {
  it('the next Play reads the file again where it was', async () => {
    setPlaying(REF, { shift: 0, split: true, meter: { time: '4/4' }, plan: { key: 'A', track: 1, click: 1, ok: { grid: true } } } as never);
    m.make.mockImplementationOnce(async () => 'blob:split');
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    setPlaying(REF, null);
    changeAtNextPlay();
    seekTo(12);
    // The count's own start keeps the file it counted in.
    togglePlay(true);
    expect(playerState()).toMatchObject({ otherwise: true, status: expect.not.stringMatching('error') });
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    togglePlay();
    expect(playerState()).toMatchObject({ otherwise: false, position: 12 });
    await vi.waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
  });
});

describe('back to stereo, and the song ran to its end', () => {
  it('Play from the mini player starts it from 0, not at its end', async () => {
    setPlaying(REF, { shift: 0, split: true, meter: { time: '4/4' }, plan: { key: 'A', track: 1, click: 1, ok: { grid: true } } } as never);
    m.make.mockImplementationOnce(async () => 'blob:split');
    await playTrack({ id: 's1', title: 'Ferry Lights' }, REF);
    setPlaying(REF, null);
    changeAtNextPlay();
    seekTo(180);
    vi.spyOn(HTMLMediaElement.prototype, 'ended', 'get').mockReturnValue(true);
    togglePlay();
    expect(playerState()).toMatchObject({ otherwise: false, position: 0 });
  });
});
