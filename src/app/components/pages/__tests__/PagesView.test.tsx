import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ paper: null as unknown, on: true, count: 2, fail: '' }));
vi.mock('@/lib/pages/store', async (orig) => ({ ...(await orig<object>()), useSongPaper: () => ({ paper: h.paper, ready: true }), pageFile: async () => (h.fail === 'missing' ? null : new Blob(['x'])) }));
vi.mock('@/lib/appFlags', async (orig) => ({ ...(await orig<object>()), useFlag: () => h.on, isFlagOn: () => h.on }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/watchSize', () => ({ watchSize: (_: unknown, tell: () => void) => (tell(), () => {}) }));
vi.mock('@/lib/pages/draw', async (orig) => ({
  ...(await orig<object>()),
  openPages: async () => {
    if (h.fail) throw new Error(h.fail);
    return { kind: 'picture', url: '', count: h.count, w: 100, h: 140, close: () => {} };
  },
  drawPage: () => ({ canvas: Promise.resolve(null), cancel: () => {} }),
}));

import { PagesView } from '../PagesView';
import { setPageSize } from '@/lib/songPage/pageLook';

const song = { lyrics: '# Verse\nFerry lights\nSlow\n\n# Chorus\nHold the rail', chart: null };
const pages = [{ id: 'a', n: 1, w: 100, h: 140 }, { id: 'b', n: 2, w: 100, h: 140 }];
const starts = [{ s: 'verse|0', p: 'a', y: 0.1 }, { s: 'chorus|0', p: 'a', y: 0.7 }, { s: 'bridge|0', p: 'b', y: 0.5 }];
const paper = (over = {}) => ({ songId: 's', bandId: 'b', chartRef: 'r', files: [], pages, starts, updatedAt: 't', ...over });
const lit = () => [...document.querySelectorAll('[data-lit]')].map((e) => `${(e as HTMLElement).dataset.strip}@${(e.closest('[data-paper-page]') as HTMLElement).dataset.paperPage}`);
const onFail = vi.fn();
const view = (still?: { onPlace?: () => void }) => render(<PagesView score="sb://song-files/b/one.pdf" songId="s" title="Ferry Lights" song={song} onFail={onFail} still={still} />);

beforeEach(() => {
  Object.assign(h, { paper: null, on: true, count: 2, fail: '' });
  onFail.mockClear();
  // The setup's stand-in can't be made with `new`: every page is near here.
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(300);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the pages of a song’s score', () => {
  it('are its file’s, as they come, when nobody ordered them', async () => {
    view();
    expect(await screen.findAllByRole('group', { name: /^Page \d of 2$/ })).toHaveLength(2);
  });
  it('light the whole part being played, on every page it runs over', async () => {
    h.paper = paper();
    view();
    await waitFor(() => expect(document.querySelectorAll('[data-place]').length).toBeGreaterThan(0));
    expect(lit()).toEqual([]);
    // What Follow does as the song goes on.
    const line = (name: string) => document.querySelector(`[data-line="${name}"]`)!;
    await act(async () => line('0:1').setAttribute('data-follow-now', ''));
    expect(lit()).toEqual(['0@a']);
    await act(async () => {
      line('0:1').removeAttribute('data-follow-now');
      line('1:0').setAttribute('data-follow-now', '');
    });
    expect(lit()).toEqual(['1@a', '1@b']);
  });
  it('that don’t move say so once, with the way to make them, to who can', async () => {
    h.paper = paper({ starts: [] });
    const onPlace = vi.fn();
    const { unmount } = view({ onPlace });
    (await screen.findByRole('button', { name: 'Show where each part starts' })).click();
    expect(onPlace).toHaveBeenCalled();
    unmount();
    view({});
    expect(await screen.findByText('These pages stay still while it plays.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show where each part starts' })).toBeNull();
    cleanup();
    // On stage there is nothing to do about it: nothing is said.
    view();
    await screen.findAllByRole('group');
    expect(screen.queryByText('These pages stay still while it plays.')).toBeNull();
  });
  it('as wide as the screen, a sideways finger is the screen’s (the next song in Live); larger, it moves the page', async () => {
    view();
    const [first] = await screen.findAllByRole('group');
    const side = first.parentElement!.parentElement!;
    expect(side.style.touchAction).toBe('pan-y');
    act(() => setPageSize('sb://song-files/b/one.pdf', 1.5));
    expect(side.style.touchAction).toBe('');
  });
  it.each(['missing', 'password', 'unreadable'])('a file that can’t be drawn (%s) is left to the browser', async (why) => {
    h.fail = why;
    view();
    await waitFor(() => expect(onFail).toHaveBeenCalledWith(why));
  });
});
