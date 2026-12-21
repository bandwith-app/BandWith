import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

// Dec 20 feedback, case 194: the gig moved, and Sam (booked, no account) was
// never told: subs on BandWith hear it in the app, Sam only by the admin's
// message. After a new date, time or place is saved, the booked subs with no
// account are listed with the message ready. Made-up band and people.

const list = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { TellSubsSheet, gigChangeForSubs, subsToTell } from '../TellSubsSheet';
import type { DeputyRequest } from '@/lib/services/deputies';

const sam = { id: 'd1', band_id: 'b1', name: 'Sam Okafor', instrument: 'bass', phone: '+12015550123', email: null, notes: null, default_fee: 200, user_id: null };
const luca = { ...sam, id: 'd2', name: 'Luca T.', user_id: 'u-luca' };
const ivo = { ...sam, id: 'd3', name: 'Ivo M.', phone: null, email: 'ivo@example.com' };
const req = (over: Partial<DeputyRequest>): DeputyRequest => ({
  id: 'r1', event_id: 'e1', deputy_id: 'd1', deputy_name: 'Sam Okafor', replaces_user_id: 'm1', role: 'Bass', fee_offered: 300, currency: 'USD',
  token: 't'.repeat(64), status: 'available', reply_note: null, responded_at: null, created_at: '2027-01-02T09:00:00Z', ...over,
});
const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Rooftop Session', dateLabel: 'Sun, Jan 24, 2027', timeLabel: '9:00 PM', venue: 'Westlight, Brooklyn' };

beforeEach(() => {
  list.mockReset().mockResolvedValue({ data: [sam, luca, ivo], error: null });
  opened.urls.length = 0;
});

describe('194: booked subs with no account are told of a change', () => {
  it('only a new date, time or place asks to tell them', () => {
    expect(gigChangeForSubs({ event_date: '2027-01-24' })).toBe(true);
    expect(gigChangeForSubs({ start_time: '21:00' })).toBe(true);
    expect(gigChangeForSubs({ venue_name: 'Westlight' })).toBe(true);
    expect(gigChangeForSubs({ title: 'Rooftop' })).toBe(false);
    expect(gigChangeForSubs(null)).toBe(false);
  });

  it('lists booked subs without an account; asked-only and on-BandWith subs are not listed', async () => {
    const { data, error } = await subsToTell('b1', [
      req({}),
      req({ id: 'r2', deputy_id: 'd2', deputy_name: 'Luca T.' }),
      req({ id: 'r3', deputy_id: 'd3', deputy_name: 'Ivo M.', status: 'pending' }),
    ]);
    expect(error).toBeNull();
    expect(data.map((s) => s.deputy.name)).toEqual(['Sam Okafor']);
  });

  it('a subs list that cannot be read is an error, never "nobody to tell"', async () => {
    list.mockResolvedValue({ data: [], error: { message: 'Failed to fetch' } });
    const { error } = await subsToTell('b1', [req({})]);
    expect(error).toBeTruthy();
  });

  it('the sheet says Sam has no account and the message carries the new date', () => {
    render(<TellSubsSheet open onClose={() => {}} ctx={ctx} subs={[{ deputy: sam, request: req({}) }]} />);
    expect(screen.getByText('Sam Okafor has no account. Send them the change.')).toBeTruthy();
    const group = screen.getByRole('group', { name: 'Message Sam Okafor' });
    fireEvent.click(within(group).getByRole('button', { name: 'Text message' }));
    const body = decodeURIComponent(opened.urls[0]);
    expect(body).toMatch(/^sms:\+12015550123/);
    expect(body).toContain('"Rooftop Session" has changed');
    expect(body).toContain('Sun, Jan 24, 2027 · 9:00 PM');
    expect(body).toContain('$300');
  });
});
