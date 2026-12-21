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

const invited = [
  { request_id: 'r1', deputy_id: 'd1', name: 'Sam Okafor', token: 'tok-sam', status: 'pending', channel: 'link' as const },
  { request_id: 'r2', deputy_id: 'd2', name: 'Nina Alvarez', token: 'tok-nina', status: 'pending', channel: 'push' as const },
  { request_id: 'r3', deputy_id: 'd3', name: 'Ivo M.', token: 'tok-ivo', status: 'pending', channel: 'email' as const },
];
const props = {
  bandId: 'band-1', bandName: 'The Hudson Line', gigTitle: 'Rooftop Session', whenLabel: 'Tue, Jan 12 · 7 PM', invited, onClose: vi.fn(),
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('rehearsal: subs who were not emailed', () => {
  it('offers the ready message, with the reply link, only for who was not told', async () => {
    listDeputies.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email: 'sam@example.com', phone: null, user_id: null }], error: null });
    render(<RehearsalSubsToTellSheet {...props} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Email' }));
    expect(screen.queryByText(/Nina|Ivo/)).toBeNull();
    const url = decodeURIComponent(String(open.mock.calls[0][0]));
    expect(url).toContain('sam@example.com');
    expect(url).toContain('Rooftop Session');
    expect(url).toContain('deputy.html?t=tok-sam');
  });

  it('says the subs could not be loaded, with Try again', async () => {
    listDeputies.mockResolvedValue({ data: [], error: { message: 'boom' } });
    render(<RehearsalSubsToTellSheet {...props} />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByText(/boom/)).toBeNull();
  });

  it('stays closed when everyone was told', () => {
    render(<RehearsalSubsToTellSheet {...props} invited={invited.slice(1)} />);
    expect(screen.queryByText(/Sam/)).toBeNull();
    expect(listDeputies).not.toHaveBeenCalled();
  });
});
