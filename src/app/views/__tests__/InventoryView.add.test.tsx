/**
 * Add gear in one field (owner, Dec 22: "it takes too long"): Enter adds and the field is ready
 * for the next one, a pasted list is one item per line, how a quantity was read shows and can be
 * put back in one tap, Undo takes back what was just added, and nothing typed is lost.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<typeof import('@/lib/appToast')>()), showAppToast: toast }));

type Input = { id: string; name: string; quantity: number; category: string; status: string; location?: string; ownerId?: string | null };
const svc = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: svc.list,
  createInventoryItems: svc.create,
  deleteInventoryItem: svc.remove,
}));
vi.mock('@/lib/services/gearKits', () => ({
  listBandKits: vi.fn(async () => ({ data: { kits: [], links: [], uses: [] }, error: null })),
  listKitGigs: vi.fn(async () => ({ data: [], error: null })),
  createKit: vi.fn(), deleteKit: vi.fn(), updateKit: vi.fn(), addKitToGig: vi.fn(), removeKitFromGig: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InventoryView } from '../InventoryView';

const snare = { id: 'inv-2', band_id: 'band-1', name: 'Snare', category: 'Instruments', quantity: 1, status: 'available', location: 'Van', owner_id: null, created_at: '2026-11-01T10:00:00Z' };
const asRow = ({ ownerId, ...i }: Input) => ({ ...i, band_id: 'band-1', owner_id: ownerId ?? null, created_at: '2026-12-01T10:00:00Z', private_loaded: true });

beforeEach(() => {
  toast.mockReset();
  svc.list.mockReset().mockResolvedValue({ data: [snare], error: null });
  svc.create.mockReset().mockImplementation(async (_band: string, inputs: Input[]) => ({ data: inputs.map(asRow), error: null }));
  svc.remove.mockReset().mockResolvedValue({ error: null });
});
afterEach(cleanup);

const openAdd = async (canEdit = true) => {
  render(<InventoryView onBack={() => {}} bandId="band-1" canEdit={canEdit} />);
  await screen.findByText('Snare');
  fireEvent.click(screen.getByRole('button', { name: canEdit ? 'Add gear' : 'Add my gear' }));
  const sheet = await screen.findByRole('dialog', { name: /Add (my )?gear/ });
  return { sheet, field: within(sheet).getByLabelText('What is it?') as HTMLInputElement };
};
const type = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const enter = (field: HTMLElement) => fireEvent.keyDown(field, { key: 'Enter' });
const paste = (field: HTMLElement, text: string) => fireEvent.paste(field, { clipboardData: { getData: () => text } });
const sent = (call = 0) => (svc.create.mock.calls[call][1] as Input[]).map((i) => [i.name, i.quantity, i.category]);

describe('add gear', { timeout: 30_000 }, () => {
  it('three in a row: name, Enter; the field empties and keeps the focus', async () => {
    const { sheet, field } = await openAdd();
    for (const [n, name] of ['Shure SM58 x4', 'XLR cable', 'Mic stand'].entries()) {
      type(field, name);
      enter(field);
      await within(sheet).findByText(`Added now · ${n + 1}`);
      expect(field).toHaveValue('');
      await waitFor(() => expect(field).toHaveFocus());
    }
    expect([sent(0), sent(1), sent(2)]).toEqual([[['Shure SM58', 4, 'Microphones']], [['XLR cable', 1, 'Cables']], [['Mic stand', 1, 'Stands']]]);
    expect(within(sheet).getByRole('status')).toHaveTextContent('Mic stand added. What’s next?');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Add gear/ })).toBeNull());
  });

  it('how it was read shows; Keep as typed puts it back in one tap', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'Rack x2');
    expect(within(sheet).getByRole('status')).toHaveTextContent('Read as 2 × Rack.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep as typed' }));
    expect(within(sheet).getByRole('status')).not.toHaveTextContent('Read as');
    enter(field);
    await within(sheet).findByText('Added now · 1');
    expect(sent()).toEqual([['Rack x2', 1, 'Other']]);
    // Only for that line: the next one is read again.
    type(field, 'Rack x2');
    expect(within(sheet).getByRole('status')).toHaveTextContent('Read as 2 × Rack.');
  });

  it('a choice made by hand wins over what is read', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'SM58 x4');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Decrease quantity' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Cases' }));
    type(field, 'SM58 x8');
    enter(field);
    await within(sheet).findByText('Added now · 1');
    expect(sent()).toEqual([['SM58', 3, 'Cases']]);
  });

  it('a pasted list waits to be checked: lines can be left out or kept as typed, then one write', async () => {
    const { sheet, field } = await openAdd();
    paste(field, '1. SM58 x4\n\n- XLR cable x12\n• Boss RC-5\n[ ] Old rug\n');
    expect(await within(sheet).findByRole('heading', { name: '4 items from your list' })).toHaveFocus();
    expect(svc.create).not.toHaveBeenCalled();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Leave out Old rug' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Keep “SM58 x4” as typed' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 3 items' }));
    await within(sheet).findByText('Added now · 3');
    expect(svc.create).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual([['SM58 x4', 1, 'Microphones'], ['XLR cable', 12, 'Cables'], ['Boss RC-5', 1, 'Other']]);
    expect(within(sheet).getByRole('status')).toHaveTextContent('3 items added. What’s next?');
  });

  it('one pasted line is typed as usual', async () => {
    const { field, sheet } = await openAdd();
    paste(field, 'SM58 x4\n');
    expect(within(sheet).queryByRole('heading', { name: /from your list/ })).toBeNull();
  });

  it('no signal: nothing added, what was typed stays, Try again sends the same item, not another', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') });
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent('No signal: not added yet. What you typed is still here.');
    expect(field).toHaveValue('DI box');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await within(sheet).findByText('Added now · 1');
    const [first, second] = svc.create.mock.calls.map((c) => (c[1] as Input[])[0].id);
    expect(second).toBe(first);
  });

  it('refused: the reason is the true one, with Ask an admin', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    const alert = await within(sheet).findByRole('alert');
    expect(alert).toHaveTextContent('Not saved. Only band admins can do this.');
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
  });

  it('Undo takes back the item; if that fails it is there again, and says so', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Undo DI box' }));
    await waitFor(() => expect(svc.remove).toHaveBeenCalledTimes(1));
    expect(within(sheet).getByRole('status')).toHaveTextContent('DI box removed');
    expect(within(sheet).queryByText(/Added now/)).toBeNull();
    await waitFor(() => expect(field).toHaveFocus());

    svc.remove.mockResolvedValueOnce({ error: new TypeError('Failed to fetch') });
    type(field, 'DI box');
    enter(field);
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Undo DI box' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining('Could not delete the item.'), 'error'));
    expect(within(sheet).getByRole('button', { name: 'Undo DI box' })).toBeTruthy();
  });

  it('typed and not added: leaving asks; Save adds it', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    const question = await screen.findByRole('dialog', { name: /^Save/ });
    fireEvent.click(within(question).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole('button', { name: 'Edit DI box' })).toBeTruthy();
  });

  it('added, then closed: no question', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    await within(sheet).findByText('Added now · 1');
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Add gear/ })).toBeNull());
    expect(screen.queryByRole('dialog', { name: /^Save/ })).toBeNull();
  });

  it('already there: says where, before a second one is made', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'snare');
    expect(within(sheet).getByRole('status')).toHaveTextContent('Already in your gear: ×1 · Van. Add makes a second one.');
  });

  it('a member adds their own', async () => {
    const { sheet, field } = await openAdd(false);
    type(field, 'My amp');
    enter(field);
    await within(sheet).findByText('Added now · 1');
    expect((svc.create.mock.calls[0][1] as Input[])[0].ownerId).toBe('me');
  });
});

describe('the list', { timeout: 30_000 }, () => {
  it('only what is wrong says so, one filter shows it, and the search finds a place', async () => {
    svc.list.mockResolvedValue({ data: [snare, { ...snare, id: 'inv-3', name: 'Ampeg SVT', status: 'maintenance', location: 'Repair shop' }], error: null });
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    await screen.findByText('Snare');
    expect(screen.queryByText('Available')).toBeNull();
    expect(screen.getByText('In repair')).toBeTruthy();
    const filters = screen.getByRole('group', { name: 'Category' });
    // Only what the band has: no filter with nothing in it.
    expect(within(filters).getAllByRole('button').map((b) => b.textContent)).toEqual(['All2', 'Needs a look1', 'Instruments2']);
    fireEvent.click(within(filters).getByRole('button', { name: /^Needs a look/ }));
    expect(screen.queryByText('Snare')).toBeNull();
    fireEvent.click(within(filters).getByRole('button', { name: /^All/ }));
    fireEvent.change(screen.getByLabelText('Search equipment'), { target: { value: 'van' } });
    expect(screen.getByText('Snare')).toBeTruthy();
    expect(screen.queryByText('Ampeg SVT')).toBeNull();
  });
});
