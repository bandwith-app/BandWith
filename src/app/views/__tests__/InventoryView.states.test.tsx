/**
 * Dec 20 feedback (gear): 23 the item sheet asks before losing typed text,
 * 267 on a tablet another row asks before the side form's changes are lost,
 * 269 a search with no match says so (with Clear), 313 the Kits tab says the
 * gear didn't load instead of "0 items, 0/0 READY", 316 + 270 no server
 * text, "Saved" only when saved, a refusal by the button with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { act } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'me' } }),
  useOptionalAuth: () => ({ user: { id: 'me' } }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const shell = vi.hoisted(() => ({ hub: null as null | 'top' | 'rail' }));
vi.mock('@/app/components/bw/HubLayout', async (orig) => ({
  ...(await orig<typeof import('@/app/components/bw/HubLayout')>()),
  useHubShell: () => shell.hub,
}));
// A wide window held sideways: the hub's rail beside the list (null: jsdom's own answer).
const rail = vi.hoisted(() => ({ on: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return {
    ...real,
    useRailLayout: () => {
      const now = real.useRailLayout();
      return rail.on ? { ...now, wide: true, rail: false, twoPane: true, navDock: 'left' as const } : now;
    },
  };
});
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', async (orig) => ({ ...(await orig<typeof import('@/lib/appToast')>()), showAppToast: toast }));

const RLS = { message: 'new row violates row-level security policy for table "inventory"', code: '42501' };
const pa = { id: 'inv-1', band_id: 'band-1', name: 'PA speakers', category: 'Speakers', quantity: 2, status: 'available', location: '', owner_id: null, created_at: '2026-11-01T10:00:00Z' };
const snare = { id: 'inv-2', band_id: 'band-1', name: 'Snare', category: 'Instruments', quantity: 1, status: 'available', location: '', owner_id: null, created_at: '2026-11-01T10:00:00Z' };

const svc = vi.hoisted(() => ({
  list: vi.fn(),
  update: vi.fn(),
  create: vi.fn(),
  kits: { kits: [] as unknown[], links: [] as unknown[], uses: [] as unknown[] },
  createKit: vi.fn(),
  updateKit: vi.fn(),
}));
vi.mock('@/lib/services/inventory', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/inventory')>()),
  listInventory: svc.list,
  updateInventoryItem: svc.update,
  createInventoryItems: svc.create,
}));
vi.mock('@/lib/services/gearKits', () => ({
  listBandKits: vi.fn(async () => ({ data: svc.kits, error: null })),
  listKitGigs: vi.fn(async () => ({ data: [], error: null })),
  createKit: svc.createKit, deleteKit: vi.fn(), updateKit: svc.updateKit, addKitToGig: vi.fn(), removeKitFromGig: vi.fn(),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { InventoryView } from '../InventoryView';
import { UserError } from '@/lib/userError';

beforeEach(() => {
  shell.hub = null;
  rail.on = false;
  toast.mockClear();
  svc.list.mockReset();
  svc.list.mockResolvedValue({ data: [pa, snare], error: null });
  svc.update.mockReset();
  svc.update.mockImplementation(async (id: string, input: { name: string; location?: string }) => ({
    data: { ...(id === 'inv-1' ? pa : snare), name: input.name, location: input.location ?? '' },
    error: null,
  }));
  svc.kits = { kits: [], links: [], uses: [] };
});
afterEach(cleanup);

const renderGear = () => render(<InventoryView onBack={() => {}} bandId="band-1" />);
const openPa = async () => {
  renderGear();
  fireEvent.click(await screen.findByRole('button', { name: 'Edit PA speakers' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Details/ }));
  expect(sheetOpen()).toBe(true);
  return screen.findByLabelText(/Location/);
};
const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;
const SHEET = /^(Gear & inventory )?PA speakers$/;
const sheetOpen = () => screen.queryByRole('dialog', { name: SHEET }) !== null;

describe('gear item sheet: leaving (23)', () => {
  it('unchanged: a tap outside closes at once', async () => {
    await openPa();
    fireEvent.click(scrim());
    await waitFor(() => expect(sheetOpen()).toBe(false));
    expect(screen.queryByRole('dialog', { name: /^Save/ })).toBeNull();
  });

  it('typed: a tap outside asks; Keep editing keeps the text; Discard closes', async () => {
    const where = await openPa();
    fireEvent.change(where, { target: { value: 'Room 2' } });
    fireEvent.click(scrim());
    const question = await screen.findByRole('dialog', { name: 'Save PA speakers?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save PA speakers?' })).toBeNull());
    expect((screen.getByLabelText(/Location/) as HTMLInputElement).value).toBe('Room 2');
    fireEvent.click(within(screen.getByRole('dialog', { name: SHEET })).getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save PA speakers?' })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(sheetOpen()).toBe(false));
    expect(svc.update).not.toHaveBeenCalled();
  });
});

describe('gear item save (270, 316)', () => {
  it('saved: the sheet closes with a "Saved" toast', async () => {
    const where = await openPa();
    fireEvent.change(where, { target: { value: 'Room 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(sheetOpen()).toBe(false));
    expect(toast).toHaveBeenCalledWith('Saved', 'success');
  });

  it('refused: words by the button with Ask an admin, no server text, no "Saved"; the saved values show, read-only (219)', async () => {
    svc.update.mockResolvedValueOnce({ data: null, error: RLS });
    const where = await openPa();
    fireEvent.change(where, { target: { value: 'Room 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Not saved. Only band admins can do this.');
    expect(document.body.textContent).not.toMatch(/row-level|violates/);
    expect(toast).not.toHaveBeenCalled();
    expect(sheetOpen()).toBe(true);
    const location = screen.getByLabelText(/Location/) as HTMLInputElement;
    expect(location.value).not.toBe('Room 2');
    expect(location.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    // Hub review of 316: a permission refusal offers Ask an admin; retrying it never helps.
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it("a load that fails shows no server text", async () => {
    svc.list.mockResolvedValueOnce({ data: null, error: { message: 'JWT expired', code: 'PGRST301' } });
    renderGear();
    const failed = await screen.findByRole('alert');
    expect(failed.textContent).toContain('Couldn’t load your gear');
    expect(document.body.textContent).not.toMatch(/JWT/);
    expect(within(failed).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('gear on a tablet: another row asks first (267)', () => {
  it('changes in the side form: tapping Snare asks "Save PA speakers?"; Keep editing stays; Save saves and opens Snare', async () => {
    shell.hub = 'top';
    renderGear();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit PA speakers' }));
    const pane = await screen.findByTestId('gear-item-detail');
    fireEvent.click(within(pane).getByRole('button', { name: /^Details/ }));
    fireEvent.change(within(pane).getByLabelText(/Location/), { target: { value: 'Room 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Edit Snare' }));
    let question = await screen.findByRole('dialog', { name: 'Save PA speakers?' });
    expect((within(screen.getByTestId('gear-item-detail')).getByLabelText(/Item name/) as HTMLInputElement).value).toBe('PA speakers');
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save PA speakers?' })).toBeNull());
    expect((within(screen.getByTestId('gear-item-detail')).getByLabelText(/Location/) as HTMLInputElement).value).toBe('Room 2');

    fireEvent.click(screen.getByRole('button', { name: 'Edit Snare' }));
    question = await screen.findByRole('dialog', { name: 'Save PA speakers?' });
    fireEvent.click(within(question).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect((within(screen.getByTestId('gear-item-detail')).getByLabelText(/Item name/) as HTMLInputElement).value).toBe('Snare'));
    expect(svc.update).toHaveBeenCalledWith('inv-1', expect.objectContaining({ location: 'Room 2' }), expect.anything());
  });

  it('a member changing their own item: opening a band item asks first; Discard opens it to read', async () => {
    shell.hub = 'top';
    svc.list.mockResolvedValue({ data: [{ ...pa, owner_id: 'me' }, snare], error: null });
    render(<InventoryView onBack={() => {}} bandId="band-1" canEdit={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit PA speakers' }));
    const pane = await screen.findByTestId('gear-item-detail');
    fireEvent.change(within(pane).getByDisplayValue('PA speakers'), { target: { value: 'PA speakers 12"' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open Snare' }));
    const question = await screen.findByRole('dialog', { name: 'Save PA speakers?' });
    expect(screen.queryByTestId('gear-item-view')).toBeNull();
    fireEvent.click(within(question).getByRole('button', { name: 'Discard' }));
    expect(await screen.findByTestId('gear-item-view')).toHaveTextContent('Snare');
  });

  it('a new item added: Add stays open for the next one, not as changed, and says "… added"', async () => {
    shell.hub = 'top';
    svc.create.mockResolvedValue({ data: [{ ...snare, id: 'inv-9', name: 'XLR cable', category: 'Cables', private_loaded: true }], error: null });
    render(<InventoryView onBack={() => {}} bandId="band-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add gear' }));
    const pane = await screen.findByTestId('gear-item-detail');
    const field = within(pane).getByLabelText('What is it?');
    fireEvent.change(field, { target: { value: 'XLR cable' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(await within(pane).findByText('XLR cable added. What’s next?')).toBeTruthy();
    expect(field).toHaveValue('');
    expect(await screen.findByRole('button', { name: 'Edit XLR cable' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Edit Snare' }));
    expect(await screen.findByDisplayValue('Snare')).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: /^Save / })).toBeNull();
  });

  it('changes in the side form: Add gear (under the list, 265) asks first too', async () => {
    shell.hub = 'rail';
    rail.on = true;
    renderGear();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit PA speakers' }));
    const pane = await screen.findByTestId('gear-item-detail');
    fireEvent.change(within(pane).getByLabelText(/Location/), { target: { value: 'Room 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    const question = await screen.findByRole('dialog', { name: 'Save PA speakers?' });
    expect((within(screen.getByTestId('gear-item-detail')).getByLabelText(/Location/) as HTMLInputElement).value).toBe('Room 2');
    fireEvent.click(within(question).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect((screen.getByLabelText('What is it?') as HTMLInputElement).value).toBe(''));
  });

  it('no changes: another row opens at once', async () => {
    shell.hub = 'top';
    renderGear();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit PA speakers' }));
    await screen.findByTestId('gear-item-detail');
    fireEvent.click(screen.getByRole('button', { name: 'Edit Snare' }));
    await waitFor(() => expect((within(screen.getByTestId('gear-item-detail')).getByLabelText(/Item name/) as HTMLInputElement).value).toBe('Snare'));
    expect(screen.queryByRole('dialog', { name: /^Save/ })).toBeNull();
  });
});

describe('gear search with no match (269)', () => {
  it('says nothing matches, with Clear, not the empty list', async () => {
    renderGear();
    await screen.findByRole('button', { name: 'Edit PA speakers' });
    fireEvent.change(screen.getByLabelText('Search equipment'), { target: { value: 'zither' } });
    expect(await screen.findByText('No match for “zither”')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(await screen.findByRole('button', { name: 'Edit Snare' })).toBeTruthy();
  });

  it('no gear at all: a question and the one button', async () => {
    svc.list.mockResolvedValueOnce({ data: [], error: null });
    renderGear();
    expect(await screen.findByText('What do you take to a gig?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add gear' })).toBeTruthy();
    expect(screen.queryByLabelText('Search equipment')).toBeNull();
  });
});

describe('kits when the gear did not load (313)', () => {
  it('says the gear did not load, with Try again, instead of "0 items, 0/0 READY"', async () => {
    svc.list.mockResolvedValue({ data: null, error: new UserError('Could not load the gear list.') });
    svc.kits = { kits: [{ id: 'k1', band_id: 'band-1', name: 'Club kit', created_at: '2026-11-01T10:00:00Z' }], links: [{ kit_id: 'k1', inventory_id: 'inv-1', position: 0 }], uses: [] };
    renderGear();
    fireEvent.click(await screen.findByRole('tab', { name: /Kits/ }));
    const failed = await screen.findByRole('alert');
    expect(failed.textContent).toContain('Couldn’t load your gear');
    expect(screen.queryByText('Club kit')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New kit' })).toBeNull();
    // No "Items 0" either: nobody knows how many there are.
    expect(screen.getByRole('tab', { name: /Items/ }).textContent).toBe('Items');
    svc.list.mockResolvedValue({ data: [pa], error: null });
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Club kit')).toBeTruthy();
  });
});

describe('review: saves that are already running', () => {
  it('during the form\'s own Save, a tap outside waits: no question, one write', async () => {
    let finish!: (v: unknown) => void;
    svc.update.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const where = await openPa();
    fireEvent.change(where, { target: { value: 'Room 2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    fireEvent.click(scrim());
    expect(screen.queryByRole('dialog', { name: 'Save PA speakers?' })).toBeNull();
    await act(async () => finish({ data: { ...pa, location: 'Room 2' }, error: null }));
    await waitFor(() => expect(sheetOpen()).toBe(false));
    expect(svc.update).toHaveBeenCalledTimes(1);
  });

  it('a new kit whose items failed: Try again goes on with that kit, no second one', async () => {
    const kit = { id: 'kit-1', band_id: 'band-1', name: 'Club kit', notes: '', created_at: '2026-11-01T10:00:00Z' };
    svc.createKit.mockResolvedValueOnce({ data: kit, error: new Error('Failed to fetch') });
    svc.createKit.mockResolvedValueOnce({ data: kit, error: null });
    renderGear();
    fireEvent.click((await screen.findAllByRole('tab', { name: /Kits/ }))[0]);
    fireEvent.click((await screen.findAllByRole('button', { name: 'New kit' }))[0]);
    fireEvent.change(await screen.findByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create kit' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(svc.createKit).toHaveBeenCalledTimes(2));
    const [first, second] = svc.createKit.mock.calls.map((c) => c[4]);
    expect(first).toBeTruthy();
    expect(second).toBe(kit.id); // the one it was made with
    expect(first).not.toBe(second);
  });

  it('a new kit with no answer, closed: the list is read again, it may be there', async () => {
    svc.createKit.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    renderGear();
    fireEvent.click((await screen.findAllByRole('tab', { name: /Kits/ }))[0]);
    fireEvent.click((await screen.findAllByRole('button', { name: 'New kit' }))[0]);
    fireEvent.change(await screen.findByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create kit' }));
    await screen.findByRole('button', { name: 'Try again' });
    const kits = svc.kits;
    svc.kits = { kits: [{ id: 'k9', band_id: 'band-1', name: 'Club kit', notes: '', created_at: '2026-11-01T10:00:00Z' }], links: [], uses: [] };
    fireEvent.click(within(screen.getByRole('dialog', { name: /New kit/ })).getAllByRole('button', { name: 'Close' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect((await screen.findAllByText('Club kit')).length).toBeGreaterThan(0);
    svc.kits = kits;
  });
});

describe('two columns: an item is always there beside the list (owner, Dec 27)', () => {
  it('the first by itself, whole; another row takes its place; none in the list: nothing beside', async () => {
    shell.hub = 'rail';
    renderGear();
    const pane = await screen.findByRole('region', { name: /PA speakers/ });
    expect(within(pane).getByLabelText(/Location/)).toBeTruthy();
    expect(pane.contains(document.activeElement)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Edit Snare' }));
    expect(await screen.findByRole('region', { name: /Snare/ })).toBeTruthy();
    await waitFor(() => expect(document.querySelectorAll('[data-bw-beside]')).toHaveLength(1));
    cleanup();
    rail.on = true;
    svc.list.mockResolvedValue({ data: [], error: null });
    renderGear();
    // Said once, beside the list.
    await screen.findByText('What do you take to a gig?');
    expect(document.querySelector('.bw-hub-detail-slot [data-start-page]')).toBeTruthy();
    expect(document.querySelector('[data-bw-beside]')).toBeNull();
  });
  it('Add gear is outlined beside an open item, and the one main button when there is nothing', async () => {
    shell.hub = 'rail';
    rail.on = true;
    renderGear();
    await screen.findByRole('region', { name: /PA speakers/ });
    const add = () => screen.getByRole('button', { name: 'Add gear' }).getAttribute('data-variant');
    expect(add()).toBe('outline');
    cleanup();
    svc.list.mockResolvedValue({ data: [], error: null });
    renderGear();
    await screen.findByText('What do you take to a gig?');
    expect(add()).toBe('primary');
    // Nothing to search or sort, as on the phone.
    expect(screen.queryByPlaceholderText('Search')).toBeNull();
    expect(screen.queryByRole('group', { name: 'Category' })).toBeNull();
  });
});

describe('the right side says what the list knows', () => {
  it.each([['Items', 'What do you take to a gig?'], ['Next gig', 'No gigs coming up'], ['Kits', 'No kits yet']])('%s, nothing in it: said once, on the right; with a form there, by the list', async (tab, words) => {
    shell.hub = 'rail';
    rail.on = true;
    svc.list.mockResolvedValue({ data: [], error: null });
    renderGear();
    await waitFor(() => expect(document.querySelector('[data-start-page]')).toBeTruthy());
    fireEvent.click(screen.getByRole('tab', { name: new RegExp(tab) }));
    await waitFor(() => expect(document.querySelector('[data-start-page]')?.textContent).toContain(words));
    expect(screen.getAllByText(words)).toHaveLength(1);
    // A new kit opens over both columns: nothing changes under it.
    if (tab === 'Kits') return;
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    await waitFor(() => expect(document.querySelector('[data-start-page]')).toBeNull());
    expect(screen.getAllByText(words)).toHaveLength(1);
  });

  it('the gigs could not be read: it says so, not "No gigs coming up"', async () => {
    const { listKitGigs } = await import('@/lib/services/gearKits');
    vi.mocked(listKitGigs).mockResolvedValue({ data: null, error: new Error('Failed to fetch') } as never);
    shell.hub = 'rail';
    rail.on = true;
    renderGear();
    await screen.findByRole('button', { name: 'Edit Snare' });
    fireEvent.click(screen.getByRole('tab', { name: /Next gig/ }));
    await waitFor(() => expect(document.querySelector('[data-start-page]')?.textContent).toContain('Couldn’t load your gigs'));
    expect(document.querySelector('[data-start-page]')!.textContent).not.toContain('No gigs coming up');
    // Something else on the right: the list says it, with its way out.
    expect(screen.getAllByText('Couldn’t load your gigs')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Add gear' }));
    await waitFor(() => expect(document.querySelector('[data-start-page]')).toBeNull());
    expect(screen.getAllByText('Couldn’t load your gigs')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    vi.mocked(listKitGigs).mockResolvedValue({ data: [], error: null } as never);
  });
});
