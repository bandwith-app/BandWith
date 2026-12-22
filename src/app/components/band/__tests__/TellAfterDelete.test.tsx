import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';

// Review of #736, M3: after a gig is deleted, the booked subs our email did
// not reach are listed; the others are not. Made-up band (New York area).

const emailed = vi.fn();
const requests = vi.fn();
const list = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  emailedRequests: (...a: unknown[]) => emailed(...a),
  listDeputyRequests: (...a: unknown[]) => requests(...a),
  listDeputies: (...a: unknown[]) => list(...a),
}));

import { TellAfterDeleteHost, armTellAfterDelete, fireTellAfterDelete, readSubsBeforeCancel } from '../TellAfterDelete';
import type { SubToTell } from '../TellSubsSheet';

const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sat, Jan 23' };
const sub = (id: string, name: string) =>
  ({ deputy: { id: `d-${id}`, name, email: `${id}@example.com`, phone: null }, request: { id, fee_offered: null, token: null, role: null } }) as unknown as SubToTell;

beforeEach(() => emailed.mockReset());

describe('M3: deleting a gig', () => {
  it('lists only the subs not emailed, after this gig is deleted', async () => {
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor'), sub('r2', 'Nina Alvarez')] });
    await act(() => fireTellAfterDelete('another-gig'));
    expect(emailed).not.toHaveBeenCalled();
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledWith(['r1', 'r2']);
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    expect(screen.queryByText(/Nina Alvarez/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByText(/Sam Okafor/)).toBeNull());
  });

  it('everyone emailed, or nobody to email: no sheet', async () => {
    emailed.mockResolvedValue(new Set(['r1']));
    render(<TellAfterDeleteHost />);
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [sub('r1', 'Sam Okafor')] });
    await act(() => fireTellAfterDelete('e1'));
    armTellAfterDelete({ eventId: 'e1', ctx, subs: [] });
    await act(() => fireTellAfterDelete('e1'));
    expect(emailed).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

// #731 with #736: Cancel gig (75) keeps the gig; its booked subs still hear it is off (194).
describe('cancelling a gig', () => {
  const deputy = (id: string, name: string, extra: object = {}) => ({ id, name, email: null, phone: null, user_id: null, ...extra });
  const request = (id: string, deputy_id: string, status = 'available') => ({ id, deputy_id, status, closed_reason: null, fee_offered: null, token: null, role: null });
  const booked = () => {
    requests.mockResolvedValue({ data: [request('r1', 'd1'), request('r2', 'd2'), request('r3', 'd3'), request('r4', 'd4', 'declined')], error: null });
    list.mockResolvedValue({
      data: [
        deputy('d1', 'Sam Okafor'), // no address
        deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' }), // our email
        deputy('d3', 'Leo Park', { user_id: 'u-leo' }), // an account: the app tells them
        deputy('d4', 'Ivy Chen'), // said no
      ],
      error: null,
    });
  };

  it('lists the subs our email did not reach once it is off, and says so (no toast over the sheet)', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r2']));
    render(<TellAfterDeleteHost />);
    const tell = await readSubsBeforeCancel(ctx);
    expect(emailed).not.toHaveBeenCalled(); // decided only once the gig is off
    let said = '';
    await act(async () => { said = await tell(); });
    expect(said).toBe('asked');
    expect(await screen.findByText('We didn’t email Sam Okafor. Tell them the gig is off.')).toBeTruthy();
    for (const n of [/Nina Alvarez/, /Leo Park/, /Ivy Chen/]) expect(screen.queryByText(n)).toBeNull();
  });

  it('everyone reached: no sheet, so the toast has its Undo; unread is never "nobody to tell"', async () => {
    booked();
    emailed.mockResolvedValue(new Set(['r1', 'r2']));
    list.mockResolvedValue({ data: [deputy('d2', 'Nina Alvarez', { email: 'nina@example.com' })], error: null });
    render(<TellAfterDeleteHost />);
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('none');
    requests.mockResolvedValue({ data: [], error: { message: 'x' } });
    expect(await (await readSubsBeforeCancel(ctx))()).toBe('unread');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
