import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

/**
 * Block 8, case 264 (12-20 feedback): a gig whose band has no gear kit said
 * nothing about kits. Now an admin sees a Gear row "No kit yet" with "Make a
 * gear kit", which makes the kit and puts it on this gig. A failed read says
 * it couldn't load, with Try again (not nothing).
 */

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

const svc = vi.hoisted(() => ({
  load: vi.fn(),
  createKit: vi.fn(),
  addKitToGig: vi.fn(async (): Promise<{ error: Error | null }> => ({ error: null })),
}));
vi.mock('@/lib/services/gearPacked', () => ({
  NOBODY_PACKS: { may: false, rows: [] },
  loadGigPacked: vi.fn(async () => ({ data: { may: false, rows: [] }, error: null })),
  packGear: vi.fn(),
}));
vi.mock('@/lib/services/gearKits', () => ({
  loadGigKits: svc.load,
  createKit: svc.createKit,
  addKitToGig: svc.addKitToGig,
  removeKitFromGig: vi.fn(async () => ({ error: null })),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { GigKitSection } from '../GigKitSection';

const mic = { id: 'inv-1', band_id: 'band-1', name: 'Shure SM58', category: 'Microphones', quantity: 4, status: 'available', owner_id: null, created_at: '2026-11-01T10:00:00Z' };
const kit = { id: 'k-new', band_id: 'band-1', name: 'Club kit', notes: null, created_at: '2026-12-21T10:00:00Z' };

beforeEach(() => {
  svc.load.mockReset();
  svc.createKit.mockReset();
  svc.addKitToGig.mockClear();
  svc.load.mockResolvedValue({ data: { kits: [], links: [], uses: [], inventory: [mic] }, error: null });
  svc.createKit.mockResolvedValue({ data: kit, error: null });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('264 · a gig with no gear kit', { timeout: 30_000 }, () => {
  it('admin: a Gear row says No kit yet, with Make a gear kit', async () => {
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit />);
    const row = await screen.findByRole('region', { name: 'Gear' });
    expect(row).toHaveTextContent('No kit yet');
    expect(within(row).getByRole('button', { name: 'Make a gear kit' })).toBeTruthy();
  });

  it('Make a gear kit: the new kit is made and put on this gig', async () => {
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a gear kit' }));
    const sheet = await screen.findByRole('dialog', { name: /New kit/ });
    fireEvent.change(within(sheet).getByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /Shure SM58/ }));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create kit' }));
    await waitFor(() => expect(svc.createKit).toHaveBeenCalledWith('band-1', 'Club kit', '', ['inv-1'], expect.any(String)));
    await waitFor(() => expect(svc.addKitToGig).toHaveBeenCalledWith('k-new', 'g1'));
  });

  it('members see no Make a gear kit', async () => {
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit={false} />);
    await waitFor(() => expect(svc.load).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Make a gear kit' })).toBeNull();
  });

  it('the read failed: says it couldn’t load, with Try again, not nothing', async () => {
    svc.load.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t load the gear');
    expect(screen.queryByRole('button', { name: 'Make a gear kit' })).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Make a gear kit' })).toBeTruthy();
  });

  it('no gear in the band yet: Make a gear kit too, the first item is typed there', async () => {
    svc.load.mockResolvedValueOnce({ data: { kits: [], links: [], uses: [], inventory: [] }, error: null });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit />);
    const row = await screen.findByRole('region', { name: 'Gear' });
    expect(row).toHaveTextContent('No kit yet');
    fireEvent.click(within(row).getByRole('button', { name: 'Make a gear kit' }));
    expect(await screen.findByLabelText('Find or add gear')).toBeTruthy();
  });

  it('no signal where the van is: the kit as this device last saw it', async () => {
    const loaded = { kits: [{ id: 'k1', band_id: 'band-1', name: 'Club kit', created_at: mic.created_at }], links: [{ kit_id: 'k1', inventory_id: 'inv-1', position: 0 }], uses: [{ kit_id: 'k1', event_id: 'g1' }], inventory: [mic] };
    svc.load.mockResolvedValueOnce({ data: loaded, error: null });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit={false} />);
    await screen.findByText('Club kit');
    cleanup();
    svc.load.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit={false} />);
    expect(await screen.findByText('Club kit')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // 263: "can't load", never nothing, whoever reads it.
  it('members: a failed read says so too', async () => {
    svc.load.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit={false} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Couldn’t load the gear');
  });

  it('the kit was made but not put on the gig: the sheet stays open and says so', async () => {
    svc.addKitToGig.mockResolvedValueOnce({ error: new Error('You are offline.') });
    render(<GigKitSection eventId="g1" bandId="band-1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a gear kit' }));
    const sheet = await screen.findByRole('dialog', { name: /New kit/ });
    fireEvent.change(within(sheet).getByLabelText(/Kit name/), { target: { value: 'Club kit' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create kit' }));
    await waitFor(() => expect(svc.addKitToGig).toHaveBeenCalled());
    expect(await within(sheet).findByText('Could not add the kit to the gig. Check your connection and try again.')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: /New kit/ })).toBeTruthy();
    // Create kit again: the same kit (its id), no second one.
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create kit' }));
    await waitFor(() => expect(svc.addKitToGig).toHaveBeenCalledTimes(2));
    const ids = svc.createKit.mock.calls.map((c) => c[4]);
    expect(ids[1]).toBe('k-new');
    expect(svc.addKitToGig).toHaveBeenLastCalledWith('k-new', 'g1');
  });
});
