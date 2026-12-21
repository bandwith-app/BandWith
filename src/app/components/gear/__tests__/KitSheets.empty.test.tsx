import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react';

/**
 * Block 8, case 264 (12-20 feedback): New kit with no gear on the list said
 * "Add items to your gear list first" with no way to do it; the same words
 * showed when the gear list had failed to load. Now: an Add items button, and
 * "Couldn't load your gear" with Try again when the read failed.
 */

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { KitEditorSheet } from '../KitSheets';

afterEach(cleanup);

const base = { open: true, kit: null, initialItemIds: [], inventory: [], saving: false, error: null, onClose: vi.fn(), onSave: vi.fn() };

describe('264 · New kit with no gear on the list', { timeout: 30_000 }, () => {
  it('says to add gear first, with an Add items button', () => {
    const onAddItems = vi.fn();
    render(<KitEditorSheet {...base} onAddItems={onAddItems} />);
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    expect(sheet).toHaveTextContent('Add items to your gear list first, then bundle them into a kit.');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add items' }));
    expect(onAddItems).toHaveBeenCalledOnce();
  });

  it('the gear list failed to load: Couldn’t load your gear, Try again; never “add items first”', () => {
    const onRetry = vi.fn();
    render(<KitEditorSheet {...base} inventoryFailed onRetryInventory={onRetry} onAddItems={vi.fn()} />);
    const sheet = screen.getByRole('dialog', { name: /New kit/ });
    expect(sheet).not.toHaveTextContent('Add items to your gear list first');
    expect(within(sheet).queryByRole('button', { name: 'Add items' })).toBeNull();
    const alert = within(sheet).getByRole('alert');
    expect(alert).toHaveTextContent("Couldn't load your gear");
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
