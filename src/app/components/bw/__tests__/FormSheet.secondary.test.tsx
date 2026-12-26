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

// Its quiet second action ("Cancel" under "Add 3 songs" in the song list import) was once black on a black
// sheet. It is drawn in the ink of the surface it sits on, whatever the sheet's look.
describe('FormSheet secondary action', () => {
  it('is drawn in the ink of what it sits on', () => {
    render(
      <FormSheet open onClose={() => {}} title="Import song list" primary={{ label: 'Add 3 songs', onClick: () => {} }} secondary={{ label: 'Cancel', onClick: () => {} }}>
        <p>list</p>
      </FormSheet>,
    );
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(cancel.className).toContain('--bw-pill-ink');
    expect(cancel.className).not.toMatch(/(^|\s)text-(sheet-)?foreground(\s|$)/);
  });
});
