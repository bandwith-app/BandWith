import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

/**
 * Block 8 (12-20 feedback), Gear & inventory:
 * 265 · an item added while a filter hides it: the filter clears, the new
 *       item is selected, "… added"; what the name doesn't tell goes in the filter's category.
 * 266 · members open a band item read-only: where it is (whole) and its notes.
 * 268 · deleting a kit lists the gigs that use it first, Delete / Keep, then Undo.
 * 264 · New kit with an empty gear list: the first item is typed in the kit (owner, Dec 22).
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
  createInventoryItems: vi.fn(),
  deleteKit: vi.fn(async (_id: string) => ({ error: null as Error | null })),
  kits: { kits: [] as unknown[], links: [] as unknown[], uses: [] as unknown[] },
  gigs: [] as unknown[] | null,
}));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: vi.fn(async () => ({ data: svc.items, error: null })),
  createInventoryItems: svc.createInventoryItems,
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
import { kept } from '@/lib/heldWrites';
import { setDeviceAccount } from '@/lib/deviceAccount';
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
  svc.createInventoryItems.mockReset();
  svc.createInventoryItems.mockImplementation(async (_band: string, inputs: { id: string; name: string; quantity: number; category: string; location?: string; ownerId?: string | null }[]) => ({ data: inputs.map(({ ownerId, ...i }) => ({ ...i, band_id: 'band-1', owner_id: ownerId ?? null, status: 'available', created_at: '2026-12-01T10:00:00Z', private_loaded: true })), error: null }));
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
  it('what the name doesn’t tell goes in the filter’s category; what it tells wins', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Shure SM58');
    fireEvent.click(filter('Microphones'));
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    const sheet = await screen.findByRole('dialog', { name: /Add gear/ });
    const field = within(sheet).getByLabelText('What is it?');
    fireEvent.change(field, { target: { value: 'Blue Yeti' } });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    expect(within(sheet).getByRole('button', { name: 'Microphones' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(field, { target: { value: 'XLR cable' } });
    expect(within(sheet).getByRole('button', { name: 'Cables' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('added while the filter hides it: the filter clears, the item is shown and selected, and the app says so', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Shure SM58');
    fireEvent.click(filter('Instruments'));
    expect(screen.queryByText('Shure SM58')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    const sheet = await screen.findByRole('dialog', { name: /Add gear/ });
    fireEvent.change(within(sheet).getByLabelText('What is it?'), { target: { value: 'XLR cable' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add' }));
    expect(await within(sheet).findByText('XLR cable added. What’s next?')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Add gear/ })).toBeNull());
    expect(filter('All')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('li[data-just-added]')).toHaveTextContent('XLR cable');
    expect(screen.getByText('Shure SM58')).toBeTruthy();
  });
});

describe('the page’s one bar at its foot (2.0)', { timeout: 30_000 }, () => {
  it('gear and no gig coming: Add gear is in it, and no second, empty one takes its place', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Shure SM58');
    fireEvent.click(screen.getByRole('tab', { name: /Next gig/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add gear' }).closest('[data-page-action]')).not.toBeNull());
    expect(document.querySelectorAll('[data-page-action]')).toHaveLength(1);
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
      { id: 'g1', title: 'Rooftop Session', date: '2030-01-08' },
      { id: 'g2', title: 'Club night', date: '2030-01-15' },
      { id: 'g3', title: 'Hudson Valley Wedding', date: '2030-02-06' },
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
    setDeviceAccount('me');
    await openKitEditor();
    const ask = await screen.findByRole('alertdialog', { name: 'Delete Club kit?' });
    fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(pendingDeletes().map((p) => p.key)).toEqual(['kit:k1']));
    expect(svc.deleteKit).not.toHaveBeenCalled();
    // What had it, for the day it is sent later (review of Dec 26).
    expect(kept('delete')).toEqual([expect.objectContaining({ what: 'kit', ids: ['k1'], uses: { by: expect.arrayContaining([expect.stringMatching(/^gig:/)]), inside: expect.any(String) } })]);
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
  it('the first item is typed in the kit: it goes in the gear and in the kit, which stays open', async () => {
    svc.items = [];
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('tab', { name: /Kits/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'New kit' }));
    const editor = await screen.findByRole('dialog', { name: /New kit/ });
    fireEvent.change(within(editor).getByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    const field = within(editor).getByLabelText('Find or add gear');
    fireEvent.change(field, { target: { value: 'Shure SM58 x4' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    const item = await within(editor).findByRole('checkbox', { name: /Shure SM58 ?×4/ });
    expect(item).toHaveAttribute('aria-checked', 'true');
    expect(field).toHaveValue('');
    expect((within(editor).getByLabelText(/Kit name/) as HTMLInputElement).value).toBe('Club kit');
  });
});
