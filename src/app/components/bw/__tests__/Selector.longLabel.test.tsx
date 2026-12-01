import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Selector } from '../Form';

// A medley title wider than the sheet (Mirage: "Don't Stop Believin' / Faithfully /
// Separate Ways") made the rehearsal note sheet scroll sideways on the Duo cover
// screen. A chip never grows past its row: the label truncates, the full title
// stays in the accessible name and the tooltip.
const LONG = "Don't Stop Believin' / Faithfully / Separate Ways / Open Arms / Any Way You Want It";

afterEach(cleanup);

describe('Selector with a long label', () => {
  it('never grows past its row and truncates the label', () => {
    render(<Selector size="md" selected onClick={() => {}}>{LONG}</Selector>);
    const chip = screen.getByRole('button', { name: LONG });
    expect(chip.className).toContain('max-w-full');
    expect(chip.className).toContain('min-w-0');
    const label = screen.getByText(LONG);
    expect(label).not.toBe(chip);
    expect(label.className).toContain('truncate');
    expect(chip.getAttribute('title')).toBe(LONG);
  });

  it('keeps an explicit aria label for abbreviations', () => {
    render(<Selector ariaLabel="Italiano" onClick={() => {}}>IT</Selector>);
    const chip = screen.getByRole('button', { name: 'Italiano' });
    expect(chip.getAttribute('title')).toBe('Italiano');
  });
});
