import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const songs = vi.hoisted(() => ({ create: vi.fn(), remove: vi.fn(async () => ({})) }));
vi.mock('@/lib/services/songs', async (orig) => ({ ...(await orig<typeof import('../services/songs')>()), createSetlist: songs.create, deleteSetlist: songs.remove }));
vi.mock('@/lib/services/cancelledMeanwhile', async (orig) => ({ ...(await orig<object>()), isCancelledNow: async () => false }));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));

import { noteArrived, takeArrived } from '../quietLive';
import { useBeOnStage } from '../onStage';
import { askClashes, clashQuestion } from '../changedMeanwhile';
import { closeBandFiles, openBandFiles, useBandFilesPage } from '../bandFilesPage';
import { peekReceivedChart, setReceivedChart } from '../chartInbox';
import { deleteFailure, flushDeletes, pendingDeletes, resetDeferredDeletes, scheduleDelete, UNDO_MS } from '../deferredDelete';
import { __resetDeviceAccount, accountEpoch, setDeviceAccount } from '../deviceAccount';
import { currentLyricsDoc, openLyrics } from '../lyrics';
import { openSongAt, takeSongTarget } from '../songEdit';
import { openSongSuggestions, openSuggestChange, useSongSuggestionsScreen, useSuggestChangeTarget } from '../services/songSuggestions';
import { openToPractise, useToPractisePage } from '../toPractisePage';
import { __resetPracticeSession, startPractice, usePracticeSession } from '../practiceSession';
import { forgetPollSongs, keepPollSongs, retryPollSongs, usePollSongsWaiting } from '../pollSongsRetry';
import { clearUnsavedPartsForTests, putUnsavedPart, retryUnsavedParts, unsavedParts, useUnsavedParts } from '../unsavedEventParts';
import { homeAsks, publishHomeAsks } from '../homeAsks';
import { useUntoldAnswers } from '@/app/hooks/useUntoldAnswers';
import { knownSubPolls, readSubPolls } from '@/app/components/deputy/useOpenPolls';
import { supabase } from '../supabase';
import { act, cleanup, renderHook } from '@testing-library/react';

// Audit Dec 22, H1: account A's session ends by itself (expired, or another tab),
// the page is not reloaded, and B signs in: nothing A had open comes back for B.
beforeEach(() => {
  resetDeferredDeletes();
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  cleanup();
  closeBandFiles();
  __resetDeviceAccount();
  vi.useRealTimers();
});

const chart = { title: 'Paper Boats', sections: [] } as never;

describe('pages kept outside React, when the account leaves', () => {
  it.each([['signed out, then B', [null, 'B']], ['B with no sign-out between', ['B']]] as [string, (string | null)[]][])('%s: all closed', (_, next) => {
    const pages = renderHook(() => [useBandFilesPage(), useToPractisePage(), useSongSuggestionsScreen(), useSuggestChangeTarget()]);
    act(() => {
      openLyrics({ title: 'Paper Boats', lyrics: 'A’s words' });
      openBandFiles('b1');
      openToPractise();
      openSongSuggestions({ suggestionId: 's1' });
      openSuggestChange({ id: 'song', band_id: 'b1', title: 'Paper Boats' });
      openSongAt({ id: 'song' });
      setReceivedChart(chart);
      void askClashes('A’s gig', [{ unit: 'notes', mine: { notes: 'x' }, theirs: { notes: 'y' } }], { updates: { notes: 'x' }, opened: { notes: null } });
    });
    expect(clashQuestion()?.title).toBe('A’s gig');
    expect(pages.result.current.every(Boolean)).toBe(true);
    act(() => next.forEach((id) => setDeviceAccount(id)));
    expect(pages.result.current).toEqual([null, null, null, null]);
    expect([currentLyricsDoc(), takeSongTarget(), peekReceivedChart(), clashQuestion()]).toEqual([null, null, null, null]);
  });

  it('a score opened with nobody signed in is there after signing in', () => {
    setDeviceAccount(null);
    setReceivedChart(chart);
    setDeviceAccount('B');
    expect(peekReceivedChart()).toBe(chart);
  });

  it('a delete still waiting never runs as B, and its item is not left hidden', async () => {
    vi.useFakeTimers();
    const d = { key: 'song:1', label: 'Paper Boats', run: vi.fn(async () => ({ error: null })), restore: vi.fn() };
    scheduleDelete(d);
    setDeviceAccount(null);
    setDeviceAccount('B');
    await vi.advanceTimersByTimeAsync(UNDO_MS + 1);
    await flushDeletes();
    expect(d.run).not.toHaveBeenCalled();
    expect(d.restore).toHaveBeenCalledTimes(1);
    expect(pendingDeletes()).toEqual([]);
  });

  it('a delete that fails after its account left says nothing to B, and its item is not left hidden', async () => {
    const restore = vi.fn();
    let fail: (v: { error: Error }) => void = () => {};
    scheduleDelete({ key: 'song:1', label: 'Paper Boats', run: () => new Promise((r) => { fail = r; }), restore });
    const run = flushDeletes();
    setDeviceAccount(null);
    setDeviceAccount('B');
    fail({ error: new Error('no session') });
    await run;
    expect(deleteFailure()).toBeNull();
    expect(restore).toHaveBeenCalledTimes(1);
  });
});

describe('Practice, when the account leaves', () => {
  afterEach(() => __resetPracticeSession());

  it('the setlist being practiced is gone with its songs, and the reader too', () => {
    const { result } = renderHook(() => usePracticeSession());
    act(() => startPractice([{ id: 's1', title: 'Paper Boats', lyrics: 'A’s words' }, { id: 's2', title: 'Harbor Lights' }], 0, { name: 'Rooftop set' }));
    expect(result.current?.songs).toHaveLength(2);
    expect(currentLyricsDoc()?.title).toBe('Paper Boats');
    act(() => { setDeviceAccount(null); setDeviceAccount('B'); });
    expect([result.current, currentLyricsDoc()]).toEqual([null, null]);
  });
});

// Audit Dec 22, M4: what A's save left behind was B's to see, and to try again.
describe('what did not save, when the account leaves', () => {
  const six = { bandId: 'b1', name: 'Extra rehearsal setlist', songIds: ['s1', 's2'] };
  const part = (retry = vi.fn(async () => true)) => ({ key: 'tasks' as const, count: 1, titles: ['Pay the club'], retry });
  const toB = () => act(() => { setDeviceAccount(null); setDeviceAccount('B'); });
  beforeEach(() => songs.create.mockReset());
  afterEach(() => { setDeviceAccount('A'); forgetPollSongs('e1'); clearUnsavedPartsForTests(); });

  it('the songs of a poll wait for A only, also after the app is opened again', () => {
    const { result } = renderHook(() => usePollSongsWaiting('e1'));
    act(() => keepPollSongs('e1', six));
    expect(result.current).toEqual(six);
    toB();
    expect(result.current).toBeNull();
    expect(localStorage.getItem('bw-poll-songs-v1')).toBeNull();
    act(() => setDeviceAccount('A'));
    expect(result.current).toEqual(six);
  });

  it('a lock-in answered after A left keeps its songs for A, not B', () => {
    toB();
    keepPollSongs('e1', six, 'A');
    const { result } = renderHook(() => usePollSongsWaiting('e1'));
    expect(result.current).toBeNull();
    act(() => setDeviceAccount('A'));
    expect(result.current).toEqual(six);
  });

  it('Try again on the songs, B signed in meanwhile: the rehearsal is not changed as B', async () => {
    const { supabase } = await import('@/lib/supabase');
    keepPollSongs('e1', six);
    let made: (v: unknown) => void = () => {};
    songs.create.mockReturnValue(new Promise((r) => { made = r; }));
    const run = retryPollSongs('e1');
    toB();
    made({ data: { id: 'sl1' }, error: null });
    expect(await run).toBeInstanceOf(Error);
    expect(supabase.from).not.toHaveBeenCalled();
    setDeviceAccount('A');
    expect(renderHook(() => usePollSongsWaiting('e1')).result.current).toEqual(six);
  });

  it('the parts of a gig not saved go with A: B sees no to-dos and has nothing to try again', async () => {
    const p = part();
    const { result } = renderHook(() => useUnsavedParts('e1'));
    act(() => putUnsavedPart('e1', p));
    expect(result.current).toHaveLength(1);
    toB();
    expect(result.current).toEqual([]);
    expect(await retryUnsavedParts('e1')).toBe(true);
    expect(p.retry).not.toHaveBeenCalled();
  });

  it('a save that ends after A left keeps nothing for B', () => {
    const epoch = accountEpoch();
    toB();
    putUnsavedPart('e1', part(), epoch);
    expect(unsavedParts('e1')).toEqual([]);
  });

  it('Try again on the last part fails as A leaves: not said to be saved', async () => {
    putUnsavedPart('e1', part(vi.fn(async () => { toB(); return false; })));
    expect(await retryUnsavedParts('e1')).toBe(false);
  });

  it('Try again under way as A leaves: the parts after it are not sent as B', async () => {
    let done: (v: boolean) => void = () => {};
    const lineup = { key: 'lineup' as const, retry: () => new Promise<boolean>((r) => { done = r; }) };
    const tasks = part();
    putUnsavedPart('e1', lineup);
    putUnsavedPart('e1', tasks);
    const run = retryUnsavedParts('e1');
    await vi.waitFor(() => expect(done.name).not.toBe('done'));
    toB();
    done(true);
    expect(await run).toBe(false);
    expect(tasks.retry).not.toHaveBeenCalled();
  });
});

describe('what Home shows, when the account leaves', () => {
  it('the questions on Home go with it', () => {
    publishHomeAsks({ bandId: 'b1', settled: true, keys: new Set(['event:e1']) });
    setDeviceAccount(null);
    expect(homeAsks()).toBeNull();
  });

  it('an answer the admins weren’t told of: B never sees it, A finds it again', () => {
    localStorage.setItem('bw:untold_answers:A', JSON.stringify([{ eventId: 'e1', status: 'declined', memberUserId: 'A', title: 'Harbor Lights' }]));
    const { result } = renderHook(() => useUntoldAnswers('A'));
    expect(result.current).toHaveLength(1);
    act(() => { setDeviceAccount(null); });
    expect(result.current).toEqual([]);
    act(() => { setDeviceAccount('B'); });
    expect(result.current).toEqual([]);
    act(() => { setDeviceAccount('A'); });
    expect(result.current).toHaveLength(1);
    localStorage.removeItem('bw:untold_answers:A');
  });
});

/** Stores a screen reads that hold nothing of the person: device settings, screen state, or cleared another way. */
const NOT_PERSONAL: Record<string, string> = {
  'src/app/components/livelock/LockedRepertoire.tsx': 'whether anything on this phone makes sound',
  'src/app/components/dashboard/countBeat.ts': 'the number the count-in is at, gone on the one',
  'src/app/components/dashboard/countInRoom.tsx': 'the count-in strip on screen now: a song id and its height, gone when Live closes',
  'src/app/components/dashboard/StageFollow.tsx': 'device settings, and the frame of an open Live',
  'src/app/components/dashboard/StageMode.tsx': 'screen size',
  'src/app/components/dashboard/StageV2.tsx': 'device settings',
  'src/app/components/duo/companion.tsx': 'mounted screens',
  'src/app/components/event/hiddenNotes.ts': 'ids, shown again when their delete is dropped',
  'src/app/components/layout/SigningOutScreen.tsx': 'the sign-out itself',
  'src/app/components/songs/PersonalLayer.tsx': 'sheetOwner and savedOwner: only for the account that opened it; hidden ids are shown again when their delete is dropped',
  'src/app/components/songs/reading/useSongFull.ts': 'a song on the whole window or beside its list',
  'src/app/components/ui/ErrorState.tsx': 'online or not',
  'src/app/hooks/useMediaQuery.ts': 'screen size and settings of the device',
  'src/lib/androidUpdate.ts': 'app version',
  'src/lib/appAnalytics.ts': 'device consent',
  'src/lib/appFlags.ts': 'app flags',
  'src/lib/appLock.ts': 'device lock',
  'src/lib/audioPlayer.ts': 'stopped when the mini player leaves the screen',
  'src/lib/countInPrefs.ts': 'device setting',
  'src/lib/crashReports.ts': 'device consent',
  'src/lib/currency.ts': 'currency codes by band id',
  'src/lib/i18n/index.ts': 'language',
  'src/lib/lastSynced.ts': 'a time',
  'src/lib/offlineMark.ts': 'online or not',
  'src/lib/onStage.ts': 'how many Lives are on the screen now',
  'src/lib/posture.ts': 'device posture',
  'src/lib/practiceCountIn.ts': 'device setting',
  'src/lib/quoteConfirmFailures.ts': 'clears itself on the auth event',
  'src/lib/quoteTravelCheck.ts': 'quote ids: the warning holds for whoever may open that quote',
  'src/lib/railActions.ts': 'mounted screens',
  'src/lib/signOutWipeState.ts': 'the sign-out itself',
  'src/lib/stageChrome.ts': 'screen state',
  'src/lib/stageSong.ts': 'the song on the open Live, gone when it closes',
  'src/lib/songPage/pagesShown.ts': 'the score drawn on screen now, gone when its view closes',
  'src/lib/pendingInvite.ts': 'the token of the invite link opened on this device: a sign-out to use the invited address must not lose it, and no account is told what another did with it',
  'src/lib/playerDock.ts': 'the place of a mounted page and its setlist id, given back when the page closes',
  'src/lib/units.ts': 'device setting',
  'src/lib/textScale.ts': 'whether the phone’s text is enlarged: a setting of the device',
  'src/lib/songPage/pageLook.ts': 'the size of the pages on screen, and a choice of this device (Dark pages)',
  'src/app/components/event/useRehearsalSession.ts': 'reads whose session it is: the account is in its key',
};

it('what came silently during Live for A is not counted for B', () => {
  renderHook(() => useBeOnStage());
  noteArrived({ message_id: 'm1', chat_id: 'c1' });
  setDeviceAccount(null);
  setDeviceAccount('B');
  expect(takeArrived().count).toBe(0);
  noteArrived({ message_id: 'm2', chat_id: 'c1' });
  expect(takeArrived().count).toBe(1);
});

it('the rehearsal dates A was asked about as a sub are not kept for B', async () => {
  vi.mocked(supabase.rpc).mockResolvedValue({ data: [], error: null } as never);
  await readSubPolls('token-a');
  expect(knownSubPolls('token-a')).toEqual([]);
  setDeviceAccount('B');
  expect(knownSubPolls('token-a')).toBeUndefined();
});

it('a store read by a screen closes with its account, or is listed as holding nothing of the person', () => {
  const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const stores = Object.entries(sources).filter(([, text]) => text.includes('useSyncExternalStore'));
  expect(stores.length).toBeGreaterThan(20);
  const closes = (text: string) => /onDeviceAccount(Leaves|Change)\(/.test(text);
  expect(stores.filter(([file, text]) => !closes(text) && !NOT_PERSONAL[file.slice(1)]).map(([file]) => file)).toEqual([]);
});
