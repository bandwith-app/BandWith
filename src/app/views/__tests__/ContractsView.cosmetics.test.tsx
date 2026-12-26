/**
 * Release check 12-02, Contracts & docs:
 * - Create contract: the gig's chip read "ROOFTOP SESSIONNOV 16, 2026" (the
 *   name glued to the date);
 * - the list: a card's raised parts (the rider's "Linked to …" chip, the "…"
 *   button) painted over the pinned "Create document".
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/services/contracts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/contracts')>()),
  listContracts: vi.fn(async () => ({
    data: [
      {
        id: 'c-1',
        band_id: 'b-1',
        event_id: 'e-2',
        title: 'Technical rider',
        type: 'rider',
        status: 'draft',
        event_name: 'Hudson Valley Wedding',
        version: 3,
        created_at: '2026-11-01T10:00:00Z',
      },
    ],
    error: null,
  })),
  listLinkableEvents: vi.fn(async () => [
    { id: 'e-1', title: 'Rooftop Session', event_date: '2026-11-16', client_name: null, client_email: null, venue_name: null },
  ]),
  fetchBandName: vi.fn(async () => 'Velvet Static'),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { Capacitor } from '@capacitor/core';
import { ContractsView } from '../ContractsView';

afterEach(cleanup);

describe('Contracts & docs', () => {
  it('Edit: the gig chip reads its name, a separator, then its date', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for Technical rider' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }));
    const chip = await screen.findByRole('button', { name: /Rooftop Session/ });
    expect(chip.textContent).toBe('Rooftop Session · Nov 16, 2026');
  });

  it('the list keeps its raised parts in its own stacking context, under the pinned New contract', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const list = await screen.findByRole('list', { name: 'Documents (1)' });
    // A z-index inside the list (the rider's chip, the "…" button)…
    expect(list.querySelector('[class*="z-10"]')).not.toBeNull();
    // …never competes with the sticky footer outside it.
    expect(list.className.split(/\s+/)).toContain('isolate');
  });

  // Run 10 (axe, label-content-name-mismatch): the name was put together from pieces, in another order than what is seen.
  it('a document is called by its own words, the title first', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const list = await screen.findByRole('list', { name: 'Documents (1)' });
    const row = list.querySelector('li button')!;
    expect(row.getAttribute('aria-labelledby')).toBeNull();
    expect(row.getAttribute('aria-label')).toBeNull();
    expect(row.textContent).toMatch(/^Technical rider/);
  });

  it('a card\'s "…" menu is on <body>, outside the list, so nothing in the page can cover it (gate 12-03)', async () => {
    render(<ContractsView onBack={() => {}} bandId="b-1" />);
    const list = await screen.findByRole('list', { name: 'Documents (1)' });
    fireEvent.click(screen.getByRole('button', { name: 'Actions for Technical rider' }));
    const menu = await screen.findByRole('menu');
    expect(list.contains(menu)).toBe(false);
    expect(menu.parentElement).toBe(document.body);
    // Its button points at it: a focus trap around the page counts the menu in.
    expect(screen.getByRole('button', { name: 'Actions for Technical rider' }).getAttribute('aria-controls')).toBe(menu.id);
    expect(menu.id).not.toBe('');
    // On the web the PDF downloads (native: "Open PDF", it opens or shares).
    expect(screen.getByRole('menuitem', { name: 'Download PDF' })).toBeTruthy();
    // A tap outside closes it: on the tap's click (the backdrop takes it, nothing under it does).
    fireEvent.pointerDown(screen.getByTestId('menu-backdrop'));
    expect(screen.queryByRole('menu')).not.toBeNull();
    fireEvent.click(screen.getByTestId('menu-backdrop'));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('native: the PDF item says Open PDF (it opens in the viewer or the share sheet, nothing downloads)', async () => {
    const native = vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    try {
      render(<ContractsView onBack={() => {}} bandId="b-1" />);
      fireEvent.click(await screen.findByRole('button', { name: 'Actions for Technical rider' }));
      expect(await screen.findByRole('menuitem', { name: 'Open PDF' })).toBeTruthy();
      expect(screen.queryByRole('menuitem', { name: 'Download PDF' })).toBeNull();
    } finally {
      native.mockRestore();
    }
  });
});

