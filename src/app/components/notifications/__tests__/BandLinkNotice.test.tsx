import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/** 349: the band's link opened by somebody who is in the app already (InviteLinkNotice's card). */
const m = vi.hoisted(() => ({ look: vi.fn(), ask: vi.fn(), preview: vi.fn(), select: vi.fn() }));
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), lookBandLink: m.look, askByBandLink: m.ask }));
vi.mock('@/lib/services/invitations', async (orig) => ({ ...(await orig<object>()), previewInvitation: m.preview }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'ana', email: 'ana@example.com' }, profile: { full_name: 'Ana Ruiz', instrument: 'bass' } }) }));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn(async () => {}), selectBand: m.select }), useOptionalBand: () => undefined }));

import InviteLinkNotice from '../InviteLinkNotice';

const LOOK = { token: 'tok', state: 'on', bandName: 'Hudson Street Band', bandLogoUrl: null, inviterName: 'Marta', expiresAt: null, me: null, bandId: null, requestId: null };
const onDone = vi.fn();
const open = () => render(<InviteLinkNotice token="tok" onDone={onDone} onSignOut={() => {}} />);

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe('the band’s link, with the app open', () => {
  it('asks before asking: what the admins will see; then the request is sent', async () => {
    m.look.mockResolvedValue(LOOK);
    m.ask.mockResolvedValue({ status: 'pending', requestId: 'r1', bandId: null });
    open();
    expect(await screen.findByRole('heading', { name: 'Ask to join Hudson Street Band?' })).toBeTruthy();
    expect(screen.getByText(/The admins of Hudson Street Band see your name, what you play and ana@example.com/)).toBeTruthy();
    expect(screen.getByText('Ana Ruiz · Bass')).toBeTruthy();
    expect(m.ask).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ask to join' }));
    expect(await screen.findByRole('heading', { name: 'Request sent to Hudson Street Band' })).toBeTruthy();
    expect(m.preview).not.toHaveBeenCalled();
  });

  it('in already: opens that band', async () => {
    m.look.mockResolvedValue({ ...LOOK, me: 'member', bandId: 'b1' });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Open' }));
    expect(m.select).toHaveBeenCalledWith('b1');
    expect(onDone).toHaveBeenCalled();
  });

  it.each([
    [{ me: 'declined' }, 'Not this time'],
    [{ state: 'off' }, 'This link no longer works'],
    [{ state: 'expired' }, 'This link has expired'],
  ])('%o: says so, and nothing to ask', async (now, title) => {
    m.look.mockResolvedValue({ ...LOOK, ...now });
    open();
    expect(await screen.findByRole('heading', { name: title })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask to join' })).toBeNull();
  });

  it('Not now keeps the link for later, it isn’t forgotten', async () => {
    m.look.mockResolvedValue(LOOK);
    const onLater = vi.fn();
    render(<InviteLinkNotice token="tok" onDone={onDone} onLater={onLater} onSignOut={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    expect(onLater).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it.each([{ me: 'pending' }, { me: 'member', bandId: 'b1' }, { state: 'off' }, { state: 'expired' }])('found from before, %o: not a word, and forgotten', async (now) => {
    m.look.mockResolvedValue({ ...LOOK, ...now });
    render(<InviteLinkNotice token="tok" opened={false} onDone={onDone} onSignOut={() => {}} />);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('an emailed invite still goes its own way', async () => {
    m.look.mockResolvedValue(null);
    m.preview.mockResolvedValue({ email: 'ana@example.com', band: { name: 'Velvet Static' } });
    open();
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });
});
