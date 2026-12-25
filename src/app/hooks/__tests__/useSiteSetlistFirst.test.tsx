// What's new opens by itself on the first opening after an update: with a
// setlist just brought from the website, its sheet comes first.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { SMALL } from '@/lib/__fixtures__/siteSetlistCodes';
import { captureSiteSetlist, clearSiteSetlist, waitingSiteSetlist } from '@/lib/siteSetlist';
import { siteSetlistClosedNow, useSiteSetlistFirst } from '../useWaitingSiteSetlist';

beforeEach(() => {
  localStorage.clear();
  clearSiteSetlist();
});
afterEach(() => clearSiteSetlist());

const bring = () => {
  window.history.replaceState(null, '', `/#setlist=${SMALL}`);
  captureSiteSetlist();
};

it('nothing brought: nothing to wait for, no layer to watch', () => {
  const { result } = renderHook(() => useSiteSetlistFirst('leo'));
  expect(result.current).toEqual({ waits: false, seen: false });
});

it('waits until its sheet is closed, and keeps watching the layers after', () => {
  bring();
  const { result, rerender } = renderHook(() => useSiteSetlistFirst('leo'));
  expect(result.current).toEqual({ waits: true, seen: true });
  siteSetlistClosedNow(waitingSiteSetlist()!.id);
  rerender();
  expect(result.current).toEqual({ waits: false, seen: true });
});

it('added from its sheet: the wait ends, the sheet still up is seen as a layer', () => {
  bring();
  const { result } = renderHook(() => useSiteSetlistFirst('ana'));
  expect(result.current.waits).toBe(true);
  act(() => clearSiteSetlist());
  expect(result.current).toEqual({ waits: false, seen: true });
});
