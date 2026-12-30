import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

// Two columns: after "Delete item" the right side stays on the deleted one. The next item never takes its
// place, with its own "Delete item" where the finger is.
const two = vi.hoisted(() => ({ on: true }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => ({ ...real.useRailLayout(), wide: two.on, rail: false, twoPane: two.on, navDock: 'left' as const }) };
});
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const svc = vi.hoisted(() => ({
  deleteInventoryItem: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  kits: { kits: [] as unknown[], links: [] as unknown[], uses: [] as unknown[] },
  gigs: [] as unknown[] | null,
}));
const amp = {
  id: 'inv-1', band_id: 'band-1', name: 'Fender Twin amp', category: 'Amps', quantity: 1, status: 'available',
  owner_id: null, created_at: '2026-11-01T10:00:00Z',
};
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: vi.fn(async () => ({ data: [amp, { ...amp, id: 'inv-2', name: 'Pearl snare' }], error: null })),
  deleteInventoryItem: svc.deleteInventoryItem,
}));
// The Next gig tab (2.0) reads the gig's kits and what is packed.
vi.mock('@/lib/services/gearPacked', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/gearPacked')>()),
  loadGigPacked: vi.fn(async () => ({ data: { may: false, rows: [] }, error: null })),
}));
vi.mock('@/lib/services/gearKits', () => ({
  loadGigKits: vi.fn(async () => ({ data: { uses: [], kits: [], links: [], inventory: [] }, error: null })),
  listBandKits: vi.fn(async () => ({ data: svc.kits, error: null })),
  listKitGigs: vi.fn(async () => (svc.gigs ? { data: svc.gigs, error: null } : { data: null, error: new Error('offline') })),
  createKit: vi.fn(), deleteKit: vi.fn(), updateKit: vi.fn(), addKitToGig: vi.fn(), removeKitFromGig: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InventoryView } from '../InventoryView';
import { listInventory } from '@/lib/services/inventory';
import { LIVE_REFUSED_EVENT } from '@/lib/liveOutbox';
import { deviceAccount } from '@/lib/deviceAccount';
import { flushDeletes, pendingDeletes, resetDeferredDeletes, undoDelete } from '@/lib/deferredDelete';

beforeEach(() => {
  two.on = true;
  resetDeferredDeletes();
  svc.deleteInventoryItem.mockClear();
  svc.kits = { kits: [], links: [], uses: [] };
  svc.gigs = [];
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
});

const shown = () => screen.getByRole('region', { name: /Fender Twin amp|Pearl snare/ });
const open = async () => {
  render(<InventoryView onBack={() => {}} bandId="band-1" />);
  fireEvent.click(await screen.findByRole('tab', { name: /^items/i }));
  await screen.findByRole('region', { name: 'Fender Twin amp' });
};

describe('Gear on two columns · deleting the item beside the list', () => {
  it('stays on the deleted one, with Undo and nothing else to press', async () => {
    await open();
    fireEvent.click(within(shown()).getByRole('button', { name: 'Delete item' }));
    await waitFor(() => expect(shown()).toHaveTextContent('Fender Twin amp deleted'));
    expect(screen.queryByRole('button', { name: 'Delete item' })).toBeNull();
    expect(within(shown()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Undo']);
    expect(pendingDeletes().map((p) => p.key)).toEqual(['gear:inv-1']);
  });

  it('Undo brings it back beside the list; another row takes its place when picked', async () => {
    await open();
    fireEvent.click(within(shown()).getByRole('button', { name: 'Delete item' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await screen.findByRole('region', { name: 'Fender Twin amp' });
    await waitFor(() => expect(within(shown()).getByRole('button', { name: 'Delete item' })).toBeTruthy());
    expect(pendingDeletes()).toEqual([]);
    fireEvent.click(within(shown()).getByRole('button', { name: 'Delete item' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Pearl snare' }));
    await screen.findByRole('region', { name: 'Pearl snare' });
    expect(screen.queryByText('Fender Twin amp deleted')).toBeNull();
  });

  const del = () => fireEvent.click(within(shown()).getByRole('button', { name: 'Delete item' }));
  const undo = async () => act(async () => void undoDelete('gear:inv-1'));

  it('offers no Undo once the delete is final', async () => {
    await open();
    del();
    await screen.findByRole('button', { name: 'Undo' });
    await act(async () => void (await flushDeletes()));
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(shown()).toHaveTextContent('Fender Twin amp deleted');
  });

  it('failing, it shows the item again, not "deleted"', async () => {
    svc.deleteInventoryItem.mockResolvedValueOnce({ error: new Error('refused') });
    await open();
    del();
    await act(async () => void (await flushDeletes()));
    await waitFor(() => expect(within(shown()).getByRole('button', { name: 'Delete item' })).toBeTruthy());
    expect(screen.queryByText('Fender Twin amp deleted')).toBeNull();
  });

  it('Undo from the toast on another tab only puts the row back', async () => {
    await open();
    del();
    fireEvent.click(screen.getByRole('tab', { name: /^kits/i }));
    // (The pane that was closed has finished leaving.)
    await waitFor(() => expect(screen.queryByDisplayValue('Fender Twin amp')).toBeNull());
    await undo();
    expect(screen.queryByDisplayValue('Fender Twin amp')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: /^items/i }));
    expect(screen.queryByText('Fender Twin amp deleted')).toBeNull();
    expect(await screen.findByRole('button', { name: 'Edit Fender Twin amp' })).toBeTruthy();
  });

  it('a delete failing after the device turned upright opens nothing', async () => {
    svc.deleteInventoryItem.mockResolvedValueOnce({ error: new Error('refused') });
    const view = render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /^items/i }));
    await screen.findByRole('region', { name: 'Fender Twin amp' });
    del();
    two.on = false;
    view.rerender(<InventoryView onBack={() => {}} bandId="band-1" />);
    await act(async () => void (await flushDeletes()));
    expect(await screen.findByRole('button', { name: 'Edit Fender Twin amp' })).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByDisplayValue('Fender Twin amp')).toBeNull();
  });

  it('another band does not inherit the deleted page', async () => {
    const view = render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /^items/i }));
    await screen.findByRole('region', { name: 'Fender Twin amp' });
    del();
    view.rerender(<InventoryView onBack={() => {}} bandId="band-2" />);
    await waitFor(() => expect(screen.queryByText('Fender Twin amp deleted')).toBeNull());
  });

  it('refused later and read again: no "deleted" beside an item that is back', async () => {
    await open();
    del();
    await act(async () => void (await flushDeletes()));
    expect(await screen.findByText('Fender Twin amp deleted')).toBeTruthy();
    await act(async () => {
      window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { kind: 'delete', userId: deviceAccount() } }));
      await new Promise((r) => setTimeout(r, 5));
    });
    await screen.findByRole('button', { name: 'Edit Fender Twin amp' });
    await waitFor(() => expect(screen.queryByText('Fender Twin amp deleted')).toBeNull());
  });

  it('a delete failing after a band switch never adds the item to the other band', async () => {
    let answer: (v: { error: Error }) => void = () => {};
    svc.deleteInventoryItem.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const view = render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /^items/i }));
    await screen.findByRole('region', { name: 'Fender Twin amp' });
    del();
    const sent = flushDeletes();
    vi.mocked(listInventory).mockResolvedValueOnce({ data: [{ ...amp, id: 'inv-9', band_id: 'band-2', name: 'Other band bass' }], error: null } as never);
    view.rerender(<InventoryView onBack={() => {}} bandId="band-2" />);
    await screen.findByRole('button', { name: 'Edit Other band bass' });
    await act(async () => { answer({ error: new Error('refused') }); await sent; });
    expect(screen.queryByText('Fender Twin amp')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Fender Twin amp' })).toBeNull();
  });
});
