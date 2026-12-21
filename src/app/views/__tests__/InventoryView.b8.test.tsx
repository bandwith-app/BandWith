import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

/**
 * Block 8 (12-20 feedback), Gear & inventory:
 * 265 · an item added while a filter hides it: the filter clears, the new
 *       item is selected, "… added"; the add sheet starts on the filter's category.
 * 266 · members open a band item read-only: where it is (whole) and its notes.
 * 268 · deleting a kit lists the gigs that use it first, Delete / Keep, then Undo.
 * 264 · New kit with an empty gear list: Add items opens the add sheet.
 */

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
const auth = vi.hoisted(() => ({ id: 'me' }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: auth.id } }),
  useOptionalAuth: () => ({ user: { id: auth.id } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const svc = vi.hoisted(() => ({
  items: [] as unknown[],
  createInventoryItem: vi.fn(),
  deleteKit: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  kits: { kits: [] as unknown[], links: [] as unknown[], uses: [] as unknown[] },
  gigs: [] as unknown[] | null,
}));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: vi.fn(async () => ({ data: svc.items, error: null })),
  createInventoryItem: svc.createInventoryItem,
}));
vi.mock('@/lib/services/gearKits', () => ({
  listBandKits: vi.fn(async () => ({ data: svc.kits, error: null })),
  listKitGigs: vi.fn(async () => (svc.gigs ? { data: svc.gigs, error: null } : { data: null, error: new Error('offline') })),
  createKit: vi.fn(),
  deleteKit: svc.deleteKit,
  updateKit: vi.fn(),
  addKitToGig: vi.fn(),
  removeKitFromGig: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InventoryView } from '../InventoryView';
import { flushDeletes, pendingDeletes, resetDeferredDeletes } from '@/lib/deferredDelete';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';

const created = '2026-11-01T10:00:00Z';
const sm58 = {
  id: 'inv-1', band_id: 'band-1', name: 'Shure SM58', category: 'Microphones', quantity: 4, status: 'available', owner_id: null,
  location: 'Blackbox Studios, room 2, the grey road case under the mixing desk by the back door', notes: 'Capsule 3 crackles', created_at: created,
};
const snare = { id: 'inv-2', band_id: 'band-1', name: 'Snare', category: 'Instruments', quantity: 1, status: 'available', owner_id: null, location: 'Van', notes: null, created_at: created };

let toasts: AppToast[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent<AppToast>).detail);

beforeEach(() => {
  auth.id = 'me';
  resetDeferredDeletes();
  svc.items = [sm58, snare];
  svc.kits = { kits: [], links: [], uses: [] };
  svc.gigs = [];
  svc.deleteKit.mockClear();
  svc.createInventoryItem.mockReset();
  toasts = [];
  window.addEventListener(APP_TOAST_EVENT, onToast);
});
afterEach(() => {
  cleanup();
  resetDeferredDeletes();
  window.removeEventListener(APP_TOAST_EVENT, onToast);
});

const filters = () => within(screen.getAllByRole('group', { name: 'Category' })[0]);
const filter = (name: string) => filters().getByRole('button', { name: new RegExp(`^${name}`) });

// Whole-screen renders with role queries: slow on a busy runner.
describe('265 · the item just added is seen, whatever the filter', { timeout: 30_000 }, () => {
  it('the add sheet starts on the filter’s category', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Shure SM58');
    fireEvent.click(filter('Microphones'));
    fireEvent.click(screen.getByRole('button', { name: 'Add equipment' }));
    const sheet = await screen.findByRole('dialog', { name: /Add equipment/ });
    expect(within(sheet).getByRole('button', { name: 'Microphones' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('added while the filter hides it: the filter clears, the item is shown and selected, and the app says so', async () => {
    const cable = { id: 'inv-9', band_id: 'band-1', name: 'XLR cable', category: 'Cables', quantity: 1, status: 'available', owner_id: null, location: '', notes: '', created_at: created, private_loaded: true };
    svc.createInventoryItem.mockResolvedValue({ data: cable, error: null });
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Shure SM58');
    fireEvent.click(filter('Instruments'));
    expect(screen.queryByText('Shure SM58')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add equipment' }));
    const sheet = await screen.findByRole('dialog', { name: /Add equipment/ });
    fireEvent.change(within(sheet).getByPlaceholderText('e.g. Vocal mic, drum kit, DI box'), { target: { value: 'XLR cable' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cables' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save item' }));
    await waitFor(() => expect(svc.createInventoryItem).toHaveBeenCalled());
    await waitFor(() => expect(filter('All')).toHaveAttribute('aria-pressed', 'true'));
    const row = (await screen.findByText('XLR cable')).closest('li')!;
    expect(row).toHaveAttribute('data-just-added', 'true');
    expect(screen.getByText('Shure SM58')).toBeTruthy();
    expect(toasts.map((t) => t.message)).toContain('XLR cable added');
  });
});

describe('266 · members open the band’s gear read-only', { timeout: 30_000 }, () => {
  it('tapping a band item opens where it is (whole) and its notes, nothing to edit', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" canEdit={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Shure SM58' }));
    const sheet = await screen.findByRole('dialog', { name: /Shure SM58/ });
    expect(sheet).toHaveTextContent('Where');
    expect(sheet).toHaveTextContent(sm58.location);
    expect(sheet).toHaveTextContent('Capsule 3 crackles');
    expect(sheet).toHaveTextContent('Band gear: only the admins can change it.');
    expect(within(sheet).queryByRole('textbox')).toBeNull();
    expect(within(sheet).queryByRole('button', { name: /Save|Delete/ })).toBeNull();
  });
});

describe('268 · deleting a kit names the gigs that use it first', { timeout: 30_000 }, () => {
  const kit = { id: 'k1', band_id: 'band-1', name: 'Club kit', notes: null, created_at: created };
  const openKitEditor = async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /Kits/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Club kit/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const editor = await screen.findByRole('dialog', { name: /Edit kit/ });
    fireEvent.click(within(editor).getByRole('button', { name: 'Delete kit' }));
  };

  beforeEach(() => {
    svc.kits = { kits: [kit], links: [{ kit_id: 'k1', inventory_id: 'inv-1', position: 0 }], uses: [{ event_id: 'g1', kit_id: 'k1' }, { event_id: 'g2', kit_id: 'k1' }] };
    svc.gigs = [
      { id: 'g1', title: 'Rooftop Session', date: '2026-12-26' },
      { id: 'g2', title: 'Club night', date: '2027-01-15' },
      { id: 'g3', title: 'Hudson Valley Wedding', date: '2027-02-06' },
    ];
  });

  it('lists the gigs with their dates; Keep keeps the kit', async () => {
    await openKitEditor();
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Club kit?' });
    expect(ask).toHaveTextContent('Rooftop Session');
    expect(ask).toHaveTextContent('Club night');
    expect(ask).not.toHaveTextContent('Hudson Valley Wedding');
    expect(ask).toHaveTextContent(/Jan/);
    fireEvent.click(within(ask).getByRole('button', { name: 'Keep' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(svc.deleteKit).not.toHaveBeenCalled();
    expect(pendingDeletes()).toEqual([]);
  });

  it('Delete: the kit goes, with Undo for a while; the real delete runs after', async () => {
    await openKitEditor();
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Club kit?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(pendingDeletes().map((p) => p.key)).toEqual(['kit:k1']));
    expect(svc.deleteKit).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('button', { name: /Club kit/ })).toBeNull());
    await act(() => flushDeletes());
    expect(svc.deleteKit).toHaveBeenCalledWith('k1');
  });

  it('a kit no gig uses: no question, Undo', async () => {
    svc.kits = { ...svc.kits, uses: [] };
    await openKitEditor();
    await waitFor(() => expect(pendingDeletes().map((p) => p.key)).toEqual(['kit:k1']));
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('264 · New kit with an empty gear list, in Gear', { timeout: 30_000 }, () => {
  it('Add items closes the kit and opens Add equipment', async () => {
    svc.items = [];
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /Kits/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'New kit' }));
    const editor = await screen.findByRole('dialog', { name: /New kit/ });
    fireEvent.click(within(editor).getByRole('button', { name: 'Add items' }));
    expect(await screen.findByRole('dialog', { name: /Add equipment/ })).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /New kit/ })).toBeNull());
  });
});
