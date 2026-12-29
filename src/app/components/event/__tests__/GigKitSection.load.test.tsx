/**
 * Dec 20 feedback 263 and 316: a gig's gear that doesn't load keeps its
 * section, says so in the app's words, with Try again (it used to vanish);
 * a refused kit change says why without the server's text.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const svc = vi.hoisted(() => ({ load: vi.fn(), add: vi.fn(), remove: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }), useOptionalAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/lib/services/gearPacked', () => ({
  NOBODY_PACKS: { may: false, rows: [] },
  loadGigPacked: vi.fn(async () => ({ data: { may: false, rows: [] }, error: null })),
  packGear: vi.fn(),
}));
vi.mock('@/lib/services/gearKits', () => ({
  loadGigKits: svc.load,
  addKitToGig: svc.add,
  removeKitFromGig: svc.remove,
}));

import { GigKitSection } from '../GigKitSection';

const kit = { id: 'k1', band_id: 'b1', name: 'Club kit', created_at: '2026-11-01T00:00:00Z' };
const loaded = { uses: [], kits: [kit], links: [], inventory: [] };

beforeEach(() => {
  svc.load.mockReset();
  svc.add.mockReset();
});
afterEach(cleanup);

describe('gig gear section', () => {
  it('a failed read keeps the section with "Couldn’t load the gear" and Try again', async () => {
    svc.load.mockResolvedValueOnce({ data: null, error: { message: 'permission denied for table gear_kits', code: '42501' } });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit={false} />);
    const failed = await screen.findByRole('alert');
    expect(failed.textContent).toContain('Couldn’t load the gear');
    expect(document.body.textContent).not.toMatch(/permission denied/);
    expect(screen.getByRole('region', { name: 'Gear kit' })).toBeTruthy();
    svc.load.mockResolvedValueOnce({ data: { ...loaded, uses: [{ kit_id: 'k1', event_id: 'e1' }] }, error: null });
    fireEvent.click(within(failed).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Club kit')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('on the Gear page, Pick a kit is the page’s main button, in its bar; on the gig, a button that looks like one', async () => {
    const foot = document.body.appendChild(document.createElement('div'));
    svc.load.mockResolvedValue({ data: loaded, error: null });
    const { unmount } = render(<GigKitSection eventId="e1" bandId="b1" canEdit small foot={foot} />);
    const main = await screen.findByRole('button', { name: 'Pick a kit' });
    expect(foot.contains(main)).toBe(true);
    expect(main.getAttribute('data-variant')).toBe('primary');
    unmount();
    foot.remove();
    render(<GigKitSection eventId="e1" bandId="b1" canEdit />);
    expect((await screen.findByRole('button', { name: 'Pick a kit' })).getAttribute('data-variant')).toBe('outline');
    cleanup();
    // The day's page: it was plain words at the end of a row.
    render(<GigKitSection eventId="e1" bandId="b1" canEdit day />);
    expect((await screen.findByRole('button', { name: 'Pick a kit' })).getAttribute('data-variant')).toBe('outline');
  });

  it('a refused kit change: no server text', async () => {
    svc.load.mockResolvedValueOnce({ data: loaded, error: null });
    svc.add.mockResolvedValueOnce({ error: { message: 'new row violates row-level security policy', code: '42501' } });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit />);
    fireEvent.click(await screen.findByRole('button', { name: 'Pick a kit' }));
    fireEvent.click(await screen.findByRole('checkbox', { name: /Club kit/ }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Not saved. Only band admins can do this.');
    expect(document.body.textContent).not.toMatch(/row-level/);
  });

  // 2.0: "You bring" on the day and "Gear kit 0 of 15 packed" before it were one place, two names, two numbers.
  it.each([true, false])('what I bring has the same name and the same count, on the day (%s) or not', async (day) => {
    const item = (id: string, owner: string) => ({ id, band_id: 'b1', name: id, status: 'available', category: 'Other', quantity: 1, owner_id: owner });
    svc.load.mockResolvedValue({
      data: {
        uses: [{ kit_id: 'k1', event_id: 'e1' }], kits: [kit],
        links: ['Amp', 'Pedals', 'PA'].map((id, i) => ({ kit_id: 'k1', inventory_id: id, position: i })),
        inventory: [item('Amp', 'u-1'), item('Pedals', 'u-1'), item('PA', 'u-2')],
      },
      error: null,
    });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit day={day} tile />);
    const tile = await screen.findByRole('button', { name: /^You bring/ });
    expect(tile.textContent).toMatch(/2/);
    expect(tile.textContent).not.toMatch(/3/);
    expect(screen.queryByText('Gear kit')).toBeNull();
  });

  it('something broken in what I bring is said on the tile, not only in the list it opens', async () => {
    const item = (id: string, status: string) => ({ id, band_id: 'b1', name: id, status, category: 'Other', quantity: 1, owner_id: 'u-1' });
    svc.load.mockResolvedValue({
      data: {
        uses: [{ kit_id: 'k1', event_id: 'e1' }], kits: [kit],
        links: ['Amp', 'Pedals'].map((id, i) => ({ kit_id: 'k1', inventory_id: id, position: i })),
        inventory: [item('Amp', 'maintenance'), item('Pedals', 'available')],
      },
      error: null,
    });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit tile />);
    expect((await screen.findByRole('button', { name: /^You bring/ })).textContent).toContain('1 needs a look');
  });

  it.each([true, false])('the band’s broken gear: an admin (%s) reads it on the tile, a member only their own', async (canEdit) => {
    const item = (id: string, owner: string, status = 'available') => ({ id, band_id: 'b1', name: id, status, category: 'Other', quantity: 1, owner_id: owner });
    svc.load.mockResolvedValue({
      data: {
        uses: [{ kit_id: 'k1', event_id: 'e1' }], kits: [kit],
        links: ['Amp', 'PA'].map((id, i) => ({ kit_id: 'k1', inventory_id: id, position: i })),
        inventory: [item('Amp', 'u-1'), item('PA', 'u-2', 'maintenance')],
      },
      error: null,
    });
    render(<GigKitSection eventId="e1" bandId="b1" canEdit={canEdit} tile />);
    const tile = await screen.findByTestId('tile-kit');
    // Never "You bring · 1 needs a look" about something that isn't theirs.
    if (canEdit) expect(tile.textContent).toMatch(/Gear kit.*1 needs a look/);
    else {
      expect(tile.textContent).toContain('You bring');
      expect(tile.textContent).not.toContain('needs a look');
    }
  });

  // Review of 2.1, 6: what is already at the venue came with the gig; the kit not being read takes nothing from it.
  it('a member reads "Already there" while the kit is read, and when it can’t be', async () => {
    let answer!: (v: unknown) => void;
    svc.load.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    render(<GigKitSection eventId="e9" bandId="b1" canEdit={false} tile there="PA, parking" />);
    expect((await screen.findByTestId('tile-there')).textContent).toContain('PA, parking');
    answer({ data: null, error: { message: 'boom', code: '500' } });
    expect((await screen.findByTestId('tile-kit')).textContent).toContain('Not loaded');
    expect(screen.getByTestId('tile-there').textContent).toContain('PA, parking');
  });
});
