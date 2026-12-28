/**
 * Plan F4: a member opens "My money" from their own member page, next to
 * the "Paid this year" tile. Not on another member's page, admin or not:
 * it is the signed-in person's money.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const stats = vi.hoisted(() => ({ sent: 0, before: [] as object[], statement: { data: [] as object[], error: null as Error | null } }));
vi.mock('@/lib/services/payouts', async (orig) => ({ ...(await orig<object>()), getMemberStatement: async () => stats.statement }));
vi.mock('@/lib/services/memberStats', () => ({
  getMemberStats: async (_b: string, from: string) => ({
    data: from < '2001' ? stats.before : [
      { user_id: 'me', is_active: true, gigs_played: 2, gigs_upcoming: 3, rehearsals: 0, declined: 0, pending: 0, earned: 500, paid: 250, sent: stats.sent },
      { user_id: 'u2', is_active: true, gigs_played: 2, gigs_upcoming: 3, rehearsals: 0, declined: 0, pending: 0, earned: 500, paid: 250, sent: stats.sent },
    ],
    error: null,
  }),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: { from: () => chain, rpc: vi.fn() } };
});
vi.mock('@/app/components/money/MyMoneySheet', () => ({
  MyMoneySheet: (p: { open: boolean; userId: string; name: string; bandId: string; bandName?: string }) =>
    p.open ? <div role="dialog" aria-label="My money sheet" data-user={p.userId} data-name={p.name} data-band={p.bandId} data-band-name={p.bandName} /> : null,
}));

import { MemberDetail } from '../MemberDetail';

const member = (user_id: string, full_name: string) =>
  ({ id: `bm-${user_id}`, band_id: 'b1', user_id, role: 'member', instrument: 'Drums', profile: { id: user_id, full_name, email: null } }) as any;
const base = { bandId: 'b1', bandName: 'Velvet Static', initials: 'MC', onClose: () => {}, canBeAdmin: false };

describe('member page: My money', () => {
  it('on their own page a member opens their money', async () => {
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    fireEvent.click(await screen.findByRole('button', { name: 'My money' }));
    const sheet = screen.getByRole('dialog', { name: 'My money sheet' });
    expect(sheet.getAttribute('data-user')).toBe('me');
    expect(sheet.getAttribute('data-name')).toBe('Marta C.');
    expect(sheet.getAttribute('data-band')).toBe('b1');
    expect(sheet.getAttribute('data-band-name')).toBe('Velvet Static');
  });

  it("not on another member's page, for a member", async () => {
    render(<MemberDetail {...base} member={member('u2', 'Jonah R.')} viewerId="me" viewerIsAdmin={false} />);
    await screen.findByRole('heading', { name: 'Jonah R.' });
    expect(screen.queryByRole('button', { name: 'My money' })).toBeNull();
  });

  it("nor for an admin looking at someone else (their statement is made from the gig's fee sheet)", async () => {
    render(<MemberDetail {...base} member={member('u2', 'Jonah R.')} viewerId="me" viewerIsAdmin />);
    await screen.findByText(/Received · \d{4}/);
    expect(screen.queryByRole('button', { name: 'My money' })).toBeNull();
  });
});

// 223 (owner 12-06: «Solo confermati»): the tile is the money that is closed;
// money sent and not confirmed has its own line, so the tile adds up to My money.
describe('member page: the "Paid" tile counts only confirmed payouts', () => {
  beforeEach(() => {
    stats.sent = 0;
    stats.before = [];
    stats.statement = { data: [], error: null };
  });
  const shut = { eventId: 'a', title: 'Loft party', date: '2020-01-10', venue: null, fee: 100, paidAt: '2020-01-11T10:00:00Z', receivedAt: '2020-02-12T10:00:00Z', closedByAdmin: true, method: null, paidOn: null, note: null };
  const tile = async () => (await screen.findByText(/Received · \d{4}/)).closest('section') as HTMLElement;

  it('what the years before left open is in it (F2)', async () => {
    stats.before = [{ user_id: 'me', earned: 400, paid: 0, sent: 100 }];
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    const t = await tile();
    // 500 earned - 250 paid this year, and 400 - 100 sent of the years before.
    expect(within(t).getByText(/^[€$]550(\.00)? owed$/)).toBeTruthy();
    expect(within(t).getByText(/^[€$]100(\.00)? not received yet$/)).toBeTruthy();
  });

  it('money sent and not confirmed is shown apart, and is not owed twice', async () => {
    stats.sent = 150;
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    const t = await tile();
    expect(within(t).getByText(/^[€$]150(\.00)? not received yet$/)).toBeTruthy();
    // 500 earned - 250 paid - 150 sent.
    expect(within(t).getByText(/^[€$]250(\.00)?$/)).toBeTruthy();
    expect(within(t).getByText(/^[€$]100(\.00)? owed$/)).toBeTruthy();
    expect(t.getAttribute('aria-label')).toMatch(/^Received \d{4}: [€$]250(\.00)?, [€$]150(\.00)? not received yet, [€$]100(\.00)? owed$/);
  });

  it('what an admin closed is not received: said apart, and not owed again', async () => {
    stats.statement = { data: [shut], error: null };
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    const t = await tile();
    expect(within(t).getByText(/^[€$]150(\.00)?$/)).toBeTruthy();
    expect(within(t).getByTestId('paid-tile-closed').textContent).toMatch(/^[€$]100(\.00)? closed by the admin$/);
    expect(within(t).getByText(/^[€$]250(\.00)? owed$/)).toBeTruthy();
    expect(t.getAttribute('aria-label')).toMatch(/closed by the admin$/);
  });

  it('not known which part was closed: no "Received" is made up', async () => {
    stats.statement = { data: [], error: new Error('offline') };
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    await screen.findByText('Stats are not available right now.');
    expect(screen.queryByText(/Received · \d{4}/)).toBeNull();
  });

  it('nothing waiting: the tile reads as before', async () => {
    render(<MemberDetail {...base} member={member('me', 'Marta C.')} viewerId="me" viewerIsAdmin={false} />);
    const t = await tile();
    expect(within(t).queryByText(/not received yet/)).toBeNull();
    expect(within(t).getByText(/^[€$]250(\.00)?$/)).toBeTruthy();
    expect(within(t).getByText(/^[€$]250(\.00)? owed$/)).toBeTruthy();
    expect(t.getAttribute('aria-label')).toMatch(/^Received \d{4}: [€$]250(\.00)?, [€$]250(\.00)? owed$/);
  });
});

// UX audit 12-15, E-1: an admin on a member's page hands the band over in one step.
describe('member page: hand the band over', () => {
  it('an admin gets "Make admin and step down" when the parent offers it', async () => {
    const onHandOver = vi.fn();
    render(<MemberDetail {...base} member={member('u2', 'Jonah R.')} viewerId="me" viewerIsAdmin onHandOver={onHandOver} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make admin and step down' }));
    expect(onHandOver).toHaveBeenCalledTimes(1);
  });

  it('nobody else sees it', async () => {
    render(<MemberDetail {...base} member={member('u2', 'Jonah R.')} viewerId="me" viewerIsAdmin={false} />);
    await screen.findByRole('heading', { name: 'Jonah R.' });
    expect(screen.queryByRole('button', { name: 'Make admin and step down' })).toBeNull();
  });
});
