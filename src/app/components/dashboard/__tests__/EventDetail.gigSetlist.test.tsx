import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

/**
 * Antonio, Dec 27: the setlist opened from a gig is the one opened from Setlists:
 * Play setlist, the same Options with Export setlist as PDF, a key for that night.
 * Taking it off the gig is inside Edit; Delete setlist is not offered. Made-up songs.
 */
const h = vi.hoisted(() => ({
  updates: [] as unknown[],
  exported: [] as { name: string; subtitle?: string; songs: { title: string; inSet?: string | null; own?: string | null; setNumber: number }[] }[],
  otherGigs: [{ id: 'evt-a' }, { id: 'evt-b' }] as { id: string; event_date?: string; status?: string; is_recurring?: boolean }[] | null,
  noSong: false,
  unlinked: false,
  laptop: false,
}));
vi.mock('@/app/components/duo/FoldSplit', async (original) => ({ ...(await original<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => h.laptop }));
const rows = ['Empire State', 'Hudson Line', 'Queens Express'].map((title, i) => ({
  id: `r${i}`, song_id: `s${i}`, set_number: i < 2 ? 1 : 2, position: i + 1, key: i === 1 ? 'A' : null,
  song: { title, artist: 'NY Band', key: 'G', duration_seconds: 200 },
}));

vi.mock('@/lib/supabase', () => {
  const builder = (table: string) => {
    let cols: string | undefined;
    let by: string | undefined;
    let update: unknown;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'select') return (c: string) => ((cols = c), b);
        if (prop === 'update') return (v: unknown) => ((update = v), h.updates.push(v), b);
        if (prop === 'eq') return (col: string) => ((by = col === 'setlist_id' ? col : by), b);
        if (prop === 'then') {
          const asksGigs = table === 'events' && !!by && !update;
          const data = update ? (h.unlinked ? [] : [{ id: 'evt-a' }]) : asksGigs ? h.otherGigs : by ? (h.noSong ? [...rows, { id: 'r9', song_id: null, set_number: 2, position: 9, key: null, song: null }] : rows) : null;
          const p = Promise.resolve({ data, error: asksGigs && !h.otherGigs ? { message: 'no' } : null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: { from: (t: string) => builder(t), rpc: () => builder('rpc'), channel: () => builder('channel'), removeChannel: () => {}, auth: builder('auth'), storage: builder('storage'), functions: builder('functions') } };
});
vi.mock('@/lib/services/songs', async (original) => ({
  ...(await original<typeof import('@/lib/services/songs')>()),
  getSetlist: vi.fn(async () => ({ data: { name: 'Rooftop set', songs: [] }, error: null })),
  getSetlists: vi.fn(async () => ({ data: [], error: null })),
}));
vi.mock('@/lib/services/exportSetlist', () => ({ exportSetlistPdf: vi.fn(async (o) => void h.exported.push(o)) }));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [{ id: 'band-1', name: 'NY Band', members: [{ is_active: true }, { is_active: true }] }] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1, eventId: 'evt-a', band_id: 'band-1', title: 'Rooftop session', status: 'CONFIRMED', date: '2099-12-12', time: '19:30',
  location: 'Pier 17', price: '2400', members: [], color: '#000', setlistId: 'sl-a',
};

beforeEach(() => {
  h.updates.length = 0;
  h.exported.length = 0;
  h.otherGigs = [{ id: 'evt-a' }, { id: 'evt-b' }];
  h.noSong = false;
  h.unlinked = false;
  h.laptop = false;
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const open = async (isAdmin: boolean, extra: Partial<React.ComponentProps<typeof EventDetail>> = {}) => {
  render(<EventDetail event={gig} onClose={vi.fn()} isAdmin={isAdmin} currentUserId="u-1" startOnSetlist={{ songId: 's0', view: true, on: 'sheet' }} {...extra} />);
  // The first read of a setlist loads its own code: slow on a busy machine.
  await waitFor(() => expect(screen.getByRole('button', { name: 'Setlist options' })).toBeTruthy(), { timeout: 15000 });
  await waitFor(() => expect(screen.getAllByText('Queens Express').length).toBeGreaterThan(0));
};
const options = () => fireEvent.click(screen.getByRole('button', { name: 'Setlist options' }));

describe('the setlist of a gig, as in Setlists', { timeout: 30000 }, () => {
  it('a member: Play setlist from the first song, and Export setlist as PDF; no Edit, no key to change, no Delete', async () => {
    const onOpenSong = vi.fn();
    await open(false, { onOpenSong, onNewRehearsal: vi.fn() });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Key in this setlist/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Play setlist' }));
    expect(onOpenSong.mock.calls[0][0]).toEqual({ id: 's0', page: true, gig: true, start: true });
    options();
    expect(screen.queryByRole('button', { name: 'New rehearsal' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete setlist' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Export setlist as PDF' }));
    await waitFor(() => expect(h.exported).toHaveLength(1));
    expect(h.exported[0].name).toBe('Rooftop set');
    expect(h.exported[0].subtitle).toContain('Rooftop session');
    expect(h.exported[0].songs.map((s) => [s.title, s.own, s.inSet, s.setNumber])).toEqual([
      ['Empire State', 'G', null, 1], ['Hudson Line', 'G', 'A', 1], ['Queens Express', 'G', null, 2],
    ]);
  });

  it('an admin: New rehearsal and Export, in that order, with the songs and their keys', async () => {
    const onNewRehearsal = vi.fn();
    await open(true, { onNewRehearsal });
    options();
    const names = screen.getAllByRole('button').map((b) => b.textContent);
    expect(names.indexOf('New rehearsal')).toBeLessThan(names.indexOf('Export setlist as PDF'));
    fireEvent.click(screen.getByRole('button', { name: 'New rehearsal' }));
    await waitFor(() => expect(onNewRehearsal).toHaveBeenCalledWith('band-1', ['s0', 's1', 's2'], expect.objectContaining({ s1: 'A' })));
  });

  it('a key is changed in this setlist, and says which other gigs use it', async () => {
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: /^Key in this setlist: .*Empire State/ }));
    await waitFor(() => expect(screen.getByText('1 other gig or rehearsal uses this setlist: it gets this key too.')).toBeTruthy());
    expect(screen.getByText(/only in Rooftop set/)).toBeTruthy();
  });

  it('Edit holds "Remove setlist": asked first, the gig loses the link and the setlist stays', async () => {
    const updated = vi.fn();
    await open(true, { onEventUpdated: updated });
    expect(screen.queryByRole('button', { name: 'Remove setlist' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove setlist' }));
    expect(h.updates).toEqual([]);
    await screen.findByText('Remove the setlist from this gig?');
    const ask = screen.getAllByRole('dialog').find((d) => within(d).queryByText('Remove the setlist from this gig?'))!;
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove setlist' }));
    await waitFor(() => expect(h.updates).toEqual([{ setlist_id: null }]));
    await waitFor(() => expect(updated).toHaveBeenCalled());
  });

  it('New rehearsal: the sheet closes first, then the form opens', async () => {
    const onNewRehearsal = vi.fn();
    await open(true, { onNewRehearsal });
    options();
    expect(screen.getByRole('button', { name: 'Close sheet' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New rehearsal' }));
    // Not with the tap: the sheet is told to go, and the form waits for it.
    expect(onNewRehearsal).not.toHaveBeenCalled();
    await waitFor(() => expect(onNewRehearsal).toHaveBeenCalledTimes(1), { timeout: 5000 });
    // On a slow machine the last frames of its way out may still be drawn when the form is asked for.
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Close sheet' })).toBeNull(), { timeout: 5000 });
  });

  it('a row with no song: an admin still has Edit, to the Edit page', async () => {
    h.noSong = true;
    const onEdit = vi.fn();
    await open(true, { onEdit });
    fireEvent.click(screen.getAllByRole('button', { name: /^EDIT: SETLIST$/i }).pop()!);
    await waitFor(() => expect(onEdit).toHaveBeenCalled());
  });

  it('the other gigs not read: the sheet never says only this gig changes', async () => {
    h.otherGigs = null;
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: /^Key in this setlist: .*Empire State/ }));
    await waitFor(() => expect(screen.getByText('Every gig or rehearsal that uses this setlist gets this key.')).toBeTruthy());
    expect(screen.queryByText(/only in Rooftop session/)).toBeNull();
  });

  it('gigs gone by and called off are not counted', async () => {
    h.otherGigs = [{ id: 'old', event_date: '2001-01-01' }, { id: 'off', event_date: '2099-01-01', status: 'cancelled' }, { id: 'weekly', event_date: '2001-01-01', is_recurring: true }];
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: /^Key in this setlist: .*Empire State/ }));
    await waitFor(() => expect(screen.getByText('1 other gig or rehearsal uses this setlist: it gets this key too.')).toBeTruthy());
  });

  it('a moved key warns about members on an older app, as in Setlists', async () => {
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: /^Key in this setlist: .*Hudson Line/ }));
    await waitFor(() => expect(screen.getByText('Members need BandWith 2.0 or later to see this key.')).toBeTruthy());
  });

  it('Remove setlist: changed by somebody meanwhile, it is said and read again', async () => {
    h.unlinked = true;
    const updated = vi.fn();
    const onToast = vi.fn();
    await open(true, { onEventUpdated: updated, onToast });
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove setlist' }));
    await screen.findByText('Remove the setlist from this gig?');
    const ask = screen.getAllByRole('dialog').find((d) => within(d).queryByText('Remove the setlist from this gig?'))!;
    fireEvent.click(within(ask).getByRole('button', { name: 'Remove setlist' }));
    await waitFor(() => expect(onToast).toHaveBeenCalledWith('The gig’s setlist was changed meanwhile. Nothing was removed.', 'error'));
    expect(updated).toHaveBeenCalled();
  });

  it('taken off by another admin while Live is open: Live keeps its songs until it is closed', async () => {
    const view = render(<EventDetail event={gig} onClose={vi.fn()} isAdmin={false} currentUserId="u-1" />);
    // Who plays it has the songs as one drawing on the page, and all of them a tap away.
    await waitFor(() => expect(screen.getByTestId('tile-setlist')).toBeTruthy(), { timeout: 15000 });
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Live' }));
    await waitFor(() => expect(screen.getAllByText(/Queens Express/).length).toBeGreaterThan(0), { timeout: 15000 });
    const before = screen.getAllByText(/Queens Express/).length;
    view.rerender(<EventDetail event={{ ...gig, setlistId: undefined }} onClose={vi.fn()} isAdmin={false} currentUserId="u-1" />);
    await new Promise((r) => setTimeout(r, 300));
    // The page under Live may empty; Live's own list stays.
    expect(screen.queryAllByText(/Queens Express/).length).toBeGreaterThan(0);
    expect(before).toBeGreaterThan(0);
  });

  it('Duo Laptop: the sheet is half the screen, so the songs come before the big display', async () => {
    h.laptop = true;
    await open(true);
    expect(screen.getByRole('heading', { name: 'Setlist order (3 songs)' }).parentElement!.className).not.toContain('sr-only');
  });
});
