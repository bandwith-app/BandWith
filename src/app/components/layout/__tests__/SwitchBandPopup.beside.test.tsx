/**
 * Owner, 12-27, on the Duo open on its side: "Switch band" on the Band page did nothing. Its sheet
 * opened under the page beside the list (Edit profile, z 100; Prices & quotes, z 130).
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SwitchBandPopup } from '../SwitchBandPopup';

const root = document.documentElement;
const band = { id: 'b1', name: 'Velvet Static', role: 'ADMIN', members: 4 } as any;
const as = (...attributes: string[]) => attributes.forEach((a) => root.setAttribute(a, ''));
const Page = () => {
  const [open, setOpen] = React.useState(true);
  return <SwitchBandPopup isOpen={open} onClose={() => setOpen(false)} bands={[band]} selectedBand={band} onSelectBand={() => {}} onAddNewBand={() => {}} />;
};
const sheet = () => screen.queryByRole('dialog', { name: 'Your bands' });
const layer = () => Number(sheet()!.style.zIndex);

afterEach(() => {
  cleanup();
  ['data-bw-two-pane', 'data-bw-wide', 'data-bw-rail'].forEach((a) => root.removeAttribute(a));
});

describe('Switch band with a page open beside', () => {
  it('opens in front of every page beside the list', () => {
    render(<Page />);
    expect(layer()).toBeGreaterThan(130);
  });

  it('on the open Duo the list moves to the leading page, under the new band’s page (z 115)', () => {
    as('data-bw-two-pane', 'data-bw-rail');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'New band' }));
    expect(sheet()!.className).toContain('bw-leading-sheet');
    expect(layer()).toBeLessThan(115);
  });

  it('on a tablet or a computer it is one card for the whole window: it closes', async () => {
    as('data-bw-two-pane', 'data-bw-wide');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'New band' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(sheet()).toBeNull();
  });
});
