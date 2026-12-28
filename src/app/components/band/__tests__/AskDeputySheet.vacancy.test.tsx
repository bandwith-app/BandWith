import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';

// Final total audit #10: two guitarists declined the same gig. Pat was asked to
// replace the first; "Find a sub" for the second must not reuse Pat's request
// (its yes would book the first spot). Pat's request is moved to this spot only
// when the admin says so, and never once Pat said yes to the first.
// Made-up band and people (New York).

const list = vi.fn();
const listRequests = vi.fn();
const open = vi.fn();
const ping = vi.fn();
const cancelReq = vi.fn();
const moveReq = vi.fn();
const saveSub = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  listDeputyRequests: (...a: unknown[]) => listRequests(...a),
  openDeputyRequest: (...a: unknown[]) => open(...a),
  pingDeputyRequest: (...a: unknown[]) => ping(...a),
  cancelDeputyRequest: (...a: unknown[]) => cancelReq(...a),
  moveDeputyRequest: (...a: unknown[]) => moveReq(...a),
  saveDeputy: (...a: unknown[]) => saveSub(...a),
  deputiesUnavailable: () => false,
  deputyRequestsUnavailable: () => false,
  getEventCurrency: async () => ({ data: 'USD', error: null }),
  getDeputyRequestCurrency: async () => ({ data: 'USD', error: null }),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { AskDeputySheet } from '../AskDeputySheet';
import type { DeputyRequest } from '@/lib/services/deputies';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Brooklyn Bowl', dateLabel: 'Fri, Jan 15' };
const pat = { id: 'd1', band_id: 'b1', name: 'Pat Moreno', instrument: 'guitar', phone: '+12125550123', email: null, notes: null, default_fee: 150, user_id: 'u-pat' };
const second = { userId: 'm2', name: 'Jonah R.', role: 'Guitar', fee: null };
const request = (over: Partial<DeputyRequest>): DeputyRequest => ({
  id: 'r1',
  event_id: 'e1',
  deputy_id: 'd1',
  deputy_name: 'Pat Moreno',
  replaces_user_id: 'm1',
  role: 'Guitar',
  fee_offered: 150,
  currency: 'USD',
  token: 't'.repeat(64),
  status: 'pending',
  reply_note: null,
  responded_at: null,
  created_at: '2027-01-02T10:00:00Z',
  ...over,
});

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [pat], error: null });
  listRequests.mockReset();
  open.mockReset().mockResolvedValue({ data: { id: 'r1', token: 't'.repeat(64), status: 'pending' }, error: null });
  ping.mockReset().mockResolvedValue({ data: 'sent', error: null });
  cancelReq.mockReset().mockResolvedValue({ error: null });
  moveReq.mockReset().mockResolvedValue({ data: { id: 'r2', token: 'n'.repeat(64), status: 'pending' }, error: null });
  opened.urls.length = 0;
});

describe('Find a sub for a second spot (final total audit #10)', () => {
  it('a sub already asked for another spot: nothing goes out until the admin moves the request here', async () => {
    listRequests.mockResolvedValue({ data: [request({})], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    await screen.findByText('Asked for another musician’s spot on this gig.');
    // No reuse of the first spot's request: no in-app ping, no message with its link.
    expect(screen.queryByRole('button', { name: /in the app/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Copy link' })).toBeNull();
    expect(ping).not.toHaveBeenCalled();
    expect(opened.urls).toEqual([]);

    listRequests.mockResolvedValue({ data: [request({ replaces_user_id: 'm2' })], error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ask for this spot instead' }));
    });
    // 292 (case 196): one server call moves it; nothing is cancelled or opened apart.
    await waitFor(() => expect(moveReq).toHaveBeenCalledTimes(1));
    expect(moveReq.mock.calls[0][0]).toMatchObject({ requestId: 'r1', replacesUserId: 'm2', role: 'Guitar' });
    expect(open).not.toHaveBeenCalled();
    // Moved here: the usual buttons are back for this spot.
    await screen.findByRole('button', { name: /in the app/ });
    expect(screen.queryByText('Asked for another musician’s spot on this gig.')).toBeNull();
  });

  it('a sub who said yes to the other spot is never moved from here', async () => {
    listRequests.mockResolvedValue({ data: [request({ status: 'available' })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    await screen.findByText('They said yes to that spot. Cancel that request first to ask them for this one.');
    expect(screen.queryByRole('button', { name: 'Ask for this spot instead' })).toBeNull();
    expect(screen.queryByRole('button', { name: /in the app/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
    expect(open).not.toHaveBeenCalled();
    expect(ping).not.toHaveBeenCalled();
  });

  it('the same spot: the request is reused as before', async () => {
    listRequests.mockResolvedValue({ data: [request({ replaces_user_id: 'm2' })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    fireEvent.click(await screen.findByRole('button', { name: /in the app/ }));
    await waitFor(() => expect(ping).toHaveBeenCalledWith('r1'));
    expect(open).not.toHaveBeenCalled();
  });

  // Codex final F1/F4: the request moved here never keeps the other spot's $350 or part
  // (292: the server opens a fresh request for this spot with what is sent here).
  it('moving here starts a fresh request: the other spot’s fee and part are not carried over', async () => {
    const patNoUsual = { ...pat, default_fee: null };
    list.mockResolvedValue({ data: [patNoUsual], error: null });
    listRequests.mockResolvedValue({ data: [request({ fee_offered: 350 })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={{ ...second, role: null }} />);
    const move = await screen.findByRole('button', { name: 'Ask for this spot instead' });
    await act(async () => {
      fireEvent.click(move);
    });
    await waitFor(() => expect(moveReq).toHaveBeenCalledTimes(1));
    expect(moveReq.mock.calls[0][0]).toMatchObject({ requestId: 'r1', replacesUserId: 'm2', role: null, fee: null });
    expect(cancelReq).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('the move fails: nothing is moved, the first request stays', async () => {
    moveReq.mockResolvedValue({ data: null, error: new Error('offline') });
    listRequests.mockResolvedValue({ data: [request({})], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    const move = await screen.findByRole('button', { name: 'Ask for this spot instead' });
    await act(async () => {
      fireEvent.click(move);
    });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(cancelReq).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });
});

/** B6 (walk of Dec 27): the guitarist said no; the sheet listed a bassist, a drummer and a keys player, with no way to add a guitarist. */
describe('Find a sub: the right instrument, or a way to add one', () => {
  const bass = { ...pat, id: 'd2', name: 'Bo Lind', instrument: 'Bass', user_id: null };
  const names = () => screen.getAllByRole('listitem').map((li) => (/Pat Moreno|Bo Lind/.exec(li.textContent || '') ?? [''])[0]);

  it('who plays the part is first', async () => {
    list.mockResolvedValue({ data: [bass, pat], error: null });
    listRequests.mockResolvedValue({ data: [], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    await screen.findByText('Pat Moreno');
    expect(names()).toEqual(['Pat Moreno', 'Bo Lind']);
    expect(screen.queryByText('No sub for Guitar yet.')).toBeNull();
  });

  it('nobody does: said, and "Add a sub" adds one for that part, back in the list', async () => {
    list.mockResolvedValue({ data: [bass], error: null });
    listRequests.mockResolvedValue({ data: [], error: null });
    saveSub.mockResolvedValue({ error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={second} />);
    expect(await screen.findByText('No sub for Guitar yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add a sub' }));
    expect((await screen.findByLabelText('Instrument') as HTMLInputElement).value).toBe('Guitar');
    fireEvent.change(screen.getByLabelText(/^Name/), { target: { value: 'Pat Moreno' } });
    list.mockResolvedValue({ data: [bass, pat], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Add sub' }));
    await waitFor(() => expect(saveSub).toHaveBeenCalledWith('b1', expect.objectContaining({ name: 'Pat Moreno', instrument: 'Guitar' })));
    await waitFor(() => expect(names()).toEqual(['Pat Moreno', 'Bo Lind']));
  });
});
