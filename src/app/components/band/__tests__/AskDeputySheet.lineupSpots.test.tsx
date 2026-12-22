import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@testing-library/react';

// Dec 20 feedback, block 5 H2 (lineup spots), "Find a sub":
//   195  cancelling a booked sub asks first, and a sub with no account is written to;
//   196  moving a sub to another spot is one step: when it fails, the first request stays;
//   197  a sub who said yes keeps the agreed fee: never shown as "not asked" while
//        the answers load, and nothing can be sent until they are in.
// Made-up band and people (New York area).

const list = vi.fn();
const listRequests = vi.fn();
const open = vi.fn();
const ping = vi.fn();
const cancelReq = vi.fn();
const moveReq = vi.fn();
const emailed = vi.fn();
const oldOff = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  listDeputyRequests: (...a: unknown[]) => listRequests(...a),
  openDeputyRequest: (...a: unknown[]) => open(...a),
  pingDeputyRequest: (...a: unknown[]) => ping(...a),
  cancelDeputyRequest: (...a: unknown[]) => cancelReq(...a),
  moveDeputyRequest: (...a: unknown[]) => moveReq(...a),
  emailedRequests: (...a: unknown[]) => emailed(...a),
  oldOffEmails: (...a: unknown[]) => oldOff(...a),
  deputiesUnavailable: () => false,
  deputyRequestsUnavailable: () => false,
  getEventCurrency: async () => ({ data: 'USD', error: null }),
  getDeputyRequestCurrency: async () => ({ data: 'USD', error: null }),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { AskDeputySheet } from '../AskDeputySheet';
import type { DeputyRequest } from '@/lib/services/deputies';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sat, Jan 23' };
const sam = { id: 'd1', band_id: 'b1', name: 'Sam Okafor', instrument: 'bass', phone: '+12015550123', email: null, notes: null, default_fee: 200, user_id: null };
const nina = { id: 'd2', band_id: 'b1', name: 'Nina Alvarez', instrument: 'bass', phone: '+12015550124', email: 'nina@example.com', notes: null, default_fee: 200, user_id: null };
const linked = { ...sam, id: 'd3', name: 'Luca T.', user_id: 'u-luca' };
const marta = { userId: 'm1', name: 'Marta C.', role: 'Bass', fee: null };
const request = (over: Partial<DeputyRequest>): DeputyRequest => ({
  id: 'r1',
  event_id: 'e1',
  deputy_id: 'd1',
  deputy_name: 'Sam Okafor',
  replaces_user_id: 'm1',
  role: 'Bass',
  fee_offered: 300,
  currency: 'USD',
  token: 't'.repeat(64),
  status: 'available',
  reply_note: null,
  responded_at: '2027-01-02T10:00:00Z',
  created_at: '2027-01-02T09:00:00Z',
  ...over,
});

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [sam], error: null });
  listRequests.mockReset().mockResolvedValue({ data: [], error: null });
  open.mockReset().mockResolvedValue({ data: { id: 'r9', token: 'n'.repeat(64), status: 'pending' }, error: null });
  ping.mockReset().mockResolvedValue({ data: 'sent', error: null });
  cancelReq.mockReset().mockResolvedValue({ error: null });
  moveReq.mockReset().mockResolvedValue({ data: { id: 'r2', token: 'm'.repeat(64), status: 'pending' }, error: null });
  emailed.mockReset().mockResolvedValue(new Set());
  // One had "off" already and was told "on" by hand since: read before, passed on after.
  oldOff.mockReset().mockResolvedValue(new Map([['r1', '1']]));
  opened.urls.length = 0;
});

describe('195: cancelling a booked sub asks first', () => {
  it('one tap on Cancel request of a booking cancels nothing: it asks, and Keep leaves it', async () => {
    listRequests.mockResolvedValue({ data: [request({})], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Sam Okafor’s booking?' });
    expect(cancelReq).not.toHaveBeenCalled();
    // Sam has no account and no email: the band tells him.
    expect(within(ask).getByText('Sam Okafor has no account: tell them yourself.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Keep Sam Okafor' }));
    });
    expect(cancelReq).not.toHaveBeenCalled();
  });

  it('Cancel and write: the booking is cancelled, then the message to Sam is ready', async () => {
    listRequests.mockResolvedValue({ data: [request({})], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Sam Okafor’s booking?' });
    listRequests.mockResolvedValue({ data: [request({ status: 'cancelled' })], error: null });
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel and write to Sam Okafor' }));
    });
    await waitFor(() => expect(cancelReq).toHaveBeenCalledWith('r1'));
    const write = await screen.findByRole('group', { name: 'Message Sam Okafor' });
    fireEvent.click(within(write).getByRole('button', { name: 'Text message' }));
    expect(opened.urls).toHaveLength(1);
    expect(decodeURIComponent(opened.urls[0])).toContain('we no longer need a sub for "Rooftop Session" (Sat, Jan 23)');
  });

  it('a sub with an email on file is emailed by the server', async () => {
    list.mockResolvedValue({ data: [nina], error: null });
    listRequests.mockResolvedValue({ data: [request({ id: 'r1', deputy_id: 'd2', deputy_name: 'Nina Alvarez' })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const askNina = await screen.findByRole('dialog', { name: 'Cancel Nina Alvarez’s booking?' });
    expect(within(askNina).getByText('Nina Alvarez has no account: after cancelling, you’ll see whether we emailed them. The spot opens again.')).toBeTruthy();
    expect(within(askNina).getByRole('button', { name: 'Cancel booking' })).toBeTruthy();
  });

  // Review of #736, M3: a limit or a changed address can hold our email back.
  it.each([
    ['not emailed: the admin is told, with the message ready', [] as string[], true],
    ['emailed by us: nothing for the admin to do', ['r1'], false],
  ])('a sub with an email, %s', async (_name, told, panel) => {
    emailed.mockResolvedValue(new Set(told));
    list.mockResolvedValue({ data: [nina], error: null });
    listRequests.mockResolvedValue({ data: [request({ deputy_id: 'd2', deputy_name: 'Nina Alvarez' })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Nina Alvarez’s booking?' });
    listRequests.mockResolvedValue({ data: [request({ deputy_id: 'd2', status: 'cancelled' })], error: null });
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel booking' }));
    });
    await waitFor(() => expect(emailed).toHaveBeenCalledWith(['r1'], new Map([['r1', '1']])));
    expect(!!screen.queryByText('Booking cancelled. Nina Alvarez doesn’t know yet: send them a message.')).toBe(panel);
    expect(!!screen.queryByRole('group', { name: 'Message Nina Alvarez' })).toBe(panel);
  });

  it('a sub on BandWith is told in the app', async () => {
    list.mockResolvedValue({ data: [linked], error: null });
    listRequests.mockResolvedValue({ data: [request({ id: 'r3', deputy_id: 'd3', deputy_name: 'Luca T.' })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Luca T.’s booking?' });
    expect(within(ask).getByText('We tell Luca T. in the app, and the spot opens again.')).toBeTruthy();
  });
});

describe('196: moving a sub to this spot never loses the first request', () => {
  it('the move is one call; when it fails Pat keeps the first spot, with Try again', async () => {
    list.mockResolvedValue({ data: [{ ...sam, name: 'Pat Moreno' }], error: null });
    listRequests.mockResolvedValue({ data: [request({ status: 'pending', deputy_name: 'Pat Moreno', replaces_user_id: 'm1', fee_offered: 150 })], error: null });
    moveReq.mockResolvedValue({ data: null, error: { message: 'boom', code: 'XX000' } });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={{ userId: 'm2', name: 'Jonah R.', role: 'Bass', fee: null }} />);
    const move = await screen.findByRole('button', { name: 'Ask for this spot instead' });
    await act(async () => {
      fireEvent.click(move);
    });
    await waitFor(() => expect(moveReq).toHaveBeenCalledTimes(1));
    expect(moveReq.mock.calls[0][0]).toMatchObject({ requestId: 'r1', replacesUserId: 'm2', role: 'Bass' });
    expect(cancelReq).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
    expect(await screen.findByText('Not moved. Pat Moreno keeps the first spot.')).toBeTruthy();
    moveReq.mockResolvedValue({ data: { id: 'r2', token: 'm'.repeat(64), status: 'pending' }, error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    await waitFor(() => expect(moveReq).toHaveBeenCalledTimes(2));
  });
});

describe('L3: "Will confirm later" asks first too', () => {
  it('one tap on Cancel request of a "will confirm later" cancels nothing: it asks', async () => {
    listRequests.mockResolvedValue({ data: [request({ status: 'maybe', fee_offered: 300 })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel request' }));
    const ask = await screen.findByRole('dialog', { name: 'Cancel Sam Okafor’s request?' });
    expect(cancelReq).not.toHaveBeenCalled();
    expect(within(ask).getByText('Sam Okafor said they’ll confirm later.')).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(ask).getByRole('button', { name: 'Cancel and write to Sam Okafor' }));
    });
    await waitFor(() => expect(cancelReq).toHaveBeenCalledWith('r1'));
  });

  it('a request not answered yet still goes in one tap', async () => {
    listRequests.mockResolvedValue({ data: [request({ status: 'pending', responded_at: null })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    const cancelButton = await screen.findByRole('button', { name: 'Cancel request' });
    await act(async () => {
      fireEvent.click(cancelButton);
    });
    await waitFor(() => expect(cancelReq).toHaveBeenCalledWith('r1'));
    expect(screen.queryByRole('dialog', { name: /Cancel Sam Okafor’s/ })).toBeNull();
  });

  it('M3: an asked sub with no account (a moved one is asked again) not emailed by us: the message is ready', async () => {
    listRequests.mockResolvedValue({ data: [request({ status: 'pending', responded_at: null })], error: null });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    const cancelButton = await screen.findByRole('button', { name: 'Cancel request' });
    await act(async () => {
      fireEvent.click(cancelButton);
    });
    expect(await screen.findByRole('group', { name: 'Message Sam Okafor' })).toBeTruthy();
  });
});

describe('197: the agreed fee stays', () => {
  it('while the answers load, a sub is not shown as never asked and nothing can be sent', async () => {
    let answer: (v: unknown) => void = () => {};
    listRequests.mockReturnValue(new Promise((r) => { answer = r; }));
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    await screen.findByText('Sam Okafor');
    expect(screen.getByText('Checking their answers…')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
    await act(async () => {
      answer({ data: [request({})], error: null });
    });
    expect(await screen.findByText('$300 agreed')).toBeTruthy();
    // As drawn (D): "Accepted", then the fee agreed.
    expect(screen.getByText('Accepted')).toBeTruthy();
    expect(screen.queryByText('Available')).toBeNull();
    // A yes: the buttons send the recap, never a new request.
    expect(screen.getByText('Send recap')).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });

  it("answers that couldn't load: an error with Try again, never the buttons of a sub not asked", async () => {
    listRequests.mockResolvedValue({ data: [], error: { message: 'Failed to fetch', code: '' } });
    render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={marta} />);
    expect(await screen.findByText('Couldn’t load the subs’ answers, so nothing can be sent yet.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'WhatsApp' })).toBeNull();
    listRequests.mockResolvedValue({ data: [request({})], error: null });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    });
    expect(await screen.findByText('$300 agreed')).toBeTruthy();
  });
});
