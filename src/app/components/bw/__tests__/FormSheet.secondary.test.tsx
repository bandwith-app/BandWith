import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { FormSheet } from '../Sheets';

afterEach(cleanup);

// The sheet is dark: its quiet second action ("Cancel" under "Add 3 songs" in
// the song list import) was drawn in the page's text color, black on black on
// the Duo. It takes the sheet's own text color.
describe('FormSheet secondary action', () => {
  it('is drawn in the sheet text color, not the page one', () => {
    render(
      <FormSheet open onClose={() => {}} title="Import song list" primary={{ label: 'Add 3 songs', onClick: () => {} }} secondary={{ label: 'Cancel', onClick: () => {} }}>
        <p>list</p>
      </FormSheet>,
    );
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel.className).toContain('text-sheet-foreground');
    expect(cancel.className).not.toMatch(/(^|\s)text-foreground(\s|$)/);
  });
});
