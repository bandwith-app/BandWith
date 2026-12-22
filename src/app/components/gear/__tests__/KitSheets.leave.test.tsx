/**
 * Dec 20 feedback 23 (gear kit) and 270: a typed kit asks before it is lost
 * (X, a tap outside); an untouched one closes at once. A refused save stays
 * by the button with Try again.
 */
import React, { useState } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { KitEditorSheet, type KitEditorValue } from '../KitSheets';

afterEach(cleanup);

const kit = { id: 'k1', band_id: 'b1', name: 'Club kit', notes: null, created_at: '2026-11-01T00:00:00Z' };

const Host: React.FC<{ save?: (v: KitEditorValue) => Promise<boolean>; error?: string | null; onAddItems?: () => void }> = ({ save, error = null, onAddItems }) => {
  const [open, setOpen] = useState(true);
  return (
    <>
      <span>{open ? 'sheet open' : 'sheet closed'}</span>
      <KitEditorSheet
        open={open}
        kit={kit}
        initialItemIds={[]}
        inventory={[]}
        saving={false}
        error={error}
        onClose={() => setOpen(false)}
        onSave={save ?? (async () => true)}
        onAddItems={onAddItems}
      />
    </>
  );
};

const scrim = () => document.querySelector('.bw-rail-sheet.bg-black\\/60') as HTMLElement;

describe('gear kit sheet: leaving (23)', () => {
  it('untouched: a tap outside closes at once', () => {
    render(<Host />);
    fireEvent.click(scrim());
    expect(screen.getByText('sheet closed')).toBeTruthy();
  });

  it('typed: X asks; Keep editing keeps the name; Save saves and closes', async () => {
    const save = vi.fn(async () => true);
    render(<Host save={save} />);
    fireEvent.change(screen.getByLabelText(/Kit name/), { target: { value: 'Club PA' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    const question = await screen.findByRole('dialog', { name: 'Save Club kit?' });
    expect(screen.getByText('sheet open')).toBeTruthy();
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Save Club kit?' })).toBeNull());
    expect((screen.getByLabelText(/Kit name/) as HTMLInputElement).value).toBe('Club PA');
    fireEvent.click(scrim());
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Save Club kit?' })).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByText('sheet closed')).toBeTruthy());
    expect(save).toHaveBeenCalledWith({ name: 'Club PA', notes: '', itemIds: [] });
  });

  it('typed: Add items asks too, and goes on only once left', async () => {
    const onAddItems = vi.fn();
    render(<Host onAddItems={onAddItems} />);
    fireEvent.change(screen.getByLabelText(/Kit name/), { target: { value: 'Club PA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add items' }));
    const question = await screen.findByRole('dialog', { name: 'Save Club kit?' });
    expect(onAddItems).not.toHaveBeenCalled();
    fireEvent.click(within(question).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onAddItems).toHaveBeenCalledTimes(1));
  });

  it('a failed save stays by the button with Try again', async () => {
    const save = vi.fn(async () => false);
    render(<Host save={save} error="Not saved. Check your connection and try again." />);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Not saved. Check your connection and try again.');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('a kit this person may no longer change (219)', () => {
  it('the saved name comes back, read-only, with no Save and no question', () => {
    const props = { open: true, kit, initialItemIds: [], inventory: [], saving: false, onSave: async () => false };
    const onClose = vi.fn();
    const { rerender } = render(<KitEditorSheet {...props} error={null} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText(/Kit name/), { target: { value: 'Club PA' } });
    rerender(<KitEditorSheet {...props} error="Only band admins can change gear kits." refused onClose={onClose} />);
    const name = screen.getByLabelText(/Kit name/) as HTMLInputElement;
    expect(name.value).toBe('Club kit');
    expect(name.matches(':disabled')).toBe(true);
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
    fireEvent.click(scrim());
    expect(onClose).toHaveBeenCalled();
  });
});
