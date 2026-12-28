/**
 * Owner, 12-27, on the Duo open on its side: "Switch band" on the Band page did nothing. Its sheet
 * opened under the page beside the list (Edit profile, z 100; Prices & quotes, z 130).
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn() }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn() }) }));
vi.mock('@/lib/services/bands', () => ({ createBand: vi.fn() }));
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateBandModal } from '@/app/components/profile/CreateBandModal';
import { SwitchBandPopup } from '../SwitchBandPopup';

const root = document.documentElement;
const band = { id: 'b1', name: 'Velvet Static', role: 'ADMIN', members: 4 } as any;
const as = (...attributes: string[]) => attributes.forEach((a) => root.setAttribute(a, ''));
const Page = () => {
  const [open, setOpen] = React.useState(true);
  return <SwitchBandPopup isOpen={open} onClose={() => setOpen(false)} bands={[band]} selectedBand={band} onSelectBand={() => {}} onAddNewBand={() => {}} />;
};
const sheet = () => screen.queryByRole('dialog', { name: 'Your bands', hidden: true });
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

  it('the new band’s page is in front of the bands and of Prices & quotes, also when the Duo folds half way', async () => {
    as('data-bw-two-pane', 'data-bw-rail');
    render(<><Page /><CreateBandModal isOpen onClose={() => {}} /></>);
    fireEvent.click(screen.getByRole('button', { name: 'New band', hidden: true }));
    expect(sheet()!.className).toContain('bw-leading-sheet');
    const form = Number(/ z-\[(\d+)\] /.exec(document.querySelector('.bw-fold-form')!.className)![1]);
    expect(form).toBeGreaterThan(130);
    expect(form).toBeGreaterThan(layer());
    await act(async () => {
      root.removeAttribute('data-bw-two-pane');
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(form).toBeGreaterThan(layer());
  });

  it('on a tablet or a computer it is one card for the whole window: it closes', async () => {
    as('data-bw-two-pane', 'data-bw-wide');
    render(<Page />);
    fireEvent.click(screen.getByRole('button', { name: 'New band' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(sheet()).toBeNull();
  });
});
