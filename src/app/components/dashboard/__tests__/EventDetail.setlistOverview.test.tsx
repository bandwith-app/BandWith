import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

/**
 * Owner + partner 12-11: the overview's setlist is a preview, never the
 * editor. No drag handles, no ✕, no "long-press" hint; the first 5 songs,
 * then "+ N more songs" opens the whole setlist; "SETLIST · 7 songs" on the
 * left and EDIT on the right, like the other sections. Made-up songs.
 */
const titles = ['Empire State', 'Hudson Line', 'Queens Express', 'Harbor Fog', 'Brooklyn Lights', 'Coney Night', 'Bronx Bounce'];
const rows = vi.hoisted(() => ({ current: [] as unknown[] }));
const oneSet = () =>
  titles.map((title, i) => ({ id: `r${i}`, song_id: `s${i}`, set_number: 1, position: i + 1, song: { title, artist: 'NY Band', duration_seconds: 200 } }));
const twoSets = () =>
  titles.map((title, i) => ({ id: `r${i}`, song_id: `s${i}`, set_number: i < 4 ? 1 : 2, position: i + 1, song: { title, artist: 'NY Band', duration_seconds: 200 } }));

vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? rows.current : null;
          const p = Promise.resolve({ data, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Rooftop session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'Pier 17',
  price: '2400',
  members: [],
  color: '#000',
  setlistId: 'sl-a',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const overview = () => screen.getByRole('region', { name: 'Setlist preview' });
const sheet = () => screen.getAllByRole('dialog').find((d) => within(d).queryByText(/Setlist · 7/))!;

describe('EventDetail: the setlist in the overview is a preview', () => {
  it('admin: read-only, first 5 songs, "+ 2 more songs", EDIT on the right, no bare count link', async () => {
    rows.current = oneSet();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(within(overview()).getByText('Empire State')).toBeTruthy());

    const box = overview();
    for (const title of titles.slice(0, 5)) expect(within(box).getByText(title)).toBeTruthy();
    expect(within(box).queryByText('Coney Night')).toBeNull();
    expect(within(box).getByRole('button', { name: '+ 2 more songs' })).toBeTruthy();

    // Read-only: no drag handles, no remove, no hint, no Add songs.
    expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0);
    expect(screen.queryAllByRole('button', { name: 'Remove song' })).toHaveLength(0);
    expect(screen.queryByText(/long-press.*drag to reorder/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add songs/ })).toBeNull();

    // Header: the count by the title, EDIT on the right; "7 SONGS" is gone.
    expect(screen.getByRole('heading', { name: /SETLIST\s*·\s*7 songs/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'EDIT: SETLIST' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^7 SONGS/ })).toBeNull();
  });

  it('EDIT opens the setlist editor', async () => {
    rows.current = oneSet();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'EDIT: SETLIST' }));
    await waitFor(() => expect(within(sheet()).getAllByRole('button', { name: /^Reorder / })).toHaveLength(7));
  });

  it('"+ 2 more songs" opens the whole setlist read-only; Edit setlist switches to editing', async () => {
    rows.current = oneSet();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    fireEvent.click(await screen.findByRole('button', { name: '+ 2 more songs' }));
    const full = sheet();
    for (const title of titles) expect(within(full).getByText(title)).toBeTruthy();
    expect(within(full).queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Edit setlist' }));
    await waitFor(() => expect(within(sheet()).getAllByRole('button', { name: /^Reorder / })).toHaveLength(7));
  });

  it('with sets: each set by name with its count and its first songs', async () => {
    rows.current = twoSets();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(within(overview()).getByText('Empire State')).toBeTruthy());
    const box = overview();
    const set1 = within(box).getByRole('group', { name: 'Set 1' });
    const set2 = within(box).getByRole('group', { name: 'Set 2' });
    expect(within(set1).getByText('4 songs')).toBeTruthy();
    expect(within(set2).getByText('3 songs')).toBeTruthy();
    expect(within(set1).getByText('Empire State')).toBeTruthy();
    expect(within(set2).getByText('Brooklyn Lights')).toBeTruthy();
    expect(within(box).getByRole('button', { name: '+ 2 more songs' })).toBeTruthy();
  });

  it('members: the same preview, no EDIT, and "+ 2 more songs" still opens the whole list', async () => {
    rows.current = oneSet();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin={false} currentUserId="u-2" />);
    await waitFor(() => expect(within(overview()).getByText('Empire State')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'EDIT: SETLIST' })).toBeNull();
    fireEvent.click(within(overview()).getByRole('button', { name: '+ 2 more songs' }));
    expect(within(sheet()).getByText('Bronx Bounce')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Edit setlist' })).toBeNull();
  });

  it('admin: in the editor too, a tap on a song opens its page (2.0)', async () => {
    rows.current = oneSet();
    const onOpenSong = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" onOpenSong={onOpenSong} />);
    await waitFor(() => expect(within(overview()).getByText('Empire State')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'EDIT: SETLIST' }));
    // (Its place in the sheet, not in the preview behind it.)
    const row = await waitFor(() => screen.getAllByText('Hudson Line').map((el) => el.closest('li')?.querySelector('button')).find((b) => b?.closest('ol')?.querySelector('[aria-label^="Reorder"]'))!);
    fireEvent.click(row);
    // Back from it is this same list, not the gig's page.
    expect(onOpenSong).toHaveBeenCalledWith({ id: 's1', page: true, gig: true }, { songId: 's1', view: false, on: 'sheet' });
  });

  it('Back from a song: the setlist again, as it was, once', async () => {
    rows.current = oneSet();
    const shown = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" startOnSetlist={{ songId: 's5', view: true, on: 'sheet' }} onSetlistShown={shown} />);
    await waitFor(() => expect(within(sheet()).getByText('Coney Night')).toBeTruthy());
    // Read, not edited: that is how it was left.
    expect(screen.getByRole('button', { name: 'Edit setlist' })).toBeTruthy();
    expect(shown).toHaveBeenCalledTimes(1);
  });
});
