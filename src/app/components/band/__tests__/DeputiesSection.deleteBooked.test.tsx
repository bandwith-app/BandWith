import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react';

// Dec 20 feedback, case 193: deleting a sub who is booked or asked for gigs
// to come said only "removed from the band's list". The admin now sees those
// gigs before deleting; the sub is told (in the app, by our email, or by the
// admin's message when we have only a phone) and the spots open again.
// Made-up band and people (New York area).

const list = vi.fn();
const live = vi.fn();
const del = vi.fn();
const emailed = vi.fn();
const oldOff = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  listDeputyLiveGigs: (...a: unknown[]) => live(...a),
  deleteDeputy: (...a: unknown[]) => del(...a),
  getDeputy: vi.fn(),
  saveDeputy: vi.fn(),
  emailedRequests: (...a: unknown[]) => emailed(...a),
  oldOffEmails: (...a: unknown[]) => oldOff(...a),
  deputiesUnavailable: () => false,
}));
const rehearsalsOf = vi.fn();
vi.mock('@/lib/services/rehearsalSubs', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalSubs')>()),
  subRehearsalsOfGigs: (...a: unknown[]) => rehearsalsOf(...a),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { DeputiesSection } from '../DeputiesSection';

const base = { band_id: 'b1', instrument: 'bass', notes: null, default_fee: 200 };
const gigs = [
  { requestId: 'r1', eventId: 'e1', title: 'Club night', date: '2027-01-15', status: 'available' },
  { requestId: 'r2', eventId: 'e2', title: 'Rooftop Session', date: '2027-01-23', status: 'pending' },
];

beforeEach(() => {
  list.mockReset();
  live.mockReset().mockResolvedValue({ data: gigs, error: null });
  del.mockReset().mockResolvedValue({ error: null });
  emailed.mockReset().mockResolvedValue(new Set());
  // One had "off" already and was told "on" by hand since: read before, passed on after.
  oldOff.mockReset().mockResolvedValue(new Map([['r1', '1']]));
  opened.urls.length = 0;
  rehearsalsOf.mockReset().mockResolvedValue(new Map());
});

describe('193: deleting a sub with gigs to come', () => {
  it('a sub with only a phone: the gigs are listed, and after deleting the message to them is ready', async () => {
    list.mockResolvedValue({ data: [{ ...base, id: 'd1', name: 'Sam Okafor', phone: '+12015550123', email: null, user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Sam Okafor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    const gigsList = await screen.findByRole('list', { name: 'Gigs Sam Okafor is booked or asked for' });
    expect(within(gigsList).getByText('Club night')).toBeTruthy();
    expect(within(gigsList).getByText('Booked')).toBeTruthy();
    expect(within(gigsList).getByText('Rooftop Session')).toBeTruthy();
    expect(screen.getByText('Sam Okafor has no account: after deleting, send them the message below. The spots open again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete and tell Sam Okafor' }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('d1', 'b1'));
    const write = await screen.findByRole('group', { name: 'Message Sam Okafor' });
    expect(within(write).getByRole('button', { name: 'WhatsApp' })).toBeTruthy();
    fireEvent.click(within(write).getByRole('button', { name: 'Text message' }));
    expect(opened.urls).toHaveLength(1);
    const sent = decodeURIComponent(opened.urls[0]);
    expect(sent).toMatch(/^sms:\+12015550123/);
    expect(sent).toContain('"Club night" (');
    expect(sent).toContain('"Rooftop Session" (');
  });

  it('#743 R2-7: a gig’s rehearsal is said in the gig’s line of the message, not as a gig', async () => {
    live.mockResolvedValue({ data: [...gigs, { requestId: 'r3', eventId: 'e-reh', title: 'Band rehearsal', date: '2027-01-12', status: 'available' }], error: null });
    rehearsalsOf.mockResolvedValue(new Map([['e-reh', 'e1']]));
    list.mockResolvedValue({ data: [{ ...base, id: 'd1', name: 'Sam Okafor', phone: '+12015550123', email: null, user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Sam Okafor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    await screen.findByRole('list', { name: 'Gigs Sam Okafor is booked or asked for' });
    fireEvent.click(screen.getByRole('button', { name: 'Delete and tell Sam Okafor' }));
    const write = await screen.findByRole('group', { name: 'Message Sam Okafor' });
    fireEvent.click(within(write).getByRole('button', { name: 'Text message' }));
    const sent = decodeURIComponent(opened.urls[0]);
    expect(sent).toContain('Their rehearsals are off for you too.');
    expect(sent).not.toContain('"Band rehearsal"');
  });

  it('a sub with an email: nothing is promised before; Keep deletes nothing', async () => {
    list.mockResolvedValue({ data: [{ ...base, id: 'd2', name: 'Nina Alvarez', phone: null, email: 'nina@example.com', user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Alvarez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    expect(await screen.findByText('Nina Alvarez has no account: after deleting, you’ll see whether we emailed them. The spots open again.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(del).not.toHaveBeenCalled();
  });

  it('M3: a sub we did not email: after deleting, the message with the booked and the asked gig', async () => {
    list.mockResolvedValue({ data: [{ ...base, id: 'd2', name: 'Nina Alvarez', phone: null, email: 'nina@example.com', user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Alvarez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    await screen.findByRole('list', { name: 'Gigs Nina Alvarez is booked or asked for' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete/ }));
    const write = await screen.findByRole('group', { name: 'Message Nina Alvarez' });
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2'], new Map([['r1', '1']]));
    fireEvent.click(within(write).getByRole('button', { name: 'Email' }));
    const sent = decodeURIComponent(opened.urls[0]);
    expect(sent).toContain('"Club night" (');
    expect(sent).toContain('"Rooftop Session" (');
  });

  it('M3: a sub we emailed: the sheet just closes', async () => {
    emailed.mockResolvedValue(new Set(['r1', 'r2']));
    list.mockResolvedValue({ data: [{ ...base, id: 'd2', name: 'Nina Alvarez', phone: null, email: 'nina@example.com', user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Alvarez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    await screen.findByRole('list', { name: 'Gigs Nina Alvarez is booked or asked for' });
    fireEvent.click(screen.getByRole('button', { name: /^Delete/ }));
    await waitFor(() => expect(del).toHaveBeenCalledWith('d2', 'b1'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByRole('group', { name: 'Message Nina Alvarez' })).toBeNull();
  });

  it('H1: a sub with an email who never answered is not emailed: their link just closes', async () => {
    live.mockResolvedValue({ data: [gigs[1]], error: null });
    list.mockResolvedValue({ data: [{ ...base, id: 'd2', name: 'Nina Alvarez', phone: null, email: 'nina@example.com', user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Nina Alvarez/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    expect(await screen.findByText('Nina Alvarez hasn’t answered yet: their reply link closes. The spots open again.')).toBeTruthy();
    expect(screen.queryByText(/We email Nina Alvarez/)).toBeNull();
  });

  it('L8: an older answer arriving late never replaces the newer one', async () => {
    let late: (v: unknown) => void = () => {};
    live.mockImplementationOnce(() => new Promise((r) => { late = r; })).mockResolvedValue({ data: [], error: null });
    list.mockResolvedValue({ data: [{ ...base, id: 'd1', name: 'Sam Okafor', phone: '+12015550123', email: null, user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Sam Okafor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete sub' }));
    expect(await screen.findByText("Sam Okafor is removed from the band's list. You can add them again later.")).toBeTruthy();
    await act(async () => {
      late({ data: gigs, error: null });
    });
    expect(screen.queryByText('Club night')).toBeNull();
    expect(screen.getByText("Sam Okafor is removed from the band's list. You can add them again later.")).toBeTruthy();
  });

  it('a sub on BandWith is told in the app', async () => {
    list.mockResolvedValue({ data: [{ ...base, id: 'd3', name: 'Luca T.', phone: '+12015550125', email: null, user_id: 'u-luca' }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Luca T\./ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    expect(await screen.findByText('We tell Luca T. in the app. The spots open again.')).toBeTruthy();
  });

  it("gigs that can't be read: no Delete until they are, never an empty list", async () => {
    live.mockResolvedValue({ data: [], error: { message: 'Failed to fetch' } });
    list.mockResolvedValue({ data: [{ ...base, id: 'd1', name: 'Sam Okafor', phone: '+12015550123', email: null, user_id: null }], error: null });
    render(<DeputiesSection bandId="b1" bandName="The Hudson Line" />);
    fireEvent.click(await screen.findByRole('button', { name: /Sam Okafor/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete sub' }));
    expect(await screen.findByText('Couldn’t check Sam Okafor’s gigs.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Delete/ })).toBeNull();
  });
});
