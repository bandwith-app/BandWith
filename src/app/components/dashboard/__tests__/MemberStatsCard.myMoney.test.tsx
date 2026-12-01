/**
 * Plan F4: "My money" opens from where a member already sees their money,
 * their own row of the member stats ("Your year"). Never on someone else's row.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const stats = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[] }));
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async () => ({ data: stats.rows, error: null }) }));
vi.mock('@/lib/services/bands', () => ({
  getBandMembers: async () => ({
    data: [
      { user_id: 'me', instrument: 'Drums', profile: { full_name: 'Marta C.' } },
      { user_id: 'u2', instrument: 'Bass', profile: { full_name: 'Jonah R.' } },
    ],
  }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('@/app/components/money/MyMoneySheet', () => ({
  MyMoneySheet: (p: { open: boolean; userId: string; name: string; bandId: string }) =>
    p.open ? <div role="dialog" aria-label="My money" data-user={p.userId} data-name={p.name} data-band={p.bandId} /> : null,
}));

import { MemberStatsCard } from '../MemberStatsCard';

const row = (user_id: string, earned: number) => ({ user_id, is_active: true, gigs_played: 2, gigs_upcoming: 1, rehearsals: 3, declined: 0, pending: 0, earned, paid: 0 });

beforeEach(() => {
  stats.rows = [];
});

describe('member stats: My money', () => {
  it('a member opens it from their own row', async () => {
    stats.rows = [row('me', 500)];
    render(<MemberStatsCard bandId="b1" isAdmin={false} currentUserId="me" bandName="Velvet Static" />);
    fireEvent.click(await screen.findByRole('button', { name: 'My money' }));
    const sheet = screen.getByRole('dialog', { name: 'My money' });
    expect(sheet.getAttribute('data-user')).toBe('me');
    expect(sheet.getAttribute('data-name')).toBe('Marta C.');
    expect(sheet.getAttribute('data-band')).toBe('b1');
  });

  it("an admin has it on their own row only, not on the other members'", async () => {
    stats.rows = [row('me', 500), row('u2', 400)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" bandName="Velvet Static" />);
    const buttons = await screen.findAllByRole('button', { name: 'My money' });
    expect(buttons).toHaveLength(1);
    const mine = screen.getByText('Marta C.').closest('li')!;
    expect(within(mine).getByRole('button', { name: 'My money' })).toBeTruthy();
  });
});
