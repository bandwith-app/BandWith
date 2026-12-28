import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, act } from '@testing-library/react';

// P0: a member who joins (or leaves) mid-session shows up in the lineup
// pickers right away. The band context reloads the rosters on the band's
// join/leave notice, when the app comes back, and when a picker opens.
const h = vi.hoisted(() => ({
  members: [{ user_id: 'admin' }] as { user_id: string }[],
  notice: null as null | ((n: { type: string }) => void),
  resume: null as null | (() => void),
  getBands: vi.fn(),
}));
vi.mock('../AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, user: { id: 'admin' } }) }));
vi.mock('../offline/storage', () => ({
  getOfflineItem: vi.fn(async () => null),
  setOfflineItem: vi.fn(async () => {}),
  getCacheKey: (...parts: unknown[]) => parts.join(':'),
  syncCachedRoles: vi.fn(async () => false),
}));
vi.mock('../services/pricing', () => ({ getBandPricing: vi.fn(async () => ({})) }));
vi.mock('../services/bands', () => ({ getBands: h.getBands, getBand: vi.fn() }));
vi.mock('../services/notifications', () => ({
  subscribeToNotifications: (cb: (n: { type: string }) => void) => {
    h.notice = cb;
    return () => {};
  },
}));
vi.mock('../appResume', () => ({
  onAppResume: (cb: () => void) => {
    h.resume = cb;
    return () => {};
  },
}));

import { BandProvider, useBand } from '../BandContext';
import { getOfflineItem } from '../offline/storage';
import { LAST_BAND_PREFIX } from '../deviceAccount';

h.getBands.mockImplementation(async () => ({
  data: [{ id: 'b1', name: 'Band', user_role: 'admin', members: h.members.map((m) => ({ ...m })) }],
  error: null,
}));

function Roster() {
  const { selectedBand, refreshMembers } = useBand();
  return (
    <div>
      <span data-testid="count">{selectedBand?.members?.length ?? 0}</span>
      <button onClick={() => void refreshMembers()}>open picker</button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  h.members = [{ user_id: 'admin' }];
});

describe('band rosters stay current', () => {
  it('reloads on a join notice, on resume and when a picker opens', async () => {
    render(<BandProvider><Roster /></BandProvider>);
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));

    h.members = [{ user_id: 'admin' }, { user_id: 'new' }];
    await act(async () => h.notice?.({ type: 'member_joined' }));
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('2'));

    h.members = [{ user_id: 'admin' }];
    await act(async () => h.resume?.());
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));

    h.members = [{ user_id: 'admin' }, { user_id: 'other' }];
    await act(async () => screen.getByText('open picker').click());
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('2'));
  });

  it('a first load that failed, then the same bands: this account is known on this device', async () => {
    localStorage.clear();
    const saved = [{ id: 'b1', name: 'Band', user_role: 'admin', members: [{ user_id: 'admin' }] }];
    vi.mocked(getOfflineItem).mockImplementation(async (key: string) => (key.includes('selected') ? 'b1' : saved) as never);
    h.getBands.mockResolvedValueOnce({ data: null, error: new Error('Internal Server Error') });
    try {
      render(<BandProvider><Roster /></BandProvider>);
      await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));
      await waitFor(() => expect(h.getBands).toHaveBeenCalled());
      expect(localStorage.getItem(`${LAST_BAND_PREFIX}admin`)).toBeNull();
      await act(async () => h.resume?.());
      await waitFor(() => expect(localStorage.getItem(`${LAST_BAND_PREFIX}admin`)).toBe('b1'));
    } finally {
      vi.mocked(getOfflineItem).mockImplementation(async () => null as never);
    }
  });

  it('other notices do not reload the bands', async () => {
    render(<BandProvider><Roster /></BandProvider>);
    await waitFor(() => expect(screen.getByTestId('count').textContent).toBe('1'));
    const calls = h.getBands.mock.calls.length;
    await act(async () => h.notice?.({ type: 'event_invite' }));
    expect(h.getBands.mock.calls.length).toBe(calls);
  });
});

// Walk C6: what was asked about a left band's dates is read again at once, without a restart.
describe('a band gone from the list', () => {
  it('asks the date questions to be read again', async () => {
    const reread = vi.fn();
    window.addEventListener('bw:date-holds-changed', reread);
    const both = [
      { id: 'b1', name: 'Band', user_role: 'admin', members: [] },
      { id: 'b2', name: 'Velvet Static', user_role: 'member', members: [] },
    ];
    h.getBands.mockResolvedValueOnce({ data: both, error: null });
    render(<BandProvider><Roster /></BandProvider>);
    await waitFor(() => expect(screen.getByTestId('count')).toBeTruthy());
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    reread.mockClear();
    await act(async () => h.resume?.());
    await waitFor(() => expect(reread).toHaveBeenCalled());
    window.removeEventListener('bw:date-holds-changed', reread);
  });

  it('second walk H2: says which bands went, so their chats go at once', async () => {
    const told = vi.fn();
    window.addEventListener('bw:chats-gone', told);
    const one = { id: 'b1', name: 'Band', user_role: 'admin', members: [] };
    h.getBands.mockResolvedValueOnce({ data: [one, { id: 'b2', name: 'Velvet Static', user_role: 'member', members: [] }], error: null });
    h.getBands.mockResolvedValue({ data: [one], error: null });
    render(<BandProvider><Roster /></BandProvider>);
    await act(async () => new Promise((r) => setTimeout(r, 20)));
    await act(async () => h.resume?.());
    await waitFor(() => expect(told).toHaveBeenCalled());
    expect((told.mock.calls[0][0] as CustomEvent).detail).toEqual({ bandIds: ['b2'] });
    window.removeEventListener('bw:chats-gone', told);
  });
});
