// @vitest-environment jsdom
/**
 * 2.0: the new song page and My songs are on for everybody, a person with no band too, from the
 * first opening and offline. The server can only turn each off for everyone (app_flags).
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { __resetAppFlagsForTest, __setAppFlagsForTest } from '@/lib/appFlags';
import { useSongPageV2, SONG_PAGE_V2_DEVICE_KEY } from '@/lib/songPageV2';
import { useMySongsOn, MY_SONGS_DEVICE_KEY } from '@/lib/mySongs/flag';

const both = () => renderHook(() => [useSongPageV2(), useMySongsOn()]);

describe('2.0 is on for everybody', () => {
  beforeEach(() => {
    localStorage.clear();
    __resetAppFlagsForTest(null);
  });

  it('nothing known yet (first opening, offline, no band): both on', () => {
    expect(both().result.current).toEqual([true, true]);
  });

  it('the server turns each off for everyone, and the device keeps the answer', () => {
    const h = both();
    act(() => __setAppFlagsForTest({ song_page_v2: false }));
    expect(h.result.current).toEqual([false, true]);
    act(() => __setAppFlagsForTest({ my_songs: false }));
    expect(h.result.current).toEqual([false, false]);
    __resetAppFlagsForTest();
    expect(both().result.current).toEqual([false, false]);
  });

  it('a test device still forces either way', () => {
    __setAppFlagsForTest({ song_page_v2: false });
    localStorage.setItem(SONG_PAGE_V2_DEVICE_KEY, 'on');
    localStorage.setItem(MY_SONGS_DEVICE_KEY, 'off');
    expect(both().result.current).toEqual([true, false]);
  });
});
