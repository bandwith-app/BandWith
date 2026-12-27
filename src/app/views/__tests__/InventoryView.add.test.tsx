/**
 * Add gear in one field (owner, Dec 22: "it takes too long"): Enter adds and the field is ready
 * for the next one, a pasted list is one item per line, how a quantity was read shows and can be
 * put back in one tap, Undo takes back what was just added, and nothing typed is lost.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn(async () => ({ data: [], error: null })) }, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }), useOptionalAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<typeof import('@/lib/appToast')>()), showAppToast: toast }));

type Input = { id: string; name: string; quantity: number; category: string; status: string; location?: string; ownerId?: string | null };
const svc = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn(), removeAll: vi.fn(), update: vi.fn(), kit: vi.fn(), gigs: vi.fn() }));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: svc.list,
  createInventoryItems: svc.create,
  updateInventoryItem: svc.update,
  deleteInventoryItem: svc.remove,
  deleteInventoryItems: svc.removeAll,
}));
vi.mock('@/lib/services/gearKits', () => ({
  listBandKits: vi.fn(async () => ({ data: { kits: [], links: [], uses: [] }, error: null })),
  listKitGigs: svc.gigs,
  loadGigKits: vi.fn(async () => ({ data: { kits: [], links: [], uses: [], inventory: [] }, error: null })),
  createKit: svc.kit, deleteKit: vi.fn(), updateKit: vi.fn(), addKitToGig: vi.fn(), removeKitFromGig: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const shell = vi.hoisted(() => ({ rail: false }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => {
  const real = await orig<typeof import('@/app/components/bw/HubLayout')>();
  return { ...real, useHubShell: () => (shell.rail ? 'rail' : null) };
});

import { InventoryView } from '../InventoryView';
import { installKeyboardDismissOnTouch } from '@/lib/keyboardDismiss';

const snare = { id: 'inv-2', band_id: 'band-1', name: 'Snare', category: 'Instruments', quantity: 1, status: 'available', location: 'Van', owner_id: null, created_at: '2026-11-01T10:00:00Z' };
const asRow = ({ ownerId, ...i }: Input) => ({ ...i, band_id: 'band-1', owner_id: ownerId ?? null, created_at: '2026-12-01T10:00:00Z', private_loaded: true });

beforeEach(() => {
  shell.rail = false;
  toast.mockReset();
  svc.list.mockReset().mockResolvedValue({ data: [snare], error: null });
  svc.create.mockReset().mockImplementation(async (_band: string, inputs: Input[]) => ({ data: inputs.map(asRow), error: null }));
  svc.remove.mockReset().mockResolvedValue({ error: null });
  svc.removeAll.mockReset().mockResolvedValue({ error: null });
  svc.update.mockReset();
  svc.kit.mockReset();
  svc.gigs.mockReset().mockResolvedValue({ data: [], error: null });
});
afterEach(cleanup);

const openAdd = async (canEdit = true) => {
  render(<InventoryView onBack={() => {}} bandId="band-1" canEdit={canEdit} />);
  await screen.findByText('Snare');
  fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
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

  it('typed while the one before is still being saved: nothing is lost, one goes after the other', async () => {
    const answers: (() => void)[] = [];
    svc.create.mockImplementation((_b: string, inputs: Input[]) => new Promise((r) => answers.push(() => r({ data: inputs.map(asRow), error: null }))));
    const { sheet, field } = await openAdd();
    type(field, 'SM58 x2');
    enter(field);
    expect(field).toHaveValue('');
    type(field, 'Snare drum');
    enter(field);
    type(field, 'Power st');
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0]();
    await waitFor(() => expect(answers).toHaveLength(2));
    expect(field).toHaveValue('Power st');
    answers[1]();
    await within(sheet).findByText('Added now · 2');
    expect(field).toHaveValue('Power st');
    expect([sent(0), sent(1)]).toEqual([[['SM58', 2, 'Microphones']], [['Snare drum', 1, 'Instruments']]]);
  });

  it('one that fails while the next is typed waits under the field, and goes with Try again', async () => {
    let fail!: () => void;
    svc.create.mockImplementationOnce(() => new Promise((r) => (fail = () => r({ data: null, error: new TypeError('Failed to fetch') }))));
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    type(field, 'Sax stand');
    await waitFor(() => expect(svc.create).toHaveBeenCalled());
    fail();
    const alert = await within(sheet).findByRole('alert');
    expect(field).toHaveValue('Sax stand');
    expect(within(sheet).getByRole('list', { name: 'Not added yet' })).toHaveTextContent('DI box');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await within(sheet).findByText('Added now · 2');
    expect(svc.create.mock.calls.map((c) => (c[1] as Input[])[0].name)).toEqual(['DI box', 'DI box', 'Sax stand']);
    expect((svc.create.mock.calls[1][1] as Input[])[0].id).toBe((svc.create.mock.calls[0][1] as Input[])[0].id);
  });

  it('no answer, then changed: what may have been saved is taken away first, never made twice', async () => {
    svc.create.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') });
    const { sheet, field } = await openAdd();
    paste(field, 'SM58 x4\nXLR cable\nOld rug');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add 3 items' }));
    await within(sheet).findByRole('alert');
    const first = (svc.create.mock.calls[0][1] as Input[]).map((i) => i.id);
    fireEvent.click(within(sheet).getByRole('button', { name: 'Leave out Old rug' }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 2 items' }));
    await within(sheet).findByText('Added now · 2');
    expect(svc.removeAll).toHaveBeenCalledWith(first);
    expect(svc.removeAll.mock.invocationCallOrder[0]).toBeLessThan(svc.create.mock.invocationCallOrder[1]);
  });

  it('pasted after something typed: that is the first line, and only it has its serial number', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'Nord Stage 4');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    fireEvent.change(within(sheet).getByLabelText('Serial number'), { target: { value: 'SN-1' } });
    paste(field, 'Snare\nDI box');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add 3 items' }));
    await within(sheet).findByText('Added now · 3');
    expect((svc.create.mock.calls[0][1] as (Input & { serialNumber: string })[]).map((i) => [i.name, i.serialNumber])).toEqual([['Nord Stage 4', 'SN-1'], ['Snare', ''], ['DI box', '']]);
  });

  it('a pasted list says what is already there, and Keep as typed keeps the focus in it', async () => {
    const { sheet, field } = await openAdd();
    paste(field, 'snare\nSM58 x4');
    const rows = await within(sheet).findAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Already in your gear');
    expect(rows[1]).not.toHaveTextContent('Already in your gear');
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Keep “SM58 x4” as typed' }));
    expect(within(sheet).getByRole('heading', { name: '2 items from your list' })).toHaveFocus();
  });

  it('iPhone: Keep as typed, Add, Undo and Try again leave the keyboard open for the next one', async () => {
    const hide = vi.fn();
    const off = installKeyboardDismissOnTouch({ hide, platform: 'ios' });
    const tap = async (el: HTMLElement) => {
      fireEvent.touchStart(el);
      fireEvent.touchEnd(el);
      fireEvent.click(el);
      await new Promise((r) => setTimeout(r, 20));
    };
    try {
      const { sheet, field } = await openAdd();
      field.focus();
      type(field, 'Rack x2');
      await tap(within(sheet).getByRole('button', { name: 'Keep as typed' }));
      await tap(within(sheet).getByRole('button', { name: 'Add' }));
      await tap(await within(sheet).findByRole('button', { name: 'Undo Rack x2' }));
      svc.create.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') });
      type(field, 'DI box');
      enter(field);
      await tap(await within(sheet).findByRole('button', { name: 'Try again' }));
      expect(field).toHaveFocus();
      expect(hide).not.toHaveBeenCalled();
      // Elsewhere it closes, as everywhere.
      await tap(within(sheet).getByRole('heading', { name: 'Add gear' }));
      expect(hide).toHaveBeenCalledOnce();
    } finally {
      off();
    }
  });


  it('given up, or discarded: what the server may have saved is taken away at once', async () => {
    svc.create.mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') });
    const { sheet, field } = await openAdd();
    type(field, 'DI box');
    enter(field);
    type(field, 'Sax');
    const id = (n: number) => (svc.create.mock.calls[n][1] as Input[])[0].id;
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Leave out DI box' }));
    await waitFor(() => expect(svc.removeAll).toHaveBeenLastCalledWith([id(0)]));
    enter(field);
    await waitFor(() => expect(field).toHaveValue('Sax'));
    fireEvent.click(within(sheet).getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(svc.removeAll).toHaveBeenLastCalledWith([id(svc.create.mock.calls.length - 1)]));
  });

  it('a price that isn’t one stays in the form to be put right, and holds up nothing else', async () => {
    const { sheet, field } = await openAdd();
    type(field, 'Nord');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    type(within(sheet).getByLabelText('Purchase price'), 'abc');
    enter(field);
    expect(await within(sheet).findByRole('alert')).toBeTruthy();
    expect(field).toHaveValue('Nord');
    expect(within(sheet).queryByRole('list', { name: 'Not added yet' })).toBeNull();
    // Not hidden behind a list either.
    paste(field, 'Mic stand\nDI box');
    expect(within(sheet).getByLabelText('Purchase price')).toHaveValue('abc');
    expect(svc.create).not.toHaveBeenCalled();
    type(within(sheet).getByLabelText('Purchase price'), '1200');
    paste(field, 'Mic stand\nDI box');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add 3 items' }));
    await within(sheet).findByText('Added now · 3');
  });

  it('a serial number typed with no name: asked for before a list takes the form', async () => {
    const { sheet, field } = await openAdd();
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    type(within(sheet).getByLabelText('Serial number'), 'SN-1');
    paste(field, 'Mic stand\nDI box');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Give the item a name.');
    expect(within(sheet).getByLabelText('Serial number')).toHaveValue('SN-1');
  });

  it('left out of a list that failed: it does not come back with the rest', async () => {
    let no!: () => void;
    svc.create.mockResolvedValue({ data: null, error: new TypeError('Failed to fetch') });
    svc.create.mockImplementationOnce(() => new Promise((r) => (no = () => r({ data: null, error: new TypeError('Failed to fetch') }))));
    const { sheet, field } = await openAdd();
    paste(field, 'SM58 x4\nXLR cable\nOld rug');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add 3 items' }));
    const again = () => within(sheet).findByLabelText('What is it?');
    type(await again(), 'X');
    no();
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Leave out Old rug' }));
    type(await again(), '');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add' }));
    expect(await within(sheet).findByRole('heading', { name: '2 items from your list' })).toBeTruthy();
    expect(within(sheet).queryByText('Old rug')).toBeNull();
  });

  it('a phone never “corrects” a brand or a model', async () => {
    const { field } = await openAdd();
    expect(field).toHaveAttribute('autocorrect', 'off');
    expect(field).toHaveAttribute('spellcheck', 'false');
  });

  it('a category picked by hand stays, also when a list is pasted after it', async () => {
    render(<InventoryView onBack={() => {}} bandId="band-1" canEdit />);
    await screen.findByText('Snare');
    fireEvent.click(within(screen.getByRole('group', { name: 'Category' })).getByRole('button', { name: /^Instruments/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    const sheet = await screen.findByRole('dialog', { name: /Add gear/ });
    const field = within(sheet).getByLabelText('What is it?');
    type(field, 'Old rug');
    fireEvent.click(within(sheet).getByRole('button', { name: /^Details/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Other' }));
    paste(field, 'Thing one\nMic stand');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add 3 items' }));
    await within(sheet).findByText('Added now · 3');
    expect(sent()).toEqual([['Old rug', 1, 'Other'], ['Thing one', 1, 'Instruments'], ['Mic stand', 1, 'Stands']]);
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

/** A foldable closed or a window made narrow (the page beside the list is a sheet), and opened again. */
describe('the layout changes while something is being written', { timeout: 30_000 }, () => {
  const page = () => <InventoryView onBack={() => {}} bandId="band-1" canEdit />;
  const start = async (rail: boolean) => {
    shell.rail = rail;
    const view = render(page());
    const turn = () => {
      shell.rail = !shell.rail;
      view.rerender(page());
    };
    return turn;
  };
  const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value;
  const typeCategory = (text: string) => {
    if (!screen.queryByRole('button', { name: 'Custom' })) fireEvent.click(screen.getByRole('button', { name: /^Details/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    type(screen.getByLabelText('Category name'), text);
  };

  it.each([[true], [false]])('an item (beside first: %s): its name, its status and the category typed by hand are there both ways; nothing is saved', async (rail) => {
    const turn = await start(rail);
    await screen.findAllByText('Snare');
    fireEvent.click(screen.getByRole('tab', { name: /^Items/ }));
    if (!rail) fireEvent.click(screen.getByRole('button', { name: /Snare/ }));
    type(await screen.findByLabelText(/^Item name/), 'Snare 14');
    fireEvent.click(screen.getByRole('button', { name: 'In repair' }));
    typeCategory('Drapes');
    fireEvent.click(screen.getByRole('button', { name: 'Increase quantity' }));
    for (let i = 0; i < 2; i += 1) {
      turn();
      expect((await screen.findByLabelText(/^Item name/) as HTMLInputElement).value).toBe('Snare 14');
      expect(screen.getByRole('button', { name: 'In repair' })).toHaveAttribute('aria-pressed', 'true');
      expect(value('Category name')).toBe('Drapes');
      // It doesn't take the keyboard by itself.
      expect(screen.getByLabelText('Category name')).not.toHaveFocus();
    }
    expect(svc.update).not.toHaveBeenCalled();
    expect(svc.create).not.toHaveBeenCalled();
  });

  it('new gear: what is typed is there both ways, not added; Add sends it whole', async () => {
    const turn = await start(true);
    await screen.findAllByText('Snare');
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    type(await screen.findByLabelText('What is it?'), 'Drape x3');
    typeCategory('Drapes');
    for (let i = 0; i < 2; i += 1) {
      turn();
      expect((await screen.findByLabelText('What is it?') as HTMLInputElement).value).toBe('Drape x3');
      expect(value('Category name')).toBe('Drapes');
    }
    expect(svc.create).not.toHaveBeenCalled();
    enter(screen.getByLabelText('What is it?'));
    await waitFor(() => expect(svc.create).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual([['Drape', 3, 'Drapes']]);
  });

  it('a new kit: the same form, with its name, its notes and what is ticked; nothing is saved', async () => {
    const turn = await start(true);
    await screen.findAllByText('Snare');
    fireEvent.click(screen.getByRole('tab', { name: /^Kits/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'New kit' }));
    const name = await screen.findByLabelText(/^Kit name/);
    type(name, 'Club night');
    fireEvent.click(screen.getByRole('checkbox', { name: /Snare/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Details/ }));
    type(screen.getByLabelText('Notes'), 'Two cases');
    for (let i = 0; i < 2; i += 1) {
      turn();
      expect(screen.getByLabelText(/^Kit name/)).toBe(name);
      expect(name).toHaveValue('Club night');
      expect(screen.getByRole('checkbox', { name: /Snare/ })).toHaveAttribute('aria-checked', 'true');
      expect(value('Notes')).toBe('Two cases');
    }
    expect(svc.kit).not.toHaveBeenCalled();
  });

  it('the gig picked in Next gig stays the one on top', async () => {
    svc.gigs.mockResolvedValue({ data: [{ id: 'g1', title: 'Winter Gala', date: '2099-01-10' }, { id: 'g2', title: 'Pier Party', date: '2099-01-17' }], error: null });
    const turn = await start(true);
    fireEvent.click(screen.getByRole('tab', { name: /^Next gig/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Pier Party/ }));
    expect(screen.getByRole('region', { name: 'Pier Party' })).toBeTruthy();
    turn();
    expect(within(screen.getByTestId('next-gig-gear')).getByText('Pier Party')).toBeTruthy();
    turn();
    expect(screen.getByRole('region', { name: 'Pier Party' })).toBeTruthy();
  });
});
