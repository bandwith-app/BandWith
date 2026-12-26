import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * Partner's report, 12-06: "the band logo does not appear in the band
 * selection on the dashboard". The list handed to the switcher dropped
 * `logo_url`, and the sheet drew initials only.
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { SwitchBandPopup } from '../SwitchBandPopup';
import { toUiBand, type Band } from '@/app/data/bands';
import { ChooseBandProposalModal } from '@/app/components/modals/ChooseBandProposalModal';
import type { BandWithMembers } from '@/lib/services/bands';
import appShellSrc from '../../../AuthenticatedApp.tsx?raw';

afterEach(cleanup);

const real = (over: Partial<BandWithMembers>): BandWithMembers =>
  ({ id: '11111111-1111-4111-8111-111111111111', name: 'Hudson Line', user_role: 'admin', member_count: 5, members: [], ...over }) as BandWithMembers;

const LOGO = 'https://example.com/storage/band-logos/hudson-line.png';

const renderSwitcher = (bands: Band[]) =>
  render(
    <SwitchBandPopup isOpen onClose={vi.fn()} bands={bands} selectedBand={bands[0]} onSelectBand={vi.fn()} onAddNewBand={vi.fn()} />,
  );

const rowOf = (name: RegExp) => screen.getByRole('button', { name });

describe('band switcher on the dashboard: the band logo', () => {
  it('the band handed to the switcher keeps its logo', () => {
    expect(toUiBand(real({ logo_url: LOGO })).logoUrl).toBe(LOGO);
    expect(toUiBand(real({ logo_url: undefined })).logoUrl ?? null).toBeNull();
  });

  it('keeps what the switcher already showed: role, initials, members, plan', () => {
    expect(toUiBand(real({ name: 'Hudson Line', plan: 'pro', genre: 'Soul', user_role: 'member', member_count: 4 }))).toMatchObject({
      name: 'Hudson Line', role: 'MEMBER', initials: 'HL', members: 4, genre: 'Soul', plan: 'Pro',
    });
  });

  it('draws the logo of a band that has one, and the initials of one that has none', () => {
    renderSwitcher([
      toUiBand(real({ logo_url: LOGO })),
      toUiBand(real({ id: '22222222-2222-4222-8222-222222222222', name: 'Brooklyn Brass', logo_url: undefined })),
    ]);
    const withLogo = rowOf(/hudson line/i);
    expect(withLogo.querySelector('img')?.getAttribute('src')).toBe(LOGO);
    expect(within(withLogo).queryByText('HL')).toBeNull();

    const without = rowOf(/brooklyn brass/i);
    expect(without.querySelector('img')).toBeNull();
    expect(within(without).getByText('BB')).toBeTruthy();
  });

  it('a logo that fails to load gives way to the initials', () => {
    renderSwitcher([toUiBand(real({ logo_url: LOGO }))]);
    const row = rowOf(/hudson line/i);
    fireEvent.error(row.querySelector('img')!);
    expect(row.querySelector('img')).toBeNull();
    expect(within(row).getByText('HL')).toBeTruthy();
  });

  it('the logo adds nothing to the name the row is read by', () => {
    renderSwitcher([toUiBand(real({ logo_url: LOGO }))]);
    expect(rowOf(/hudson line/i).querySelector('img')?.getAttribute('alt')).toBe('');
  });
});

describe('the other band pickers', () => {
  it('"Choose band" for a rehearsal proposal draws the logo too', () => {
    render(<ChooseBandProposalModal isOpen onClose={vi.fn()} bands={[real({ logo_url: LOGO })]} onSelectBand={vi.fn()} />);
    expect(rowOf(/hudson line/i).querySelector('img')?.getAttribute('src')).toBe(LOGO);
  });

  // 12-26: it was a light box in the middle of the screen.
  it('"Choose band" is the dark sheet, with the same rows; X closes it', () => {
    const onClose = vi.fn();
    const onSelectBand = vi.fn();
    const band = real({ logo_url: LOGO });
    render(<ChooseBandProposalModal isOpen onClose={onClose} bands={[band]} onSelectBand={onSelectBand} />);
    const sheet = screen.getByRole('dialog', { name: /choose band/i });
    expect(sheet.querySelector('.bg-background')).toBeNull();
    fireEvent.click(rowOf(/hudson line/i));
    expect(onSelectBand).toHaveBeenCalledWith(band);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]);
    expect(onClose).toHaveBeenCalled();
  });

  // The three lists in the app shell (header, identity hub, switcher) were
  // three copies of one mapping, each without the logo.
  it('the app shell builds every band list with toUiBand', () => {
    expect(appShellSrc).not.toMatch(/initials: b\.name\.split/);
    expect(appShellSrc).toMatch(/toUiBand/);
  });
});
