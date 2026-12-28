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
  otherGigs: [{ id: 'evt-a' }, { id: 'evt-b' }],
}));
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
          const data = update ? [{ id: 'evt-a' }] : table === 'events' && cols === 'id' && by ? h.otherGigs : by ? rows : null;
          const p = Promise.resolve({ data, error: null });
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
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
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

describe('zz review', { timeout: 30000 }, () => {
  const names = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent).join(' | ');
  it('an answer about a key (any row, any setlist) keeps the edits waiting for Save', async () => {
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await screen.findByRole('button', { name: 'Remove setlist' });
    const rm = screen.queryAllByRole('button', { name: 'Remove song' })[0];
    if (!rm) throw new Error(names());
    fireEvent.click(rm);
    await waitFor(() => expect(screen.getByRole('button', { name: /^Save/ })).toBeTruthy());
    const { act } = await import('@testing-library/react');
    act(() => void window.dispatchEvent(new CustomEvent('bw:set-key', { detail: { rowId: 'another-row', key: 'C' } })));
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeTruthy();
    expect(screen.queryByText('Empire State')).toBeNull();
  });
  it('Edit in the sheet with nothing changed has a way back to reading', async () => {
    await open(true);
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    await screen.findByRole('button', { name: 'Remove setlist' });
    expect(screen.queryByRole('button', { name: 'Done' }), names()).toBeTruthy();
  });
});
