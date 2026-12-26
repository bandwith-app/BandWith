import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

// U2.5 · Undo instead of "Are you sure?" for gear: the item leaves at once,
// the real delete waits 10 s (or the screen closing), Undo or a failed
// delete puts it back.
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
  listInventory: vi.fn(async () => ({ data: [amp], error: null })),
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
import { flushDeletes, pendingDeletes, resetDeferredDeletes, undoDelete } from '@/lib/deferredDelete';

beforeEach(() => {
  resetDeferredDeletes();
  svc.deleteInventoryItem.mockClear();
  svc.kits = { kits: [], links: [], uses: [] };
  svc.gigs = [];
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
});

const row = () => screen.queryByRole('button', { name: 'Edit Fender Twin amp' });

const deleteTheAmp = async () => {
  render(<InventoryView onBack={() => {}} bandId="band-1" />);
  // With a gig coming up the page opens on what goes to it (2.0): the list is its own tab.
  fireEvent.click(await screen.findByRole('tab', { name: /^items/i }));
  fireEvent.click(await screen.findByRole('button', { name: 'Edit Fender Twin amp' }));
  const sheet = await screen.findByRole('dialog');
  fireEvent.click(within(sheet).getByRole('button', { name: 'Delete item' }));
};

describe('InventoryView · Undo instead of confirm (U2.5)', () => {
  it('the item leaves at once, with no "Delete?" question and no delete yet', async () => {
    await deleteTheAmp();
    await waitFor(() => expect(row()).toBeNull());
    expect(screen.queryByRole('alertdialog', { name: /Delete Fender Twin amp\?/ })).toBeNull();
    expect(pendingDeletes().map((p) => [p.key, p.label])).toEqual([['gear:inv-1', 'Fender Twin amp']]);
    expect(svc.deleteInventoryItem).not.toHaveBeenCalled();
  });

  it('Undo puts it back and nothing is deleted', async () => {
    await deleteTheAmp();
    await waitFor(() => expect(row()).toBeNull());
    act(() => {
      undoDelete('gear:inv-1');
    });
    expect(row()).not.toBeNull();
    await act(() => flushDeletes());
    expect(svc.deleteInventoryItem).not.toHaveBeenCalled();
  });

  it('closing the screen runs the delete now', async () => {
    await deleteTheAmp();
    await waitFor(() => expect(row()).toBeNull());
    cleanup();
    await waitFor(() => expect(svc.deleteInventoryItem).toHaveBeenCalledWith('inv-1'));
  });

  it('a delete that fails brings the item back', async () => {
    svc.deleteInventoryItem.mockResolvedValueOnce({ error: new Error('Failed to fetch') });
    await deleteTheAmp();
    await waitFor(() => expect(row()).toBeNull());
    await act(() => flushDeletes());
    await waitFor(() => expect(row()).not.toBeNull());
  });

  // Hub 11-29: the impact warning stays where an upcoming gig is affected.
  it('gear in a kit for an upcoming gig: asks first, naming the gig, and deletes on Delete', async () => {
    svc.kits = {
      kits: [{ id: 'k1', band_id: 'band-1', name: 'Backline', created_at: '2026-11-01T10:00:00Z' }],
      links: [{ kit_id: 'k1', inventory_id: 'inv-1', position: 0 }],
      uses: [{ event_id: 'g1', kit_id: 'k1' }],
    };
    svc.gigs = [{ id: 'g1', title: 'Harbor Lights', date: `${new Date().getFullYear() + 1}-12-05` }];
    await deleteTheAmp();
    const dialog = await screen.findByRole('alertdialog', { name: /Delete Fender Twin amp\?/ });
    expect(dialog.textContent).toMatch(/Harbor Lights \(Dec 5/);
    expect(pendingDeletes()).toEqual([]);
    fireEvent.click(within(dialog).getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => expect(svc.deleteInventoryItem).toHaveBeenCalledWith('inv-1'));
    await waitFor(() => expect(row()).toBeNull());
  });

  it("gear when the gigs can't be loaded: asks first", async () => {
    svc.gigs = null;
    await deleteTheAmp();
    await screen.findByRole('alertdialog', { name: /Delete Fender Twin amp\?/ });
    expect(pendingDeletes()).toEqual([]);
  });

  it('gear in a kit with no upcoming gig: undo, no question', async () => {
    svc.kits = {
      kits: [{ id: 'k1', band_id: 'band-1', name: 'Backline', created_at: '2026-11-01T10:00:00Z' }],
      links: [{ kit_id: 'k1', inventory_id: 'inv-1', position: 0 }],
      uses: [],
    };
    await deleteTheAmp();
    await waitFor(() => expect(row()).toBeNull());
    expect(pendingDeletes().map((p) => p.key)).toEqual(['gear:inv-1']);
  });
});
