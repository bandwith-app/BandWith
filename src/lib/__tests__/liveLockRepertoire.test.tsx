/** A setlist in the locked repertoire reads as Live's does: its sets by name, the Spares last and not counted. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const song = (id: string, title: string) => ({ id, band_id: 'b1', title, artist: 'A', status: 'ready' });
const row = (song_id: string, position: number, set_number: number, set_name: string | null, spare = false) => ({ id: `r-${song_id}`, setlist_id: 's1', song_id, position, set_number, set_name, spare });
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => null }));
vi.mock('@/lib/services/songs', () => ({
  getSongs: async () => ({ data: [song('a', 'Alpha'), song('b', 'Bravo'), song('c', 'Charlie'), song('d', 'Delta')] }),
  // As kept: the Spares' row among the others by position.
  getSetlists: async () => ({ data: [{ id: 's1', name: 'Friday', rows: [row('d', 0, 3, null, true), row('a', 1, 1, 'Dinner'), row('b', 2, 1, 'Dinner'), row('c', 3, 2, 'Dancing')] }] }),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {} }));
vi.mock('@/lib/posture', () => ({ useKeepAwake: () => {}, usePosture: () => ({ posture: 'flat', fold: null }) }));
vi.mock('@/app/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));

const held = vi.hoisted(() => ({ busy: () => false as boolean }));
vi.mock('@/lib/liveLock', async (orig) => ({ ...(await orig<object>()), holdRepertoire: (busy: () => boolean) => ((held.busy = busy), () => {}) }));

import { LockedRepertoire } from '@/app/components/livelock/LockedRepertoire';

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
