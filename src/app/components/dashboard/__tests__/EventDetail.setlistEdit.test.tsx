import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { within, act, render, cleanup, screen, waitFor, fireEvent, configure } from '@testing-library/react';

// Two songs on the gig's setlist; every other query resolves empty.
const rows = vi.hoisted(() => ({
  'sl-a': [
    { id: 'r1', song_id: 's1', set_number: 1, position: 1, song: { title: 'O sole mio', artist: 'Traditional', duration_seconds: 200 } },
    { id: 'r2', song_id: 's2', set_number: 1, position: 2, song: { title: 'Volare', artist: 'Modugno', duration_seconds: 180 } },
  ],
}));
const mocks = vi.hoisted(() => ({
  replaceSetlistSongs: vi.fn(),
  notifySetlistSaved: vi.fn(),
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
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
vi.mock('@/lib/services/songs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/songs')>()),
  replaceSetlistSongs: mocks.replaceSetlistSongs,
}));
vi.mock('@/lib/services/setlistNotify', () => ({ notifySetlistSaved: mocks.notifySetlistSaved }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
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

// EventDetail is a large screen: on a busy machine (12-15: a Mac at load ~800) a
// render plus the editor round trip took 5–7 s and hit the 5 s default, while CI
// passed; closing the sheet also waits for its exit animation, past waitFor's
// 1 s default. Same allowance as the other heavy screens (QuoteShareModal tests).
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 10_000 });
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Wedding Rossi',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'Villa Clara',
  price: '2400',
  members: [],
  color: '#000',
  setlistId: 'sl-a',
};

beforeEach(() => {
  mocks.replaceSetlistSongs.mockResolvedValue({
    error: null,
    previous: [
      { song_id: 's1', set_number: 1, position: 1 },
      { song_id: 's2', set_number: 1, position: 2 },
    ],
  });
  mocks.notifySetlistSaved.mockResolvedValue(undefined);
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const order = () => screen.getAllByRole('button', { name: /^Reorder / }).map((b) => b.getAttribute('aria-label'));

/** The overview is a preview (12-11): EDIT opens the editor in the setlist sheet. */
const openEditor = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'EDIT: SETLIST' }));
};

describe('EventDetail setlist editing (EDIT opens the setlist sheet)', () => {
  it('members see the list without reorder controls or Add songs', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin={false} currentUserId="u-2" />);
    fireEvent.click(await screen.findByTestId('tile-setlist'));
    await waitFor(() => expect(screen.queryAllByText('O sole mio').length).toBeGreaterThan(0));
    expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /Add songs/i })).toBeNull();
  });

  it('admin reorders, sees Unsaved changes, and Save writes once and notifies once', async () => {
    const onClose = vi.fn();
    render(<EventDetail event={gig} onClose={onClose} isAdmin currentUserId="u-1" />);
    await openEditor();
    await waitFor(() => expect(order()).toEqual(['Reorder O sole mio', 'Reorder Volare']));
    expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull();

    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Volare' }), { key: 'ArrowUp' });
    expect(order()).toEqual(['Reorder Volare', 'Reorder O sole mio']);
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeTruthy();
    expect(mocks.replaceSetlistSongs).not.toHaveBeenCalled();

    // Closing the sheet keeps the changes waiting; the overview shows the new order.
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0));
    const preview = screen.getByRole('region', { name: 'Setlist preview' });
    expect(preview.textContent!.indexOf('Volare')).toBeLessThan(preview.textContent!.indexOf('O sole mio'));
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeTruthy();

    // Leaving asks first and doesn't close.
    fireEvent.click(screen.getAllByRole('button', { name: /back/i })[0]);
    expect(onClose).not.toHaveBeenCalled();
    expect(await screen.findByText('Save the setlist changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Keep editing/i }));

    // The bar's Save (the question sheet may still be leaving).
    await act(async () => {
      fireEvent.click(within(screen.getByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: /^Save$/i }));
    });
    expect(mocks.replaceSetlistSongs).toHaveBeenCalledTimes(1);
    // Only over the rows as loaded (188 checks row ids, Codex r6 B6), and
    // each song names its row, so it keeps its own singers (Codex 11-22).
    expect(mocks.replaceSetlistSongs).toHaveBeenCalledWith(
      'sl-a',
      [
        { id: 'r2', song_id: 's2', set_number: 1 },
        { id: 'r1', song_id: 's1', set_number: 1 },
      ],
      { expected: { songs: [{ id: 'r1', song_id: 's1', set_number: 1 }, { id: 'r2', song_id: 's2', set_number: 1 }] } },
    );
    expect(mocks.notifySetlistSaved).toHaveBeenCalledTimes(1);
    expect(mocks.notifySetlistSaved).toHaveBeenCalledWith({
      setlistId: 'sl-a',
      eventId: 'evt-a',
      change: { moved: 1, added: 0, removed: 0 },
    });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Unsaved changes' })).toBeNull());
  });

  // 2.0: "Open Live" and "Save" were two lime buttons, one bar over the other.
  it('changes waiting for Save: one bar at the bottom, theirs; the page\'s own is back after Cancel', async () => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    render(<EventDetail event={{ ...gig, date: today, time: '23:59' }} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await waitFor(() => expect(screen.getByTestId('ed-primary-bar')).toBeTruthy());
    await openEditor();
    await waitFor(() => expect(order()).toHaveLength(2));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Volare' }), { key: 'ArrowUp' });
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0));
    expect(screen.queryByTestId('ed-primary-bar')).toBeNull();
    // Live is still one tap away, in the head.
    expect(screen.getByRole('button', { name: 'Open Live' })).toBeTruthy();
    fireEvent.click(within(screen.getByRole('region', { name: 'Unsaved changes' })).getByRole('button', { name: /^Cancel$/i }));
    await waitFor(() => expect(screen.getByTestId('ed-primary-bar')).toBeTruthy());
  });

  // Walk A2: the song removed in the sheet was still on the rehearsal's page while the bar said "Unsaved changes".
  it('a rehearsal’s page shows the draft: a song removed in the sheet is gone from it too', async () => {
    render(<EventDetail event={{ ...gig, status: 'REHEARSAL' }} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    const section = (await screen.findByTestId('rehearsal-songs')).closest('section')!;
    await waitFor(() => fireEvent.click(within(section).getByRole('button', { name: /edit/i })));
    await waitFor(() => expect(order()).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove song' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0));
    expect(screen.getByRole('region', { name: 'Unsaved changes' })).toBeTruthy();
    expect(screen.getByTestId('rehearsal-songs').textContent).not.toContain('O sole mio');
    expect(screen.getByTestId('rehearsal-songs').textContent).toContain('Volare');
  });

  it('Cancel puts the saved order back without writing', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await openEditor();
    await waitFor(() => expect(order()).toHaveLength(2));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove song' })[0]);
    expect(order()).toEqual(['Reorder Volare']);
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(order()).toEqual(['Reorder O sole mio', 'Reorder Volare']);
    expect(mocks.replaceSetlistSongs).not.toHaveBeenCalled();
    expect(mocks.notifySetlistSaved).not.toHaveBeenCalled();
  });
});

// E3 (the walk of Dec 27): the page said 12 songs, Live opened with the 11 saved ones and nobody was told.
// Days before the gig "Live" is among the options (the head says it on the day).
const liveFromOptions = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Options' }));
  const sheet = await screen.findByRole('dialog');
  fireEvent.click(sheet.querySelector('[data-action="live"]') as HTMLElement);
};

describe('Live with setlist changes not saved', () => {
  const live = () => screen.queryByRole('dialog', { name: 'Live: Wedding Rossi' });
  const change = async () => {
    await openEditor();
    await waitFor(() => expect(order()).toHaveLength(2));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Volare' }), { key: 'ArrowUp' });
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0));
  };

  it('asks first: Save and open', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await change();
    await liveFromOptions();
    expect(live()).toBeNull();
    expect(await screen.findByText('Save the setlist changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save and open' }));
    await waitFor(() => expect(live()).not.toBeNull());
    expect(mocks.replaceSetlistSongs).toHaveBeenCalledTimes(1);
  });

  it('Open without them: Live opens, nothing is saved, the changes still wait on the page', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await change();
    await liveFromOptions();
    fireEvent.click(await screen.findByRole('button', { name: 'Open without them' }));
    await waitFor(() => expect(live()).not.toBeNull());
    expect(mocks.replaceSetlistSongs).not.toHaveBeenCalled();
    expect(screen.getByRole('region', { name: 'Unsaved changes', hidden: true })).toBeTruthy();
  });

  it('a save that fails says so, and Live is not opened on the old setlist', async () => {
    mocks.replaceSetlistSongs.mockResolvedValue({ error: null, conflict: true, previous: [] });
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await change();
    await liveFromOptions();
    fireEvent.click(await screen.findByRole('button', { name: 'Save and open' }));
    await waitFor(() => expect(screen.queryAllByText(/Someone else changed this setlist/).length).toBeGreaterThan(0));
    expect(live()).toBeNull();
  });

  it('Go live from Home, with this gig open beside it: asked too', async () => {
    const props = { event: gig, onClose: vi.fn(), isAdmin: true, currentUserId: 'u-1' };
    const { rerender } = render(<EventDetail {...props} />);
    await change();
    rerender(<EventDetail {...props} startInStage />);
    expect(await screen.findByRole('button', { name: 'Open without them' })).toBeTruthy();
    expect(live()).toBeNull();
  });

  it('nothing waiting: Live opens at once', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    await screen.findByRole('button', { name: 'Options' });
    await liveFromOptions();
    await waitFor(() => expect(live()).not.toBeNull());
    expect(screen.queryByText('Save the setlist changes?')).toBeNull();
  });
});

describe('Case 248: Open in the gig’s "not ready for Live" sheet', () => {
  const openFirst = async () => {
    fireEvent.click((await screen.findAllByTestId('setlist-live-readiness'))[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Open O sole mio' }));
  };
  beforeEach(() => localStorage.setItem('bw-live-v2', 'on'));
  afterEach(() => localStorage.removeItem('bw-live-v2'));

  it('hands the song and the step that fixes it to the app', async () => {
    const onOpenSong = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} onOpenSong={onOpenSong} isAdmin currentUserId="u-1" />);
    await openFirst();
    expect(onOpenSong).toHaveBeenCalledWith({ id: 's1', step: 'tempo' });
  });

  it('setlist changes not saved: asks first, and opens the song only once discarded', async () => {
    const onOpenSong = vi.fn();
    render(<EventDetail event={gig} onClose={vi.fn()} onOpenSong={onOpenSong} isAdmin currentUserId="u-1" />);
    await openEditor();
    await waitFor(() => expect(order()).toHaveLength(2));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Reorder Volare' }), { key: 'ArrowUp' });
    fireEvent.click(screen.getByRole('button', { name: 'Close sheet' }));
    await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Reorder / })).toHaveLength(0));
    await openFirst();
    expect(await screen.findByText('Save the setlist changes?')).toBeTruthy();
    expect(onOpenSong).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));
    await waitFor(() => expect(onOpenSong).toHaveBeenCalledTimes(1));
  });

  it('nowhere to open the song (not one of my bands): no Open button', async () => {
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="u-1" />);
    fireEvent.click((await screen.findAllByTestId('setlist-live-readiness'))[0]);
    await screen.findByRole('dialog', { name: /Ready to play/ });
    expect(screen.queryByRole('button', { name: 'Open O sole mio' })).toBeNull();
  });
});
