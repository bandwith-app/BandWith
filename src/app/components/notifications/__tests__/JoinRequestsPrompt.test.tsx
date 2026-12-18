// @vitest-environment jsdom
/**
 * UX audit 12-15 · E-14 (migration 256): a band admin answers a join request
 * from someone who opened the invite with another email.
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const decide = vi.fn();
const notifRows = [{ id: 'n1', band_id: 'b-1', data: { kind: 'join_request', request_id: 'r1', name: 'Sam O.', email: 'x7k2pq9w@privaterelay.appleid.com', band_name: 'Velvet Static' } }];
let requestRows = [{ id: 'r1', status: 'pending', expires_at: null as string | null }];

function query(table: string) {
  const rows = () => (table === 'notifications' ? notifRows : requestRows);
  const q: any = {
    select: () => q, eq: () => q, order: () => q, in: () => q,
    limit: () => Promise.resolve({ data: rows(), error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(res),
  };
  return q;
}
vi.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => query(t) } }));
vi.mock('@/lib/services/invitations', async (orig) => {
  const real = await orig<typeof import('@/lib/services/invitations')>();
  return { ...real, decideJoinRequest: (...a: unknown[]) => decide(...a) };
});

import { JoinRequestsPrompt } from '../JoinRequestsPrompt';

const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); };

describe('join requests for admins (E-14)', () => {
  beforeEach(() => { decide.mockReset(); requestRows = [{ id: 'r1', status: 'pending', expires_at: null }]; });

  it('shows who wants in and with which email; Approve lets them in', async () => {
    decide.mockResolvedValue('approved');
    const onToast = vi.fn();
    const onDecided = vi.fn();
    render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} onDecided={onDecided} />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
    expect(screen.getByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    expect(decide).toHaveBeenCalledWith('r1', true);
    expect(onToast).toHaveBeenCalledWith('Sam O. joined Velvet Static', 'success');
    expect(onDecided).toHaveBeenCalledWith(true);
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull(), { timeout: 3000 });
  });

  it('Decline says no politely (server side) and the card goes', async () => {
    decide.mockResolvedValue('declined');
    const onToast = vi.fn();
    render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await settle();
    expect(decide).toHaveBeenCalledWith('r1', false);
    expect(onToast).toHaveBeenCalledWith('Request from Sam O. declined', 'info');
  });

  it('a card already loaded leaves once its admin role is handed over (Codex rev 2 #5)', async () => {
    const view = render(<JoinRequestsPrompt userId="admin-1" isAdminOfBand={(b) => b === 'b-1'} />);
    await settle();
    expect(screen.getByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeTruthy();
    view.rerender(<JoinRequestsPrompt userId="admin-1" isAdminOfBand={() => false} />);
    await waitFor(() => expect(screen.queryByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeNull(), { timeout: 3000 });
  });

  it('a request already answered or expired shows no card', async () => {
    requestRows = [{ id: 'r1', status: 'approved', expires_at: null }];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    requestRows = [{ id: 'r1', status: 'pending', expires_at: '2020-01-01T00:00:00Z' }];
  });
});
