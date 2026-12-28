// @vitest-environment jsdom
/**
 * UX audit 12-15 · E-14 (migration 256): a band admin answers a join request
 * from someone who opened the invite with another email.
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const decide = vi.fn();
type Row = Record<string, any>;
let notifRows: Row[] = [];
let requestRows: Row[] = [];
let bandRows: Row[] = [];
const pick = (r: Row, col: string) => (col.startsWith('data->>') ? r.data?.[col.slice(7)] : r[col]);

let bandsError: null | { message: string } = null;
/** Timestamps compare as times, anything else as text. */
const cmp = (a: unknown, b: unknown) => {
  const ta = Date.parse(String(a));
  const tb = Date.parse(String(b));
  if (!Number.isNaN(ta) && !Number.isNaN(tb) && /\d{4}-\d\d-\d\dT/.test(String(a))) return ta - tb;
  return String(a).localeCompare(String(b));
};
// Re-review 3: the next band_join_requests read answers late (read now, delivered on release).
let holdNext: null | { wait: Promise<void> } = null;

// A small PostgREST: eq / neq / in / not.in / or(is.null, gt) filters on
// the rows (data->>key too), order + limit applied after the filters.
function query(table: string) {
  const all = () => (table === 'notifications' ? notifRows : table === 'bands' ? bandRows : requestRows);
  const filters: Array<(r: Row) => boolean> = [];
  const orderBy: string[] = [];
  let max = Infinity;
  const result = () => {
    if (table === 'bands' && bandsError) return Promise.resolve({ data: null, error: bandsError });
    let rows = all().filter((r) => filters.every((f) => f(r)));
    if (orderBy.length) rows = [...rows].sort((a, b) => orderBy.map((c) => cmp(a[c], b[c])).find((x) => x !== 0) ?? 0);
    const out = { data: rows.slice(0, max), error: null };
    if (table === 'band_join_requests' && holdNext) {
      const h = holdNext;
      holdNext = null;
      return h.wait.then(() => out);
    }
    return Promise.resolve(out);
  };
  // Top-level parts of an or=(…) list, and(…) groups kept whole.
  const split = (expr: string) => {
    const out: string[] = [];
    let depth = 0;
    let cur = '';
    for (const ch of expr) {
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      if (ch === '(') depth++;
      if (ch === ')') depth--;
      cur += ch;
    }
    return [...out, cur];
  };
  const orPart = (r: Row, part: string): boolean => {
    const and = part.match(/^and\((.*)\)$/);
    if (and) return split(and[1]).every((p) => orPart(r, p));
    const or = part.match(/^or\((.*)\)$/);
    if (or) return split(or[1]).some((p) => orPart(r, p));
    const [col, op, ...rest] = part.split('.');
    const v = rest.join('.').replace(/^"(.*)"$/, '$1');
    if (op === 'is' && v === 'null') return r[col] == null;
    if (op === 'gt') return r[col] != null && cmp(r[col], v) > 0;
    if (op === 'eq') return r[col] != null && cmp(r[col], v) === 0;
    throw new Error(`mock: ${part}`);
  };
  const q: any = {
    select: () => q,
    eq: (c: string, v: unknown) => (filters.push((r) => pick(r, c) === v), q),
    neq: (c: string, v: unknown) => (filters.push((r) => pick(r, c) !== v), q),
    in: (c: string, vs: unknown[]) => (filters.push((r) => vs.includes(pick(r, c))), q),
    not: (c: string, op: string, v: string) => {
      if (op !== 'in') throw new Error(`mock: not.${op}`);
      const vs = v.replace(/^\(|\)$/g, '').split(',');
      filters.push((r) => !vs.includes(String(pick(r, c))));
      return q;
    },
    or: (expr: string) => (filters.push((r) => split(expr).some((part) => orPart(r, part))), q),
    order: (c: string) => (orderBy.push(c), q),
    limit: (n: number) => ((max = n), q),
    then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => result().then(res, rej),
  };
  return q;
}
const people = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { from: (t: string) => query(t), rpc: async (fn: string, args: unknown) => (fn === 'bw_join_request_people' ? { data: people(args) ?? [], error: null } : { data: null, error: { code: 'PGRST202', message: 'no such function' } }) } }));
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
    bandsError = null;
    holdNext = null;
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

  // 349: by the band's link nobody used "a different email"; an admin reads what they play, and who was here before.
  it('by the band’s link: name, instrument and address; several say how many; who was removed is marked', async () => {
    requestRows = [requestRows[0], { ...requestRows[0], id: 'r2', user_id: 'ana', accepted_email: 'ana@example.com', created_at: '2026-12-16T11:00:00Z' }];
    people.mockReturnValue([
      { request_id: 'r1', name: 'Sam Ortiz', instrument: 'drums', by_link: true, was_here: 'removed' },
      { request_id: 'r2', name: 'Ana Ruiz', instrument: 'Bass', by_link: true, was_here: null },
    ]);
    const view = render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByText('2 people ask to join')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Sam Ortiz wants to join Velvet Static' })).toBeTruthy();
    expect(screen.getByText('Drums · x7k2pq9w@privaterelay.appleid.com')).toBeTruthy();
    expect(screen.queryByText(/With a different email/)).toBeNull();
    expect(screen.getByText('An admin removed them from this band before.')).toBeTruthy();
    // One let in, the next already there: said in her card, not in a toast over its buttons.
    decide.mockResolvedValue('approved');
    const onToast = vi.fn();
    view.rerender(<JoinRequestsPrompt userId="admin-1" onToast={onToast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('heading', { name: 'Ana Ruiz wants to join Velvet Static' }, { timeout: 3000 })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Sam Ortiz joined Velvet Static');
    expect(onToast).not.toHaveBeenCalled();
    people.mockReset();
  });

  // Codex r8 #12: 20 requests put off ("Decide later") or run out never hide a newer applicant.
  it('a newer applicant shows after 20 put off, and run-out requests take no room', async () => {
    const old = Array.from({ length: 20 }, (_, i) => ({ id: `p${String(i).padStart(2, '0')}`, band_id: 'b1', user_id: `u${i}`, accepted_email: `u${i}@example.com`,
      status: 'pending', expires_at: null, created_at: `2026-12-01T10:${String(i).padStart(2, '0')}:00Z` }));
    const gone = old.map((r) => ({ ...r, id: `x${r.id}`, expires_at: '2026-12-02T00:00:00Z', created_at: r.created_at.replace('12-01', '11-30') }));
    requestRows = [...gone, ...old, { id: 'r21', band_id: 'b1', user_id: 'zoe', accepted_email: 'zoe@example.com', status: 'pending', expires_at: null, created_at: '2026-12-17T09:00:00Z' }];
    notifRows = [{ id: 'n21', user_id: 'admin-1', type: 'system', read: false, data: { kind: 'join_request', request_id: 'r21', name: 'Zoe Park', email: 'zoe@example.com', band_name: 'Velvet Static' } }];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    for (let i = 0; i < 20; i++) {
      // One card at a time (the one put off slides out first).
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'Decide later' })).toHaveLength(1), { timeout: 3000 });
      fireEvent.click(screen.getByRole('button', { name: 'Decide later' }));
      await settle();
    }
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Zoe Park wants to join Velvet Static' })).toBeTruthy(), { timeout: 3000 });
  }, 60_000);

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
    expect(onToast).toHaveBeenCalledWith('This request ended: its invite was used or canceled.', 'info');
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
    expect(onToast).toHaveBeenCalledWith('This request ended: its invite was used or canceled.', 'info');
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

  // Codex re-review 12-17 (#700) M8: expired rows must not fill the page.
  it('20 expired requests still pending do not hide a fresh one', async () => {
    const expired = Array.from({ length: 20 }, (_, i) => ({
      id: `old${i}`, band_id: 'b1', user_id: `u${i}`, accepted_email: `old${i}@example.com`, status: 'pending',
      expires_at: '2026-01-01T00:00:00Z', created_at: `2026-01-0${(i % 9) + 1}T00:00:00Z`,
    }));
    requestRows = [...expired, ...requestRows];
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
  });

  it('past the first page: once every card shown is put off, the next ones come', async () => {
    notifRows = [];
    requestRows = Array.from({ length: 21 }, (_, i) => ({
      id: `r${String(i).padStart(2, '0')}`, band_id: 'b1', user_id: `u${i}`, accepted_email: `p${String(i).padStart(2, '0')}@example.com`,
      status: 'pending', expires_at: null, created_at: `2026-12-16T10:${String(i).padStart(2, '0')}:00Z`,
    }));
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    for (let i = 0; i < 20; i++) {
      // The card on its way out is still in the page while the next comes in.
      const heading = screen.getByRole('heading', { name: `p${String(i).padStart(2, '0')}@example.com wants to join Velvet Static` });
      fireEvent.click(within(heading.closest('section')!).getByRole('button', { name: 'Decide later' }));
      await settle();
    }
    expect(screen.getByRole('heading', { name: 'p20@example.com wants to join Velvet Static' })).toBeTruthy();
  });

  // Codex re-review 12-17 (#700) item 5: never Approve without the band.
  it('no band name (lookup failed, no card): no card to approve', async () => {
    notifRows = [];
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull();
  });

  it('the inbox card names the band when the band lookup fails', async () => {
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
  });

  it('a request whose invite is gone does not come straight back in this session', async () => {
    const { InviteError } = await import('@/lib/services/invitations');
    decide.mockRejectedValue(new InviteError('invite_not_found', 'This invite is no longer valid.'));
    render(<JoinRequestsPrompt userId="admin-1" onToast={vi.fn()} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    await act(async () => { window.dispatchEvent(new Event('bw:refresh-invites')); });
    await settle();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull(), { timeout: 3000 });
    // And it stays gone after the exit animation (a reload would bring it back).
    await act(async () => { window.dispatchEvent(new Event('bw:refresh-invites')); });
    await settle();
    expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull();
  });

  // Codex re-review 2 (12-17, item 6): one request without a band name must
  // not hide another the inbox card fully names.
  it('the band lookup failing still offers the requests their cards name', async () => {
    requestRows = [
      { id: 'r0', band_id: 'b2', user_id: 'kim', accepted_email: 'kim@example.com', status: 'pending', expires_at: null, created_at: '2026-12-15T10:00:00Z' },
      ...requestRows,
    ];
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: /kim@example\.com/ })).toBeNull();
  });

  it('the unnamed one comes once the band lookup works again', async () => {
    requestRows = [
      { id: 'r0', band_id: 'b2', user_id: 'kim', accepted_email: 'kim@example.com', status: 'pending', expires_at: null, created_at: '2026-12-15T10:00:00Z' },
      ...requestRows,
    ];
    bandRows = [...bandRows, { id: 'b2', name: 'Harbor Lights' }];
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    const heading = screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' });
    bandsError = null;
    fireEvent.click(within(heading.closest('section')!).getByRole('button', { name: 'Decide later' }));
    await settle();
    expect(screen.getByRole('heading', { name: 'kim@example.com wants to join Harbor Lights' })).toBeTruthy();
  });

  // Codex re-review 3 (12-17, item 4): a refresh that answers late must
  // not bring back a card taken away meanwhile.
  it('a late refresh does not restore a request whose invite is gone', async () => {
    const { InviteError } = await import('@/lib/services/invitations');
    decide.mockRejectedValue(new InviteError('invite_not_found', 'This invite is no longer valid.'));
    render(<JoinRequestsPrompt userId="admin-1" onToast={vi.fn()} />);
    await settle();
    let release!: () => void;
    holdNext = { wait: new Promise<void>((r) => { release = r; }) };
    await act(async () => { window.dispatchEvent(new Event('bw:refresh-invites')); });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await settle();
    await act(async () => { release(); });
    await settle();
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull(), { timeout: 3000 });
    await settle();
    expect(screen.queryByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeNull();
  });

  // Codex re-review 3 (12-17, item 6): a full page of requests without a
  // band name must not hide a named one behind it.
  it('a page of unnamed requests (band lookup failed) does not hide a named one after it', async () => {
    const unnamed = Array.from({ length: 20 }, (_, i) => ({
      id: `x${String(i).padStart(2, '0')}`, band_id: 'b2', user_id: `u${i}`, accepted_email: `x${i}@example.com`,
      status: 'pending', expires_at: null, created_at: `2026-12-15T10:${String(i).padStart(2, '0')}:00Z`,
    }));
    requestRows = [...unnamed, ...requestRows];
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy();
  });

  // Codex re-review 4 (12-17, item 6): no page ceiling.
  it('a hundred unnamed requests (band lookup failed) do not hide a named one after them', async () => {
    const unnamed = Array.from({ length: 100 }, (_, i) => ({
      id: `x${String(i).padStart(3, '0')}`, band_id: 'b2', user_id: `u${i}`, accepted_email: `x${i}@example.com`,
      status: 'pending', expires_at: null, created_at: '2026-12-15T10:00:00Z', // all at the same moment: the id breaks the tie
    }));
    requestRows = [...unnamed, ...requestRows];
    bandsError = { message: 'Failed to fetch' };
    render(<JoinRequestsPrompt userId="admin-1" />);
    await settle();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Sam O. wants to join Velvet Static' })).toBeTruthy());
  });
});
