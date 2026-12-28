/**
 * UX audit 12-15 A-13 / E-10: the Switch band sheet had Create but no Join, so
 * a musician in one band with an invite code from a second one had nowhere to
 * paste it after onboarding. The lime dot marked "Member" with no word for it,
 * and the button said "Create band" where the hub says "New band".
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';
import { SwitchBandPopup } from '../SwitchBandPopup';
import { INVITE_EVENT } from '@/lib/inviteOpen';

afterEach(() => cleanup());

const band = { id: 'b1', name: 'Velvet Static', role: 'MEMBER', members: 4 } as any;

describe('Switch band: join with a code', () => {
  it('a pasted invite link opens that invite, the same way the link itself does', () => {
    const opened = vi.fn();
    window.addEventListener(INVITE_EVENT, (e) => opened((e as CustomEvent<string>).detail));
    const onClose = vi.fn();
    render(<SwitchBandPopup isOpen onClose={onClose} bands={[band]} selectedBand={band} onSelectBand={() => {}} onAddNewBand={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Join a band' }));
    const field = screen.getByLabelText('Paste invite code or link');
    fireEvent.change(field, { target: { value: 'nope' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(screen.getByText('That doesn’t look like an invite code. Paste the full code or the invite link.')).toBeTruthy();
    expect(opened).not.toHaveBeenCalled();
    fireEvent.change(field, { target: { value: 'https://app.bandwith.fun/?invite=0F1E2D3C-4B5A-6978-8796-A5B4C3D2E1F0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(opened).toHaveBeenCalledWith('0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0');
    expect(onClose).toHaveBeenCalled();
  });

  it('one name for creating: New band; no unexplained dot', () => {
    render(<SwitchBandPopup isOpen onClose={() => {}} bands={[band]} selectedBand={band} onSelectBand={() => {}} onAddNewBand={() => {}} />);
    expect(screen.getByRole('button', { name: 'New band' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Create band' })).toBeNull();
    expect(document.querySelector('.bg-accent.rounded-full')).toBeNull();
  });

  it('asked for by "Join a band": the code’s field at once, not the same question again', () => {
    render(<SwitchBandPopup isOpen join onClose={() => {}} bands={[]} selectedBand={band} onSelectBand={() => {}} onAddNewBand={() => {}} />);
    expect(screen.getByLabelText('Paste invite code or link')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Join a band' })).toBeTruthy();
    expect(screen.queryByText('Your bands')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Join a band' })).toBeNull();
  });
});
