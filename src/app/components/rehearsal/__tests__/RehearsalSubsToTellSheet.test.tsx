import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

/**
 * 284 / 191: a sub with no account who could not be emailed about the
 * rehearsal (never answered from that address, stopped the emails, over the
 * limit) is never missed silently: the message is ready for the admin.
 * Made-up band (New York).
 */
const open = vi.fn();
const listDeputies = vi.fn();
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: (url: string) => open(url) }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (bandId: string) => listDeputies(bandId),
}));

import { RehearsalSubsToTellSheet } from '../RehearsalSubsToTellSheet';

const sam = { request_id: 'r1', deputy_id: 'd1', name: 'Sam Okafor', token: 'tok-sam' };
const props = {
  what: 'invite' as const, bandId: 'band-1', bandName: 'The Hudson Line', gigTitle: 'Rooftop Session', whenLabel: 'Tue, Jan 12 · 7 PM', subs: [sam], onClose: vi.fn(),
};
const sams = { data: [{ id: 'd1', name: 'Sam Okafor', email: 'sam@example.com', phone: null, user_id: null }], error: null };

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('rehearsal: subs who were not emailed', () => {
  it('offers the ready message, with the reply link, ready to send', async () => {
    listDeputies.mockResolvedValue(sams);
    render(<RehearsalSubsToTellSheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
    const url = decodeURIComponent(String(open.mock.calls[0][0]));
    expect(url).toContain('sam@example.com');
    expect(url).toContain('Rooftop Session');
    expect(url).toContain('deputy.html?t=tok-sam');
  });

  it.each([
    ['skipped' as const, 'Tell them the date is off', 'no rehearsal on Tue, Jan 12'],
    ['poll' as const, 'Ask them for their dates yourself', 'rehearsal date for Rooftop Session'],
    ['restored' as const, 'Tell them the date is on again', 'The rehearsal on Tue, Jan 12 · 7 PM is back on'],
    ['moved' as const, 'Tell them the date moved', 'on Tue, Jan 12 · 7 PM moved to Thu, Jan 14'],
  ])('284 and 285: %s has its own message', async (what, said, sent) => {
    listDeputies.mockResolvedValue(sams);
    render(<RehearsalSubsToTellSheet {...props} what={what} movedTo="Thu, Jan 14" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
    expect(screen.getByText(new RegExp(said))).toBeTruthy();
    const url = decodeURIComponent(String(open.mock.calls[0][0]));
    expect(url).toContain(sent);
    expect(url).toContain('t=tok-sam');
  });

  it('R2-4: a poll called off has its own message (#743)', async () => {
    listDeputies.mockResolvedValue(sams);
    render(<RehearsalSubsToTellSheet {...props} what="poll_off" whenLabel="" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
    expect(screen.getByText(/Tell them it is off/)).toBeTruthy();
    expect(decodeURIComponent(String(open.mock.calls[0][0]))).toContain('is off, so there is nothing to answer');
  });

  it('says the subs could not be loaded, with Try again', async () => {
    listDeputies.mockResolvedValue({ data: [], error: { message: 'boom' } });
    render(<RehearsalSubsToTellSheet {...props} />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(/boom/)).toBeNull();
  });

  it('stays closed when everyone was told', () => {
    render(<RehearsalSubsToTellSheet {...props} subs={[]} />);
    expect(screen.queryByText(/Sam/)).toBeNull();
    expect(listDeputies).not.toHaveBeenCalled();
  });
});
