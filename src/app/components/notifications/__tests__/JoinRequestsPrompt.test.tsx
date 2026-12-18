// @vitest-environment jsdom
/**
 * UX audit 12-15 · E-14 (migration 256): a band admin answers a join request
 * from someone who opened the invite with another email.
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

const decide = vi.fn();
type Row = Record<string, any>;
let notifRows: Row[] = [];
let requestRows: Row[] = [];
let bandRows: Row[] = [];
const pick = (r: Row, col: string) => (col.startsWith('data->>') ? r.data?.[col.slice(7)] : r[col]);

// A small PostgREST: eq / neq / in filters on the rows (data->>key too).
function query(table: string) {
  const all = () => (table === 'notifications' ? notifRows : table === 'bands' ? bandRows : requestRows);
  const filters: Array<(r: Row) => boolean> = [];
  const result = () => Promise.resolve({ data: all().filter((r) => filters.every((f) => f(r))), error: null });
  const q: any = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => pick(r, c) === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => pick(r, c) !== v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(pick(r, c))), q),
    order: () => q,
    limit: () => result(),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => result().then(res, rej),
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
  beforeEach(() => {
    decide.mockReset();
    notifRows = [{ id: 'n1', user_id: 'admin-1', type: 'system', read: false, data: { kind: 'join_request', request_id: 'r1', name: 'Sam O.', email: 'x7k2pq9w@privaterelay.appleid.com', band_name: 'Velvet Static' } }];
    requestRows = [{ id: 'r1', band_id: 'b1', user_id: 'sam', accepted_email: 'x7k2pq9w@privaterelay.appleid.com', status: 'pending', expires_at: null, created_at: '2026-12-16T10:00:00Z' }];
    bandRows = [{ id: 'b1', name: 'Velvet Static' }];
  });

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

  // Codex rev 2 #5, r3 #4: a card already loaded follows the role in its own band.
  it('a card already loaded leaves once its admin role is handed over or the band is left', async () => {
    const view = render(<JoinRequestsPrompt userId="admin-1" isAdminOfBand={(b) => b === 'b1'} />);
    await settle();
    expect(screen.getByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeTruthy();
    view.rerender(<JoinRequestsPrompt userId="admin-1" isAdminOfBand={() => false} />);
    await waitFor(() => expect(screen.queryByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeNull(), { timeout: 3000 });
  });

  // Codex r3 #9: the invitee used the invite meanwhile (264 cancels the request): no "joined".
  it('a request that ended meanwhile says so, never "joined"', async () => {
    decide.mockResolvedValue('cancelled');
    const onToast = vi.fn();
    const onDecided = vi.fn();
    render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} onDecided={onDecided} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    expect(onToast).toHaveBeenCalledWith('This request ended: its invite was used or cancelled.', 'info');
    expect(onToast).not.toHaveBeenCalledWith('Sam O. joined Velvet Static', 'success');
    expect(onDecided).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull(), { timeout: 3000 });
  });

  // Run-4 #7: the invitation was cancelled (deleted with its requests) while the card was open.
  it('a request deleted with its invitation ends the card', async () => {
    const { InviteError } = await import('@/lib/services/invitations');
    decide.mockRejectedValue(new InviteError('join_request_not_found'));
    const onToast = vi.fn();
    render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    expect(onToast).toHaveBeenCalledWith('This request ended: its invite was used or cancelled.', 'info');
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull(), { timeout: 3000 });
  });

  it('an expired request, or one another admin answered, says that', async () => {
    decide.mockResolvedValueOnce('expired');
    const onToast = vi.fn();
    const view = render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    expect(onToast).toHaveBeenCalledWith('This request expired with its invite.', 'info');
    view.unmount();
    decide.mockResolvedValueOnce('approved');
    render(<JoinRequestsPrompt userId="admin-1" onToast={onToast} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    await settle();
    expect(onToast).toHaveBeenCalledWith('Another admin already answered this request.', 'info');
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

  it('a request already answered or expired shows no card', async () => {
    requestRows = [{ ...requestRows[0], status: 'approved' }];
    const { unmount } = render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    requestRows = [{ ...requestRows[0], status: 'pending', expires_at: '2020-01-01T00:00:00Z' }];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // Codex review 12-17 M8: the request itself decides, not an unread card.
  it('a request whose card was marked read still waits for an answer', async () => {
    notifRows = notifRows.map((n) => ({ ...n, read: true }));
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
  });

  it('an admin with no card (after a handover) still gets the request', async () => {
    notifRows = [];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'x7k2pq9w@privaterelay.appleid.com wants to join Velvet Static' })).toBeTruthy();
    expect(screen.getByText('With a different email (x7k2pq9w@privaterelay.appleid.com).')).toBeTruthy();
  });

  it('my own request to another band is not mine to answer', async () => {
    requestRows = [{ ...requestRows[0], user_id: 'admin-1' }];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('unread cards come first', async () => {
    requestRows = [
      { id: 'r0', band_id: 'b1', user_id: 'kim', accepted_email: 'kim@example.com', status: 'pending', expires_at: null, created_at: '2026-12-15T10:00:00Z' },
      ...requestRows,
    ];
    notifRows = [...notifRows, { id: 'n0', user_id: 'admin-1', type: 'system', read: true, data: { kind: 'join_request', request_id: 'r0', name: 'Kim', email: 'kim@example.com', band_name: 'Velvet Static' } }];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
  });
});
