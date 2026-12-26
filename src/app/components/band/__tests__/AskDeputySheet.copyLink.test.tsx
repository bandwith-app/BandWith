import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

// 2.0: a leader who writes on another app copies the link first: nothing has to be opened
// before it, and a sub with no phone and no email can be asked too.
const list = vi.fn();
const listRequests = vi.fn();
const open = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputies: (...a: unknown[]) => list(...a),
  listDeputyRequests: (...a: unknown[]) => listRequests(...a),
  openDeputyRequest: (...a: unknown[]) => open(...a),
  deputiesUnavailable: () => false,
  deputyRequestsUnavailable: (e: unknown) => e === 'NO_084',
  getEventCurrency: async () => ({ data: 'USD', error: null }),
}));
const opened = vi.hoisted(() => ({ urls: [] as string[] }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn(async (u: string) => { opened.urls.push(u); }) }));

import { AskDeputySheet } from '../AskDeputySheet';
import { deputyReplyUrl } from '@/lib/services/deputies';

const TOKEN = 't'.repeat(64);
const ctx = { bandId: 'b1', bandName: 'The Hudson Line', eventId: 'e1', eventTitle: 'Brooklyn Bowl', dateLabel: 'Fri, Jan 15' };
const sam = { id: 'd1', band_id: 'b1', name: 'Sam', instrument: 'bass', phone: '+12015550100', email: null, notes: null, default_fee: 120, user_id: null };
const bare = { ...sam, id: 'd2', name: 'Riley', phone: null };
const sheet = () => render(<AskDeputySheet open onClose={() => {}} ctx={ctx} member={{ userId: 'm1', name: 'Marta', role: 'Bass' }} />);
const row = async (name: string) => within((await screen.findByText(name)).closest('li')!);
const written = vi.fn();

describe('Find a sub: Copy link, before anything is sent', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [sam, bare], error: null });
    listRequests.mockReset().mockResolvedValue({ data: [], error: null });
    open.mockReset().mockResolvedValue({ data: { id: 'r1', token: TOKEN }, error: null });
    written.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: written } });
    opened.urls.length = 0;
  });

  it.each(['Sam', 'Riley'])('%s: the request is made and its link copied; no other app opens', async (name) => {
    sheet();
    const r = await row(name);
    const button = await r.findByRole('button', { name: 'Copy link' });
    expect(button.className).toContain('min-h-[44px]');
    fireEvent.click(button);
    await waitFor(() => expect(written).toHaveBeenCalledWith(deputyReplyUrl(TOKEN)));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toMatchObject({ eventId: 'e1', deputyId: name === 'Sam' ? 'd1' : 'd2', replacesUserId: 'm1', role: 'Bass', fee: 120 });
    expect(opened.urls).toEqual([]);
    expect(await r.findByRole('button', { name: 'Link copied' })).toBeTruthy();
  });

  it('a fee that is not a number makes no request', async () => {
    sheet();
    const r = await row('Sam');
    fireEvent.change(await screen.findByLabelText('Fee offered'), { target: { value: 'abc' } });
    fireEvent.click(await r.findByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Use a number, like 150.')).toBeTruthy();
    expect(open).not.toHaveBeenCalled();
  });

  it('the request that can’t be made says so, and copies nothing', async () => {
    open.mockResolvedValue({ data: null, error: new Error('offline') });
    sheet();
    fireEvent.click(await (await row('Sam')).findByRole('button', { name: 'Copy link' }));
    expect(await screen.findByText('Could not create the request. Try again.')).toBeTruthy();
    expect(written).not.toHaveBeenCalled();
  });

  it('already asked: the same link, no second request', async () => {
    listRequests.mockResolvedValue({ data: [{ id: 'r9', event_id: 'e1', deputy_id: 'd1', status: 'pending', token: 'z'.repeat(64), replaces_user_id: 'm1', created_at: '2026-11-01T00:00:00Z' }], error: null });
    sheet();
    const r = await row('Sam');
    await r.findByRole('button', { name: 'Cancel request' });
    fireEvent.click(r.getByRole('button', { name: 'Copy link' }));
    await waitFor(() => expect(written).toHaveBeenCalledWith(deputyReplyUrl('z'.repeat(64))));
    expect(open).not.toHaveBeenCalled();
  });

  it('no links on this server: nothing to copy', async () => {
    listRequests.mockResolvedValue({ data: [], error: 'NO_084' });
    sheet();
    const r = await row('Sam');
    await r.findByRole('button', { name: /WhatsApp/ });
    expect(r.queryByRole('button', { name: 'Copy link' })).toBeNull();
  });
});
