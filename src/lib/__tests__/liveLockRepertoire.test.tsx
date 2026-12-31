/** A setlist in the locked repertoire reads as Live's does: its sets by name, the Spares last and not counted. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const song = (id: string, title: string, more: object = {}) => ({ id, band_id: 'b1', title, artist: 'A', status: 'ready', ...more });
const row = (song_id: string, position: number, set_number: number, set_name: string | null, spare = false, key: string | null = null) => ({ id: `r-${song_id}`, setlist_id: 's1', song_id, position, set_number, set_name, spare, key });
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => null }));
const band = vi.hoisted(() => ({ aKey: 'A' as string, name: 'Alpha', order: false, rowIds: 'r', unread: false }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: async () => ({ data: [song('a', band.name, { key: 'G', audio_url: 'sb://a.mp3', lyrics: '[G]Here [C]we go' }), song('b', 'Bravo'), song('c', 'Charlie'), song('d', 'Delta')] }),
  // As kept: the Spares' row among the others by position.
  getSetlists: async () => (band.unread ? { data: [{ id: 's1', name: 'Friday' }] } : { data: [{ id: 's1', name: 'Friday', rows: [row('d', 0, 3, null, true), { ...row('a', band.order ? 2 : 1, 1, 'Dinner', false, band.aKey), id: `${band.rowIds}-a` }, row('b', band.order ? 1 : 2, 1, 'Dinner'), row('c', 3, 2, 'Dancing')].sort((x, y) => x.position - y.position) }] }),
}));
const played = vi.hoisted(() => [] as unknown[][]);
vi.mock('@/lib/audioPlayer', async (orig) => ({ ...(await orig<object>()), playTrack: async (...a: unknown[]) => void played.push(a), stopPlayer: () => {} }));
const live = vi.hoisted(() => ({ tell: [] as (() => void)[] }));
vi.mock('@/lib/supabase', () => {
  const channel = { on: (_: string, __: unknown, cb: () => void) => (live.tell.push(cb), channel), subscribe: () => channel };
  return { isDemoMode: false, supabase: { channel: () => channel, removeChannel: () => {} } };
});
vi.mock('@/lib/posture', () => ({ useKeepAwake: () => {}, usePosture: () => ({ posture: 'flat', fold: null }) }));
vi.mock('@/app/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));

const held = vi.hoisted(() => ({ busy: () => false as boolean }));
vi.mock('@/lib/liveLock', async (orig) => ({ ...(await orig<object>()), holdRepertoire: (busy: () => boolean) => ((held.busy = busy), () => {}) }));

import { LockedRepertoire } from '@/app/components/livelock/LockedRepertoire';
import { LockScreen } from '@/app/components/livelock/LockScreen';
import { bandNow } from '@/lib/liveLock';

afterEach(cleanup);

describe('the locked repertoire’s setlists', () => {
  it('has Live’s heads, order and count', async () => {
    render(<LockedRepertoire place={{ eventId: 'e1', bandId: 'b1', userId: 'u1' }} />);
    fireEvent.click(await screen.findByRole('tab', { name: /Setlists/ }));
    const listed = await screen.findByRole('button', { name: /Friday/ });
    expect(listed.textContent).toContain('3 songs');
    fireEvent.click(listed);
    const page = screen.getByRole('dialog');
    const said = [...page.querySelectorAll('[data-set-head], [data-locked-song]')].map((e) => (e.hasAttribute('data-set-head') ? e.textContent : e.getAttribute('data-locked-song')));
    expect(said).toEqual(['Dinner', 'a', 'b', 'Dancing', 'c', 'Spares', 'd']);
    expect(within(page).getByText('3 songs')).toBeTruthy();
  });
});

describe('the locked repertoire, in somebody’s hands', () => {
  it('is a person’s touch here: not a scroll, and nothing under the wall', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    render(<LockedRepertoire place={{ eventId: 'e1', bandId: 'b1', userId: 'u1' }} />);
    const here = await screen.findByRole('tab', { name: /Setlists/ });
    vi.setSystemTime(Date.now() + 6_000);
    expect(held.busy()).toBe(false);
    const under = document.body.appendChild(document.createElement('div'));
    for (const at of [fireEvent.scroll, fireEvent.pointerDown, fireEvent.wheel, fireEvent.keyDown]) at(under);
    fireEvent.scroll(here);
    expect(held.busy()).toBe(false);
    fireEvent.pointerDown(here);
    expect(held.busy()).toBe(true);
    under.remove();
    vi.useRealTimers();
  });
});

const openFriday = async () => {
  render(<LockedRepertoire place={{ eventId: 'e1', bandId: 'b1', userId: 'u1' }} />);
  fireEvent.click(await screen.findByRole('tab', { name: /Setlists/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Friday/ }));
  return screen.getByRole('dialog');
};
const rowOf = (page: HTMLElement, id: string) => page.querySelector<HTMLElement>(`[data-locked-song="${id}"]`)!;

describe('a song in a setlist, locked', () => {
  afterEach(() => localStorage.clear());

  it('is in the setlist’s key, list and page, and mine on top of it', async () => {
    const page = await openFriday();
    expect(rowOf(page, 'a').querySelector('[data-moved]')!.textContent).toContain('A +2');
    fireEvent.click(rowOf(page, 'a'));
    const sheet = () => page.querySelector<HTMLElement>('[data-locked-song-page]')!;
    expect(sheet().querySelector('header [data-moved]')!.textContent).toContain('A +2');
    expect(sheet().textContent).toContain('D');
    localStorage.setItem('bw-transpose:a', '1');
    cleanup();
    const again = await openFriday();
    fireEvent.click(rowOf(again, 'a'));
    expect(again.querySelector('[data-locked-song-page] header [data-moved]')!.textContent).toContain('B♭ +3');
  });

  it('plays in the setlist’s key, moved from the song’s own', async () => {
    const page = await openFriday();
    fireEvent.click(within(page).getByRole('button', { name: 'Play Alpha' }));
    const [track] = played[played.length - 1] as [{ setKey?: string; song: { key: string } }];
    expect([track.setKey, track.song.key]).toEqual(['A', 'G']);
  });

  it('leaves no empty column before a title', async () => {
    const page = await openFriday();
    for (const r of page.querySelectorAll('[data-locked-song]')) expect(r.closest('li')!.firstElementChild).toBe(r);
  });

  it('the band playing: one "Back to Live"', async () => {
    const page = await openFriday();
    act(() => bandNow(true, 'b'));
    expect(within(page).getByText('The band is playing')).toBeTruthy();
    expect(within(page).getAllByRole('button', { name: 'Back to Live' }).filter((b) => b.textContent === 'Back to Live')).toHaveLength(1);
    act(() => bandNow(false, null));
  });

  it('the views stay on one row', async () => {
    const page = await openFriday();
    fireEvent.click(rowOf(page, 'a'));
    const tabs = within(page).getByRole('tablist', { name: 'Song view' });
    expect(tabs.className).toContain('overflow-x-auto');
    // Two lines are for larger text only (SegmentedTabs, chipsIn).
    expect(tabs.className.split(/\s+/)).not.toContain('flex-wrap');
    expect(tabs.hasAttribute('data-two-lines')).toBe(false);
  });
});

describe('"BandWith is locked"', () => {
  it('says the music is open only where there is a way to it', () => {
    render(<LockScreen canGoBack={false} onBack={() => {}} />);
    expect(screen.queryByText(/The music stays open/)).toBeNull();
    expect(screen.getByText(/Unlock to open BandWith/)).toBeTruthy();
    cleanup();
    render(<LockScreen canGoBack onBack={() => {}} />);
    expect(screen.getByText(/The music stays open/)).toBeTruthy();
  });
});

describe('a change the band makes while it is open', () => {
  afterEach(() => Object.assign(band, { aKey: 'A', name: 'Alpha', order: false, rowIds: 'r', unread: false }));
  const told = async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    act(() => live.tell.forEach((f) => f()));
    await act(() => vi.advanceTimersByTimeAsync(400));
    vi.useRealTimers();
  };

  it('arrives in the list, the open song and Play, without closing it', async () => {
    live.tell.length = 0;
    const page = await openFriday();
    fireEvent.click(rowOf(page, 'a'));
    const sheet = page.querySelector<HTMLElement>('[data-locked-song-page]')!;
    Object.assign(band, { aKey: 'B', name: 'Alpha again', order: true, rowIds: 'new' });
    await told();
    // The same page, not a new one: its place is kept.
    expect(page.querySelector('[data-locked-song-page]')).toBe(sheet);
    expect(sheet.textContent).toContain('Alpha again');
    expect(sheet.querySelector('header [data-moved]')!.textContent).toContain('B +4');
    expect([...page.querySelectorAll('[data-locked-song]')].map((e) => e.getAttribute('data-locked-song'))).toEqual(['b', 'a', 'c', 'd']);
    fireEvent.click(within(sheet).getByRole('button', { name: /^Play/ }));
    const [track] = played[played.length - 1] as [{ setKey?: string }];
    expect(track.setKey).toBe('B');
  });

  it('a weak signal, the setlist read without its songs: what is shown stays', async () => {
    live.tell.length = 0;
    const page = await openFriday();
    fireEvent.click(rowOf(page, 'a'));
    band.unread = true;
    await told();
    expect(page.querySelector('[data-locked-song-page]')).toBeTruthy();
    expect([...page.querySelectorAll('[data-locked-song]')].map((e) => e.getAttribute('data-locked-song'))).toEqual(['a', 'b', 'c', 'd']);
  });
});
