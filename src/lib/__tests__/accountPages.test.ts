import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(), from: vi.fn(), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } } }));

import { closeBandFiles, openBandFiles, useBandFilesPage } from '../bandFilesPage';
import { peekReceivedChart, setReceivedChart } from '../chartInbox';
import { deleteFailure, flushDeletes, pendingDeletes, resetDeferredDeletes, scheduleDelete, UNDO_MS } from '../deferredDelete';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { currentLyricsDoc, openLyrics } from '../lyrics';
import { openSongAt, takeSongTarget } from '../songEdit';
import { openSongSuggestions, openSuggestChange, useSongSuggestionsScreen, useSuggestChangeTarget } from '../services/songSuggestions';
import { openToPractise, useToPractisePage } from '../toPractisePage';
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
    });
    expect(pages.result.current.every(Boolean)).toBe(true);
    act(() => next.forEach((id) => setDeviceAccount(id)));
    expect(pages.result.current).toEqual([null, null, null, null]);
    expect([currentLyricsDoc(), takeSongTarget(), peekReceivedChart()]).toEqual([null, null, null]);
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

/** Stores a screen reads that hold nothing of the person: device settings, screen state, or cleared another way. */
const NOT_PERSONAL: Record<string, string> = {
  'src/app/components/dashboard/StageFollow.tsx': 'device settings, and the frame of an open Live',
  'src/app/components/dashboard/StageMode.tsx': 'screen size',
  'src/app/components/dashboard/StageV2.tsx': 'device settings',
  'src/app/components/duo/companion.tsx': 'mounted screens',
  'src/app/components/event/hiddenNotes.ts': 'ids, shown again when their delete is dropped',
  'src/app/components/layout/SigningOutScreen.tsx': 'the sign-out itself',
  'src/app/components/songs/PersonalLayer.tsx': 'sheetOwner and savedOwner: only for the account that opened it; hidden ids are shown again when their delete is dropped',
  'src/app/components/ui/ErrorState.tsx': 'online or not',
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
  'src/lib/posture.ts': 'device posture',
  'src/lib/practiceCountIn.ts': 'device setting',
  'src/lib/quoteConfirmFailures.ts': 'clears itself on the auth event',
  'src/lib/railActions.ts': 'mounted screens',
  'src/lib/signOutWipeState.ts': 'the sign-out itself',
  'src/lib/stageChrome.ts': 'screen state',
  'src/lib/units.ts': 'device setting',
  // M4 of the same audit: fixed once #743 and #762, which change them, are in.
  'src/lib/pollSongsRetry.ts': 'to do (M4)',
  'src/lib/unsavedEventParts.ts': 'to do (M4)',
};

it('a store read by a screen closes with its account, or is listed as holding nothing of the person', () => {
  const sources = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/__tests__/**'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
  const stores = Object.entries(sources).filter(([, text]) => text.includes('useSyncExternalStore'));
  expect(stores.length).toBeGreaterThan(20);
  const closes = (text: string) => /onDeviceAccount(Leaves|Change)\(/.test(text);
  expect(stores.filter(([file, text]) => !closes(text) && !NOT_PERSONAL[file.slice(1)]).map(([file]) => file)).toEqual([]);
});
