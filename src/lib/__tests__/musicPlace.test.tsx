import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * Leaving Practice stops the music (owner, 12-22): from the menu, a notification or a gig the song went on
 * under the page opened, its player over it or beneath a panel. With the app's real player, reader and
 * session; the pages are stand-ins that say they are on screen as the real ones do.
 */
vi.mock('../regiaAudio', () => ({ savedAudioUrl: async () => null, standInAudio: async () => null }));
vi.mock('../services/songFiles', () => ({
  resolveSongFileUrl: async (ref: string) => `https://files.example/${ref}`,
  playableAudioUrl: (u: string) => u,
  googleDriveFileId: () => null,
}));

import { placeKey, topOf, type NavState } from '@/app/nav/navModel';
import { useNavStore, type Nav } from '@/app/nav/useNav';
import { APP_TOAST_DISMISS_EVENT, APP_TOAST_EVENT, type AppToast } from '../appToast';
import { playerState, playTrack, stopPlayer, togglePlay } from '../audioPlayer';
import { resetDeferredDeletes, scheduleDelete } from '../deferredDelete';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { closeLyrics, currentLyricsDoc, openLyrics, useLyricsDoc } from '../lyrics';
import { __resetMusicPlace, closeLyricsByHand, closeLyricsToLeave, formTakesAll, playsFrom, stopMusicForGood, useMusicBack, useMusicCovered, useMusicHost, useMusicList, useMusicPage, usePlayerSide } from '../musicPlace';
import { __resetPracticeSession, endPractice, practiceSession, practiceStep, resumePractice, startPractice } from '../practiceSession';
import { askSpot, clearSpot } from '../spotlight';
import { forgetTakenOff, songFilesChanged } from '../takenOffFiles';

const song = (id: string, title: string, audio = true) => ({ id, title, artist: 'Hudson Line', lyrics: `${title} words`, bpm: 100, audio_url: audio ? `${id}.m4a` : null });
const FERRY = song('s1', 'Ferry Lights');
const VALERIE = song('s3', 'Valerie');
const track = (s: typeof FERRY) => playTrack({ id: s.id, title: s.title, artist: s.artist, lyrics: s.lyrics }, s.audio_url!);

type Where = { page?: string; /** What the page would open again now. */ again?: string; ready?: boolean; list?: string; form?: boolean | 'all'; nav?: string; band?: string };
let toasts: AppToast[] = [];
let dismissed: string[] = [];
let restored: string[] = [];
let back: string[] = [];
let side: string | null = null;
let refuse = false;
let reopened: string[] = [];
let go: (w: Where) => void = () => {};
let time = 0;
let paused = true;

const App: React.FC<{ at: Where }> = ({ at }) => {
  useMusicPage(at.page ?? null, { hub: 'repertoire', ready: at.ready, ...(at.again ? { again: () => reopened.push(at.again!) } : {}) });
  const read = useLyricsDoc();
  useMusicPage(read?.songId ? `reader:${read.songId}` : null);
  useMusicList(at.list ?? null);
  useMusicCovered(!!at.form, at.form === 'all');
  useMusicBack((place) => back.push(place));
  side = usePlayerSide();
  useMusicHost({
    key: at.nav ?? 'home',
    keyOf: (saved) => saved as string,
    bandId: at.band ?? 'b1',
    onScreen: at.nav ?? 'home',
    restore: (saved, then) => {
      if (refuse) return;
      restored.push(saved as string);
      then();
    },
  });
  return null;
};
const open = (at: Where) => {
  const r = render(<App at={at} />);
  go = (w) => r.rerender(<App at={w} />);
};
const later = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
/** Goes there; the pages say so, and the player hears it. */
const leaveTo = async (w: Where) => {
  go(w);
  await later(1);
};
const plays = () => playerState().status === 'playing';
const hears = (e: globalThis.Event) => toasts.push((e as CustomEvent<AppToast>).detail);
const closes = (e: globalThis.Event) => dismissed.push((e as CustomEvent<{ id: string }>).detail.id);
const resume = () => act(async () => {
  void toasts[toasts.length - 1].action!.onClick();
  await vi.advanceTimersByTimeAsync(1);
});

beforeEach(() => {
  vi.useFakeTimers();
  toasts = []; dismissed = []; restored = []; back = []; reopened = []; side = null; refuse = false; time = 0; paused = true;
  window.addEventListener(APP_TOAST_EVENT, hears);
  window.addEventListener(APP_TOAST_DISMISS_EVENT, closes);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async function (this: HTMLMediaElement) {
    paused = false;
    this.dispatchEvent(new Event('playing'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(function (this: HTMLMediaElement) {
    if (paused) return;
    paused = true;
    this.dispatchEvent(new Event('pause'));
  });
  vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockImplementation(() => paused);
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => { time = 0; });
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'get').mockImplementation(() => time);
  vi.spyOn(HTMLMediaElement.prototype, 'currentTime', 'set').mockImplementation((v: number) => { time = v; });
});
afterEach(() => {
  cleanup();
  __resetMusicPlace();
  __resetPracticeSession();
  closeLyrics();
  stopPlayer();
  clearSpot();
  resetDeferredDeletes();
  __resetDeviceAccount();
  forgetTakenOff();
  window.removeEventListener(APP_TOAST_EVENT, hears);
  window.removeEventListener(APP_TOAST_DISMISS_EVENT, closes);
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const setlist = async () => {
  open({ page: 'setlist:sl', nav: 'rep' });
  startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
  await later(1);
  expect(plays()).toBe(true);
};

describe('leaving the page that plays', () => {
  it('stops the music and says so, with Resume', async () => {
    await setlist();
    closeLyrics();
    await later(2000);
    await leaveTo({ nav: 'calendar' });
    expect(playerState().track).toBeNull();
    expect(practiceSession()).toBeNull();
    expect(toasts).toMatchObject([{ message: 'Practice stopped', type: 'info', action: { label: 'Resume' } }]);
  });

  it('a song played on its own says "Music stopped"', async () => {
    open({ page: 'song:s1', nav: 'rep' });
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'songs', nav: 'rep' });
    expect(playerState().track).toBeNull();
    expect(toasts).toMatchObject([{ message: 'Music stopped' }]);
  });

  it('a song still loading stops too', async () => {
    open({ page: 'song:s1', nav: 'rep' });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => {});
    void track(FERRY);
    await later(1);
    expect(playerState().status).toBe('loading');
    await leaveTo({ nav: 'chat' });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(1);
  });

  it('paused already: the player goes, nothing is said', async () => {
    await setlist();
    togglePlay();
    await leaveTo({ nav: 'calendar' });
    expect(playerState().track).toBeNull();
    expect(practiceSession()).toBeNull();
    expect(toasts).toEqual([]);
  });

  it('a form over it is another page', async () => {
    await setlist();
    await leaveTo({ page: 'setlist:sl', nav: 'rep', form: true });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(1);
  });

  it('two columns: a form beside the list, it plays on; one that takes every column (New gig on a tablet), it stops', async () => {
    open({ page: 'setlist:sl', list: 'repertoire', nav: 'rep' });
    startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
    await later(1);
    await leaveTo({ page: 'setlist:sl', list: 'repertoire', nav: 'rep', form: true });
    expect(plays()).toBe(true);
    expect(side).toBe('lead');
    await leaveTo({ page: 'setlist:sl', list: 'repertoire', nav: 'rep' });
    await leaveTo({ page: 'setlist:sl', list: 'repertoire', nav: 'rep', form: 'all' });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(1);
  });

  it('which forms take every column: a new one on a tablet, a new gig or quote on the Duo; one that edits never', () => {
    const form = { open: true, editing: false, type: 'gig', wide: true };
    expect(formTakesAll(form)).toBe(true);
    expect(formTakesAll({ ...form, type: 'rehearsal' })).toBe(true);
    expect(formTakesAll({ ...form, wide: false })).toBe(true);
    expect(formTakesAll({ ...form, type: 'quote', wide: false })).toBe(true);
    expect(formTakesAll({ ...form, type: 'rehearsal', wide: false })).toBe(false);
    // It opens beside the list, whatever it edits.
    for (const wide of [true, false]) for (const type of ['gig', 'quote', 'rehearsal', null]) expect(formTakesAll({ open: true, editing: true, type, wide })).toBe(false);
    expect(formTakesAll({ ...form, open: false })).toBe(false);
  });

  it('a song opened from Home belongs to its lyrics: closing them stops it', async () => {
    open({ nav: 'home' });
    openLyrics({ songId: 's1', title: 'Ferry Lights', lyrics: 'words', practice: { audio: 's1.m4a' } as never });
    void track(FERRY);
    await later(1);
    expect(plays()).toBe(true);
    closeLyrics();
    await later(1);
    expect(playerState().track).toBeNull();
    expect(toasts).toMatchObject([{ message: 'Practice stopped' }]);
  });
});

describe('a file taken off its song (walk 11 M1)', () => {
  it('after leaving: Resume goes away, and nothing plays the removed file', async () => {
    open({ page: 'song:s1', nav: 'rep' });
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'songs', nav: 'rep' });
    songFilesChanged('s1', ['s1.m4a'], []);
    expect(dismissed).toContain(toasts[0].id);
    await resume();
    expect(playerState().track).toBeNull();
  });

  it('replaced under a setlist: the setlist stays, stopped, and goes on with the new one', async () => {
    await setlist();
    closeLyrics();
    act(() => songFilesChanged('s1', ['s1.m4a'], ['new.m4a'], 'new.m4a'));
    await later(1);
    expect(playerState().track).toBeNull();
    expect(practiceSession()?.songs[0].audio_url).toBe('new.m4a');
    act(() => resumePractice());
    await later(1);
    expect(playerState().ref).toBe('new.m4a');
  });
});

describe('the music goes on', () => {
  it('the lyrics closed while staying in the setlist, and its next song', async () => {
    await setlist();
    closeLyrics();
    await later(1000);
    expect(plays()).toBe(true);
    act(() => void practiceStep(1));
    await later(1);
    expect(playerState().track?.id).toBe('s3');
    expect(plays()).toBe(true);
    expect(toasts).toEqual([]);
  });

  it('two columns: another page beside the list that is still on screen, and the player goes over the list', async () => {
    open({ page: 'song:s1', list: 'repertoire', nav: 'rep' });
    void track(FERRY);
    await later(1);
    expect(side).toBeNull();
    await leaveTo({ list: 'repertoire', nav: 'rep+gig' });
    expect(plays()).toBe(true);
    expect(side).toBe('lead');
    // The list leaves too.
    await leaveTo({ nav: 'home' });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(1);
  });

  it('two columns: the setlist goes on to its next song while a gig is beside the list', async () => {
    open({ page: 'setlist:sl', list: 'repertoire', nav: 'rep' });
    startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
    closeLyrics();
    await later(1);
    await leaveTo({ list: 'repertoire', nav: 'rep+gig' });
    act(() => void practiceStep(1, { auto: true }));
    await later(1);
    expect(playerState().track?.id).toBe('s3');
    expect(plays()).toBe(true);
    await leaveTo({ page: 'setlist:sl', list: 'repertoire', nav: 'rep' });
    expect(side).toBeNull();
  });

  it('a notification about the same song: its page takes the music', async () => {
    open({ page: 'songs', nav: 'rep' });
    playsFrom('songs');
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'song:s1', nav: 'rep' });
    expect(plays()).toBe(true);
    await leaveTo({ page: 'songs', nav: 'rep' });
    expect(playerState().track).toBeNull();
  });

  it('a notification about the same song whose page is still opening', async () => {
    await setlist();
    askSpot({ kind: 'setlist', id: 'sl' }, { scope: 'repertoire' });
    await leaveTo({ nav: 'opening' });
    await later(400);
    expect(plays()).toBe(true);
    await leaveTo({ page: 'setlist:sl', nav: 'rep2' });
    clearSpot();
    await later(400);
    expect(plays()).toBe(true);
    expect(toasts).toEqual([]);
  });

  it('a notification about it whose page never opens: it stops all the same', async () => {
    await setlist();
    askSpot({ kind: 'setlist', id: 'sl' }, { scope: 'repertoire' });
    await leaveTo({ nav: 'calendar' });
    await later(4000);
    expect(plays()).toBe(true);
    await later(2000);
    expect(playerState().track).toBeNull();
  });

  it('a notification about it, its page there, then another section: it stops soon, though the spot is still lit', async () => {
    await setlist();
    await leaveTo({ nav: 'rep' });
    await resume();
    askSpot({ kind: 'setlist', id: 'sl' }, { scope: 'repertoire' });
    await leaveTo({ page: 'setlist:sl', nav: 'rep2' });
    await later(1500);
    await leaveTo({ nav: 'home' });
    await later(200);
    expect(playerState().track).toBeNull();
  });

  it('two columns: played from a row, then practiced from its setlist beside the list: the setlist has it', async () => {
    open({ page: 'songs', list: 'repertoire', nav: 'rep' });
    playsFrom('songs', 'repertoire');
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'setlist:sl', list: 'repertoire', nav: 'rep' });
    expect(side).toBe('lead');
    startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
    closeLyrics();
    await later(1);
    expect(side).toBeNull();
    await leaveTo({ nav: 'home' });
    await resume();
    expect(back).toEqual(['setlist:sl']);
  });

  it('To practice is a list too: over its own column', async () => {
    open({ page: 'practise', nav: 'home' });
    void track(FERRY);
    await later(1);
    expect(side).toBe('trail');
  });

  it('nothing changes page: another app in front, the phone locked', async () => {
    await setlist();
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('blur'));
    await later(60_000);
    expect(plays()).toBe(true);
  });
});

describe('Resume', () => {
  it('the same page, setlist, song and point', async () => {
    await setlist();
    closeLyrics();
    await later(2000);
    time = 73;
    await leaveTo({ nav: 'calendar' });
    await resume();
    expect(restored).toEqual(['rep']);
    expect(back).toEqual(['setlist:sl']);
    expect(practiceSession()).toMatchObject({ name: 'Rooftop set', setlistId: 'sl', index: 0 });
    expect(playerState().track?.id).toBe('s1');
    expect(time).toBe(73);
    expect(plays()).toBe(true);
    // The lyrics were closed: they stay closed.
    expect(currentLyricsDoc()).toBeNull();
    // The page takes a moment to come back.
    await later(600);
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    await later(6000);
    expect(plays()).toBe(true);
    // Left again: the same as the first time.
    await leaveTo({ nav: 'chat' });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(2);
  });

  it('the lyrics, closed by the way out, are open again', async () => {
    await setlist();
    expect(currentLyricsDoc()?.songId).toBe('s1');
    closeLyrics();
    await leaveTo({ nav: 'calendar' });
    await resume();
    // Its page first, they open over it: opened with it, the page covered them and Back closed the page.
    expect(currentLyricsDoc()).toBeNull();
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    expect(currentLyricsDoc()).toMatchObject({ songId: 's1', queue: { index: 0, total: 2 } });
  });

  it('a page still loading its song: the lyrics wait for it, so Back closes them first; not for ever', async () => {
    const back2 = async () => {
      act(() => closeLyricsToLeave());
      await leaveTo({ nav: 'calendar' });
      await resume();
      await leaveTo({ page: 'setlist:sl', ready: false, nav: 'rep' });
    };
    await setlist();
    await back2();
    await later(1000);
    expect(plays()).toBe(true);
    expect(currentLyricsDoc()).toBeNull();
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    expect(currentLyricsDoc()).toMatchObject({ songId: 's1' });
    // Much later they would open by themselves.
    await back2();
    await later(9000);
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    expect(plays()).toBe(true);
    expect(currentLyricsDoc()).toBeNull();
  });

  it('the player closed before the page is back: its lyrics never open by themselves later', async () => {
    await setlist();
    act(() => closeLyricsToLeave());
    await leaveTo({ nav: 'calendar' });
    await resume();
    act(() => endPractice());
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    await act(async () => void track(FERRY));
    await later(500);
    expect(plays()).toBe(true);
    expect(currentLyricsDoc()).toBeNull();
  });

  it('the lyrics, closed by hand just before leaving, stay closed', async () => {
    await setlist();
    act(() => closeLyricsByHand());
    await leaveTo({ nav: 'calendar' });
    await resume();
    expect(plays()).toBe(true);
    expect(currentLyricsDoc()).toBeNull();
  });

  it('closed for a page that takes seconds to load, they are open again too', async () => {
    await setlist();
    act(() => closeLyricsToLeave());
    await later(3000);
    act(() => closeLyrics());
    await later(1000);
    await leaveTo({ nav: 'calendar' });
    await resume();
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    expect(currentLyricsDoc()).toMatchObject({ songId: 's1' });
  });

  it('two columns: closed by a gig the music went on beside, they stay closed', async () => {
    open({ page: 'song:s1', list: 'repertoire', nav: 'rep' });
    startPractice([FERRY], 0);
    await later(1);
    act(() => closeLyricsToLeave());
    await leaveTo({ list: 'repertoire', nav: 'rep+gig' });
    expect(plays()).toBe(true);
    await later(2000);
    await leaveTo({ nav: 'home' });
    await resume();
    expect(restored).toEqual(['rep+gig']);
    expect(currentLyricsDoc()).toBeNull();
  });

  it('a slow phone: the gig asked for and not drawn yet is not the page to go back to', async () => {
    let nav: Nav | null = null;
    const Real: React.FC = () => {
      nav = useNavStore('Home');
      const now = nav;
      useMusicPage(now.top.detail ? null : 'setlist:sl');
      useMusicHost({
        key: placeKey(now.top),
        keyOf: (saved) => placeKey(topOf(saved as NavState)),
        bandId: 'b1',
        onScreen: now.state,
        restore: (saved, then) => {
          now.restore(saved as NavState);
          then();
        },
      });
      return null;
    };
    render(<Real />);
    startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
    await later(1);
    // The next song starts just as the gig opens, before React has drawn it.
    nav!.openDetail('event', { id: 1 });
    expect(topOf(nav!.state).detail).toBeNull();
    void practiceStep(1);
    vi.advanceTimersByTime(1);
    await later(1);
    expect(topOf(nav!.state).detail?.id).toBe('event');
    await later(1);
    expect(toasts).toHaveLength(1);
    await resume();
    expect(topOf(nav!.state).detail).toBeNull();
    expect(plays()).toBe(true);
  });

  it('tapped twice: once', async () => {
    await setlist();
    await leaveTo({ nav: 'calendar' });
    const act2 = toasts[0].action!.onClick;
    await resume();
    act(() => void act2());
    expect(restored).toEqual(['rep']);
  });

  it('gone elsewhere again before the page is back: it stops', async () => {
    await setlist();
    await leaveTo({ nav: 'calendar' });
    await resume();
    await leaveTo({ nav: 'rep' });
    await leaveTo({ nav: 'chat' });
    await later(200);
    expect(playerState().track).toBeNull();
  });

  it('stays on a form with changes: nothing plays', async () => {
    await setlist();
    await leaveTo({ nav: 'calendar' });
    refuse = true;
    await resume();
    expect(playerState().track).toBeNull();
    expect(back).toEqual([]);
  });

  it('a page that opens by itself comes back as it was, whatever it shows since', async () => {
    open({ page: 'suggestion:A', again: 'A', nav: 'rep' });
    void track(FERRY);
    await later(1);
    // Its band or its filter changed while it was on screen; then another suggestion took its place.
    await leaveTo({ page: 'suggestion:A', again: 'A, hidden', nav: 'rep' });
    await leaveTo({ page: 'suggestion:B', again: 'B', nav: 'rep' });
    await leaveTo({ again: 'nothing', nav: 'rep' });
    await resume();
    expect(reopened).toEqual(['A, hidden']);
    await leaveTo({ page: 'suggestion:A', again: 'A, hidden', nav: 'rep' });
    await later(6000);
    expect(plays()).toBe(true);
  });
});

describe('no Resume', () => {
  it('deleted from its own page: the way back is the Undo of the delete, before or after the notice came', async () => {
    const gone = () => scheduleDelete({ key: 'song:s1', label: 'Ferry Lights', run: async () => ({ error: null }), restore: () => {} });
    open({ page: 'song:s1', nav: 'rep' });
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'songs', nav: 'rep' });
    expect(toasts).toHaveLength(1);
    act(gone);
    expect(dismissed).toEqual([toasts[0].id]);
    await leaveTo({ page: 'setlist:sl', nav: 'rep' });
    startPractice([FERRY, VALERIE], 0, { name: 'Rooftop set', setlistId: 'sl' });
    await later(1);
    await leaveTo({ page: 'songs', nav: 'rep' });
    expect(playerState().track).toBeNull();
    expect(toasts).toHaveLength(1);
  });

  it('another song started meanwhile: the notice of the one before goes', async () => {
    open({ page: 'song:s1', nav: 'rep' });
    void track(FERRY);
    await later(1);
    await leaveTo({ page: 'song:s3', nav: 'rep' });
    void track(VALERIE);
    await later(1);
    expect(dismissed).toEqual([toasts[0].id]);
    await resume();
    expect(playerState().track?.id).toBe('s3');
  });

  it('Live opens: it stops for good, and the notice goes', async () => {
    await setlist();
    await leaveTo({ nav: 'gig' });
    expect(toasts).toHaveLength(1);
    act(() => stopMusicForGood());
    expect(dismissed).toEqual([toasts[0].id]);
    await resume();
    expect(playerState().track).toBeNull();
    expect(restored).toEqual([]);
  });

  it('another band: it stops, and nothing is said', async () => {
    await setlist();
    await leaveTo({ nav: 'home', band: 'b2' });
    expect(playerState().track).toBeNull();
    expect(toasts).toEqual([]);
  });

  it('signed out: the next account finds nothing to resume', async () => {
    setDeviceAccount('u1');
    await setlist();
    await leaveTo({ nav: 'home' });
    act(() => setDeviceAccount('u2'));
    await resume();
    expect(playerState().track).toBeNull();
    expect(restored).toEqual([]);
  });
});
