/**
 * Plan F4: a member opens "My money" from their own member page, next to
 * the "Paid this year" tile. Not on another member's page, admin or not:
 * it is the signed-in person's money.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/services/memberStats', () => ({
  getMemberStats: async () => ({
    data: [
      { user_id: 'me', is_active: true, gigs_played: 2, gigs_upcoming: 3, rehearsals: 0, declined: 0, pending: 0, earned: 500, paid: 250 },
      { user_id: 'u2', is_active: true, gigs_played: 2, gigs_upcoming: 3, rehearsals: 0, declined: 0, pending: 0, earned: 500, paid: 250 },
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
    await screen.findByText(/Paid · \d{4}/);
    expect(screen.queryByRole('button', { name: 'My money' })).toBeNull();
  });
});
