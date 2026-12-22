/**
 * Packing a gig's kit (owner, Dec 22; migration 310): whoever is on the gig ticks the items while
 * loading. What needs a look comes first, a tick with no signal waits on the phone, everyone sees
 * the same ticks, and who may not tick reads the kit as before.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within, act } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const live = vi.hoisted(() => ({ change: null as null | (() => void) }));
vi.mock('@/lib/supabase', () => {
  const channel = { on: (_e: string, _f: unknown, cb: () => void) => ((live.change = cb), channel), subscribe: () => channel };
  return { supabase: { channel: () => channel, removeChannel: vi.fn() }, isDemoMode: false };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<typeof import('@/lib/appToast')>()), showAppToast: toast }));
const packed = vi.hoisted(() => ({ load: vi.fn(), pack: vi.fn() }));
vi.mock('@/lib/services/gearPacked', () => ({ NOBODY_PACKS: { may: false, rows: [] }, loadGigPacked: packed.load, packGear: packed.pack }));
const queue = vi.hoisted(() => ({ items: [] as { type: string; payload: unknown }[], heard: new Set<() => void>() }));
vi.mock('@/lib/offline/syncQueue', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/syncQueue')>()),
  getPendingMutations: vi.fn(async () => queue.items),
  subscribeToSyncQueue: (cb: () => void) => (queue.heard.add(cb), cb(), () => queue.heard.delete(cb)),
  removeQueuedMutations: vi.fn(async (pick: (m: unknown) => boolean) => {
    queue.items = queue.items.filter((m) => !pick(m));
  }),
  enqueueMutation: vi.fn(async (type: string, payload: unknown) => {
    queue.items = [...queue.items, { type, payload }];
    queue.heard.forEach((cb) => cb());
  }),
}));
const kit = { id: 'k1', band_id: 'b1', name: 'Club kit', created_at: '2026-11-01T00:00:00Z' };
const item = (n: number, name: string, status = 'available') => ({ id: `i${n}`, band_id: 'b1', name, category: 'Other', quantity: 1, status, location: 'Van', created_at: kit.created_at });
const gear = vi.hoisted(() => ({ load: null as null | (() => Promise<unknown>) }));
const items = [item(1, 'SM58'), item(2, 'DI box'), item(3, 'Ampeg', 'maintenance')];
vi.mock('@/lib/services/gearKits', () => ({
  loadGigKits: vi.fn(async () => gear.load ? gear.load() : ({
    data: { kits: [kit], links: items.map((i, position) => ({ kit_id: 'k1', inventory_id: i.id, position })), uses: [{ kit_id: 'k1', event_id: 'e1' }], inventory: items },
    error: null,
  })),
  createKit: vi.fn(), updateKit: vi.fn(), addKitToGig: vi.fn(), removeKitFromGig: vi.fn(),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { GigKitSection } from '../GigKitSection';
import { addKitToGig, createKit, updateKit } from '@/lib/services/gearKits';

const row = (n: number, by = 'jonah', isPacked = true) => ({ inventory_id: `i${n}`, packed: isPacked, changed_by: by, by_name: by === 'me' ? 'Alex Rivera' : 'Jonah Weiss', changed_at: new Date().toISOString() });
const online = (on: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  localStorage.clear();
  gear.load = null;
  toast.mockReset();
  queue.items = [];
  queue.heard.clear();
  packed.load.mockReset().mockResolvedValue({ data: { may: true, rows: [] }, error: null });
  packed.pack.mockReset().mockImplementation(async (tick: { itemId: string; packed: boolean }) => ({ data: { ...row(1, 'me', tick.packed), inventory_id: tick.itemId }, error: null }));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const show = async () => {
  render(<GigKitSection eventId="e1" bandId="b1" canEdit={false} />);
  await screen.findAllByRole('checkbox');
};
const names = () => screen.getAllByRole('checkbox').map((b) => b.querySelector('.bw-body-md')!.textContent);
const box = (name: string) => screen.getByRole('checkbox', { name: new RegExp(`^${name}`) });

describe('packing a gig’s kit', () => {
  it('first what needs a look, then what is left, then what is packed, with who ticked it', async () => {
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1)] }, error: null });
    await show();
    expect(names()).toEqual(['Ampeg', 'DI box', 'SM58']);
    expect(box('SM58')).toHaveAttribute('aria-checked', 'true');
    expect(box('SM58')).toHaveTextContent(/Packed · Jonah Weiss · /);
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 packed');
  });

  it('a tick shows at once and is sent; the row stays under the thumb', async () => {
    await show();
    fireEvent.click(box('SM58'));
    expect(box('SM58')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('1 of 3 packed');
    await waitFor(() => expect(packed.pack).toHaveBeenCalledWith(expect.objectContaining({ gigId: 'e1', itemId: 'i1', packed: true })));
    expect(names()).toEqual(['Ampeg', 'SM58', 'DI box']);
    expect(box('SM58')).toHaveTextContent('Packed · You · ');
  });

  it('something in repair is packed anyway, and all packed is said in words', async () => {
    await show();
    fireEvent.click(box('Ampeg'));
    expect(box('Ampeg')).toHaveTextContent('Packed anyway');
    expect(box('Ampeg')).toHaveTextContent('In repair');
    fireEvent.click(box('SM58'));
    fireEvent.click(box('DI box'));
    expect(screen.getByRole('status')).toHaveTextContent('All 3 packed');
  });

  it('ticked and unticked quickly: the last tap is the one that counts', async () => {
    let answer!: (v: unknown) => void;
    packed.pack.mockImplementationOnce(() => new Promise((r) => (answer = r)));
    await show();
    fireEvent.click(box('SM58'));
    fireEvent.click(box('SM58'));
    expect(box('SM58')).toHaveAttribute('aria-checked', 'false');
    await act(async () => answer({ data: row(1, 'me'), error: null }));
    await waitFor(() => expect(packed.pack).toHaveBeenCalledTimes(2));
    expect(packed.pack.mock.calls[1][0]).toMatchObject({ packed: false });
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'false'));
  });

  it('no signal: the tick stays, waits on the phone, and goes when it is sent', async () => {
    await show();
    online(false);
    fireEvent.click(box('SM58'));
    await waitFor(() => expect(box('SM58')).toHaveTextContent('Waiting for signal'));
    expect(packed.pack).not.toHaveBeenCalled();
    expect(queue.items).toHaveLength(1);
    // The queue sent it: the server's row takes its place, never unticked in between.
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1, 'me')] }, error: null });
    queue.items = [];
    await act(async () => queue.heard.forEach((cb) => cb()));
    await waitFor(() => expect(box('SM58')).not.toHaveTextContent('Waiting for signal'));
    expect(box('SM58')).toHaveAttribute('aria-checked', 'true');
  });

  it('off the gig meanwhile: the tick goes back and says why', async () => {
    packed.pack.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'not on the lineup' } });
    await show();
    fireEvent.click(box('SM58'));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Not saved: you’re no longer on this gig.', 'error'));
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'false'));
    expect(queue.items).toHaveLength(0);
  });

  it('somebody else ticks: it shows here too, and no row moves', async () => {
    await show();
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1)] }, error: null });
    act(() => live.change!());
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'true'));
    expect(names()).toEqual(['Ampeg', 'SM58', 'DI box']);
  });

  it('back with a signal: what the others ticked meanwhile shows', async () => {
    await show();
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1)] }, error: null });
    act(() => void window.dispatchEvent(new Event('online')));
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'true'));
  });

  it('a read that fails leaves the ticks as they are on screen', async () => {
    await show();
    fireEvent.click(box('SM58'));
    await waitFor(() => expect(packed.pack).toHaveBeenCalled());
    packed.load.mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') });
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(box('SM58')).toHaveAttribute('aria-checked', 'true');
  });

  it('a weak signal: the kit and the ticks as last seen, while the server is asked', async () => {
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1)] }, error: null });
    await show();
    cleanup();
    gear.load = () => new Promise(() => undefined);
    packed.load.mockReturnValue(new Promise(() => undefined));
    await show();
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'true'));
  });

  it('a read asked before a tick, answered after it, never takes the tick away', async () => {
    await show();
    let old!: (v: unknown) => void;
    packed.load.mockImplementationOnce(() => new Promise((r) => (old = r)));
    act(() => void window.dispatchEvent(new Event('online')));
    // From here on the server has it.
    packed.load.mockResolvedValue({ data: { may: true, rows: [row(1, 'me')] }, error: null });
    fireEvent.click(box('SM58'));
    await waitFor(() => expect(packed.pack).toHaveBeenCalled());
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    await act(async () => old({ data: { may: true, rows: [] }, error: null }));
    expect(box('SM58')).toHaveAttribute('aria-checked', 'true');
  });

  it('the kit: an older read never covers a newer one, or a kit just picked, which the phone keeps too', async () => {
    const answers: ((v: unknown) => void)[] = [];
    const kits = (name: string, uses: unknown[] = []) => ({ data: { kits: [{ ...kit, name }], links: items.map((i, position) => ({ kit_id: 'k1', inventory_id: i.id, position })), uses, inventory: items }, error: null });
    gear.load = async () => kits('Club kit');
    render(<GigKitSection eventId="e1" bandId="b1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: /^PICK A KIT/ }));
    gear.load = () => new Promise((r) => answers.push(r));
    act(() => void window.dispatchEvent(new Event('online')));
    vi.mocked(addKitToGig).mockResolvedValue({ error: null });
    fireEvent.click(within(await screen.findByRole('dialog', { name: /Kit for this gig/ })).getByRole('checkbox', { name: /Club kit/ }));
    await screen.findByText('SM58');
    await act(async () => answers[0](kits('Before')));
    expect(screen.getByText('SM58')).toBeTruthy();
    expect(screen.queryByText('Before')).toBeNull();
    // Opened again with no answer: as it was left.
    cleanup();
    await show();
    expect(box('SM58')).toBeTruthy();
  });

  it('a kit being made: a reload that finds it never closes the sheet with what went wrong', async () => {
    const none = { kits: [], links: [], uses: [], inventory: items };
    gear.load = async () => ({ data: none, error: null });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a gear kit' }));
    fireEvent.change(await screen.findByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    vi.mocked(createKit).mockResolvedValue({ data: kit as never, error: null });
    vi.mocked(addKitToGig).mockResolvedValue({ error: new TypeError('Failed to fetch') as never });
    fireEvent.click(screen.getByRole('button', { name: 'Create kit' }));
    await screen.findByRole('alert');
    gear.load = async () => ({ data: { ...none, kits: [kit] }, error: null });
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((r) => setTimeout(r, 400));
    });
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    vi.mocked(addKitToGig).mockResolvedValue({ error: null });
    fireEvent.click(within(within(sheet).getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /New kit/ })).toBeNull());
    expect(createKit).toHaveBeenCalledOnce();
  });

  it('a kit half made is gone on with, never made twice, and takes what was added since', async () => {
    vi.mocked(createKit).mockReset();
    const none = { kits: [], links: [], uses: [], inventory: items };
    gear.load = async () => ({ data: none, error: null });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a gear kit' }));
    const sheet = await screen.findByRole('dialog', { name: /New kit/ });
    const create = async () => {
      fireEvent.click(within(sheet).getByRole('button', { name: 'Create kit' }));
      await act(async () => new Promise((r) => setTimeout(r, 30)));
    };
    fireEvent.change(within(sheet).getByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /SM58/ }));
    // Made; its items got no answer, and are there.
    vi.mocked(createKit).mockResolvedValue({ data: kit as never, error: new TypeError('Failed to fetch') });
    await create();
    gear.load = async () => ({ data: { ...none, kits: [kit], links: [{ kit_id: 'k1', inventory_id: 'i1', position: 0 }] }, error: null });
    vi.mocked(updateKit).mockResolvedValue({ data: kit as never, error: null });
    vi.mocked(addKitToGig).mockResolvedValue({ error: new TypeError('Failed to fetch') as never });
    await create();
    expect(updateKit).toHaveBeenLastCalledWith(kit, 'Club kit', '', ['i1'], ['i1']);
    // Not on the gig yet, and one more goes in.
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /DI box/ }));
    vi.mocked(addKitToGig).mockResolvedValue({ error: null });
    await create();
    expect(updateKit).toHaveBeenLastCalledWith(kit, 'Club kit', '', ['i1'], ['i1', 'i2']);
    expect(createKit).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /New kit/ })).toBeNull());
  });

  it('each tap counts past the one before, also past what the server shows', async () => {
    const far = Date.now() + 3_600_000;
    packed.load.mockResolvedValue({ data: { may: true, rows: [{ ...row(1, 'me'), tap: far }] }, error: null });
    await show();
    await waitFor(() => expect(box('SM58')).toHaveAttribute('aria-checked', 'true'));
    fireEvent.click(box('SM58'));
    fireEvent.click(box('SM58'));
    await waitFor(() => expect(packed.pack).toHaveBeenCalledTimes(2));
    expect(packed.pack.mock.calls.map((c) => c[0].tap)).toEqual([far + 1, far + 2]);
  });

  it('who may not tick reads the kit, with nothing to tap', async () => {
    packed.load.mockResolvedValue({ data: { may: false, rows: [] }, error: null });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit={false} />);
    const section = await screen.findByRole('region', { name: 'Gear kit' });
    expect(within(section).getByText('Ampeg')).toBeTruthy();
    expect(within(section).queryByRole('checkbox')).toBeNull();
    expect(within(section).queryByText(/packed/i)).toBeNull();
  });
});
