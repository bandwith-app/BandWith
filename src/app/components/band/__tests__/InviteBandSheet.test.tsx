import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/** 349: "Invite the band", in every state its one link can be in. */
const api = vi.hoisted(() => ({ get: vi.fn(), make: vi.fn(), off: vi.fn() }));
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), getBandLink: api.get, newBandLink: api.make, turnOffBandLink: api.off }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/haptics', () => ({ haptic: new Proxy({}, { get: () => vi.fn() }) }));

import { InviteBandSheet, useBandLink } from '../InviteBandSheet';

const ON = { state: 'on', token: 'tok-1', expiresAt: '2027-01-27T12:00:00Z', madeBy: 'Leo M.' };
const byEmail = vi.fn();
const Page = () => {
  const [link, setLink, reload] = useBandLink('b1', true);
  if (link === undefined) return null;
  return <InviteBandSheet open onClose={() => {}} bandId="b1" bandName="Velvet Static" adminName="Leo" link={link} onLink={setLink} reload={reload} onByEmail={byEmail} />;
};
const setShare = (share: unknown) => Object.defineProperty(navigator, 'share', { value: share, configurable: true });
const written = vi.fn(async (_: string) => {});

beforeEach(() => {
  vi.clearAllMocks();
  setShare(undefined);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: written }, configurable: true });
});
afterEach(cleanup);

describe('Invite the band', () => {
  it('the first time the link is made by itself, and Share hands over the words with it', async () => {
    const share = vi.fn(async (_: { text: string }) => {});
    setShare(share);
    api.get.mockResolvedValue({ state: 'none', token: null, expiresAt: null, madeBy: null });
    api.make.mockResolvedValue(ON);
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: 'Share' }));
    expect(api.make).toHaveBeenCalledExactlyOnceWith('b1', null);
    await screen.findByText('You get a notification when someone asks to join.');
    const { text } = share.mock.calls[0][0];
    expect(text).toMatch(/Velvet Static on BandWith/);
    expect(text).toMatch(/any email/);
    expect(text).toMatch(/Leo lets you in/);
    expect(text).toMatch(/join\?band=tok1\n/);
    expect(text.split('\n')[1]).toBe('Already on BandWith? Sign in with the same email.');
    expect(screen.getByText(/Works until .*January/)).toBeTruthy();
  });

  it('where the device can’t share, the one button copies and says where to paste', async () => {
    api.get.mockResolvedValue(ON);
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));
    expect(await screen.findByText('Copied. Paste it in your band’s chat.')).toBeTruthy();
    expect(written.mock.calls[0][0]).toContain('/join?band=tok1');
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
  });

  it('a copy that is refused leaves the whole link to select by hand', async () => {
    api.get.mockResolvedValue(ON);
    written.mockRejectedValueOnce(new Error('NotAllowedError'));
    render(<Page />);
    expect((await screen.findByTestId('band-link-url')).className).toContain('truncate');
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByText('Couldn’t copy the invite link. Try again.')).toBeTruthy();
    expect(screen.getByTestId('band-link-url').className).toContain('select-all');
    expect(screen.getByTestId('band-link-url').className).not.toContain('truncate');
  });

  it('a new one asks first, replaces the old one and says so', async () => {
    api.get.mockResolvedValue(ON);
    api.make.mockResolvedValue({ ...ON, token: 'tok-2' });
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: /Make a new link/ }));
    expect(api.make).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'New link' }));
    expect(await screen.findByText('New link ready. The old one no longer works.')).toBeTruthy();
    expect(api.make).toHaveBeenCalledWith('b1', 'tok-1');
    expect(screen.getByTestId('band-link-url').textContent).toContain('band=tok2');
  });

  it('turned off it stays off until somebody makes a new one', async () => {
    api.get.mockResolvedValue(ON);
    api.off.mockResolvedValue({ ...ON, state: 'off' });
    api.make.mockResolvedValue({ ...ON, token: 'tok-3' });
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: /Turn off the link/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText('The link is off')).toBeTruthy();
    expect(screen.queryByTestId('band-link-url')).toBeNull();
    expect(api.make).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'New link' }));
    await waitFor(() => expect(screen.getByTestId('band-link-url').textContent).toContain('band=tok3'));
  });

  it('not turned off: it says that it still works', async () => {
    api.get.mockResolvedValue(ON);
    api.off.mockRejectedValue(new Error('x'));
    render(<Page />);
    fireEvent.click(await screen.findByRole('button', { name: /Turn off the link/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Turn off' }));
    expect(await screen.findByText(/It still works/)).toBeTruthy();
    expect(screen.getByTestId('band-link-url')).toBeTruthy();
  });

  it('expired: when, and a new one', async () => {
    api.get.mockResolvedValue({ ...ON, state: 'expired', expiresAt: '2026-12-20T12:00:00Z' });
    render(<Page />);
    expect(await screen.findByText('The link has expired')).toBeTruthy();
    expect(screen.getByText(/It stopped working on .*December/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'New link' })).toBeTruthy();
  });

  it('not read: Try again, and one person by email is still there', async () => {
    api.get.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ON);
    render(<Page />);
    expect(await screen.findByText('Couldn’t load the band’s link.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /One person by email/ }));
    expect(byEmail).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('band-link-url')).toBeTruthy();
  });

  it('the link full for today: says a new link starts again', async () => {
    api.get.mockResolvedValue({ ...ON, full: true });
    render(<Page />);
    expect(await screen.findByText('No more people can ask with this link today. A new link starts again.')).toBeTruthy();
  });
});
