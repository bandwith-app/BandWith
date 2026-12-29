/**
 * Plan F4: "My money" opens from where a member already sees their money,
 * their own row of the member stats ("Your year"). Never on someone else's row.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';

const stats = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], before: [] as Record<string, unknown>[] }));
vi.mock('@/lib/services/memberStats', () => ({ getMemberStats: async (_b: string, from: string) => ({ data: from < '2001' ? stats.before : stats.rows, error: null }) }));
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

import { setLocalePref as setLocale } from '@/lib/i18n';
import { MemberStatsCard } from '../MemberStatsCard';

const row = (user_id: string, earned: number) => ({ user_id, is_active: true, gigs_played: 2, gigs_upcoming: 1, rehearsals: 3, declined: 0, pending: 0, earned, paid: 0 });

beforeEach(() => {
  stats.rows = [];
  stats.before = [];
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

// 223 (owner 12-06: «Solo confermati»): money an admin sent and the musician
// has not confirmed is neither paid nor "not paid yet": it has its own tag.
describe('member stats: money sent and not confirmed', () => {
  it('is tagged apart from what nobody has paid yet', async () => {
    stats.rows = [{ ...row('me', 500), paid: 200, sent: 250 }, { ...row('u2', 400), paid: 400, sent: 0 }];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" bandName="Velvet Static" />);
    const mine = (await screen.findByText('Marta C.')).closest('li')!;
    expect(within(mine).getByText(/^[€$]250(\.00)? not received yet$/)).toBeTruthy();
    // 500 earned - 200 paid - 250 sent.
    expect(within(mine).getByText(/^[€$]50(\.00)? owed$/)).toBeTruthy();
    const jonah = screen.getByText('Jonah R.').closest('li')!;
    expect(within(jonah).queryByText(/not received yet/)).toBeNull();
    expect(within(jonah).queryByText(/ owed$/)).toBeNull();
  });

  it('what the years before left open is in it (F2)', async () => {
    stats.rows = [{ ...row('me', 0), gigs_played: 0 }];
    stats.before = [{ ...row('me', 700), paid: 100, sent: 200 }];
    render(<MemberStatsCard bandId="b1" isAdmin={false} currentUserId="me" bandName="Velvet Static" />);
    const mine = (await screen.findByText('Marta C.')).closest('li')!;
    expect(within(mine).getByText(/^[€$]400(\.00)? owed$/)).toBeTruthy();
    expect(within(mine).getByText(/^[€$]200(\.00)? not received yet$/)).toBeTruthy();
  });

  it('all of it sent: nothing reads as not paid', async () => {
    stats.rows = [{ ...row('me', 500), paid: 0, sent: 500 }];
    render(<MemberStatsCard bandId="b1" isAdmin={false} currentUserId="me" bandName="Velvet Static" />);
    const mine = (await screen.findByText('Marta C.')).closest('li')!;
    expect(within(mine).getByText(/^[€$]500(\.00)? not received yet$/)).toBeTruthy();
    expect(within(mine).queryByText(/ owed$/)).toBeNull();
  });
});

// Owner, 11 Dec: a card that leads somewhere opens on a tap anywhere on it.
describe('member stats: the whole own row opens My money', () => {
  it('a tap on your own name opens it; another member’s row opens nothing', async () => {
    stats.rows = [row('me', 500), row('u2', 400)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" bandName="Velvet Static" />);
    fireEvent.click(await screen.findByText('Jonah R.'));
    expect(screen.queryByRole('dialog', { name: 'My money' })).toBeNull();
    fireEvent.click(screen.getByText('Marta C.'));
    expect(screen.getByRole('dialog', { name: 'My money' }).getAttribute('data-user')).toBe('me');
  });
});

// 2.0: Money had "Musicians · year totals" and "Members" one after the other: one list now.
describe('with the overview: one row a musician, their money and what they played', () => {
  afterEach(() => vi.useRealTimers());
  const totals = [
    { userId: 'u2', name: 'Jonah R.', gigs: 2, total: 400, paid: 100, closed: 50, sent: 0, sentOther: 0, due: 250, dueBefore: 0, comingUp: 0, comingAfter: 0, unanswered: 0, other: {} },
    { userId: 'sub', name: 'Kim S.', gigs: 1, total: 150, paid: 150, closed: 0, sent: 0, sentOther: 0, due: 0, dueBefore: 0, comingUp: 0, comingAfter: 0, unanswered: 0, other: {} },
  ];
  it('says both on the same row, and nothing twice', async () => {
    stats.rows = [row('u2', 400)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" totals={totals} />);
    await screen.findByText(/2 played/);
    expect(screen.getAllByText('Jonah R.')).toHaveLength(1);
    const jonah = screen.getByText('Jonah R.').closest('li')!;
    expect(jonah.textContent).toMatch(/400/);
    expect(jonah.textContent).toMatch(/Received .100 · still owed .250/);
    expect(within(jonah).getByTestId('money-musician-closed').textContent).toMatch(/^.50 closed by the admin$/);
    expect(jonah.textContent).toContain('3 rehearsals');
    expect(within(jonah).queryByText(/ owed$/)).toBeNull();
  });
  // Walk 9, G2: "€750" over lines that add up to €1,000: next year's gigs were in "coming up".
  it('the lines of the year add up to its total, and another year’s money has its own', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 28, 12));
    const open = [{ ...totals[0], total: 850, paid: 250, closed: 0, due: 550, dueBefore: 300, comingUp: 500, comingAfter: 250, sentOther: 90, sent: 90, unanswered: 100 }];
    stats.rows = [row('u2', 400)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" totals={open} />);
    await screen.findByText(/2 played/);
    const line = (id: string) => screen.queryByTestId(`money-musician-${id}`)?.textContent;
    expect(line('year')).toBe('Received €250 · still owed €250 · €250 coming up · €100 with no answer yet');
    expect(line('before')).toBe('€300 still owed from before 2026');
    expect(line('after')).toBe('€250 coming up after 2026');
    expect(line('sent-other')).toBe('€90 sent for gigs of other years, not received yet');
  });
  it('someone with only last year’s debt has that line alone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 10, 12));
    stats.rows = [row('u2', 0)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" totals={[{ ...totals[0], gigs: 0, total: 0, paid: 0, closed: 0, due: 600, dueBefore: 600 }]} />);
    await screen.findByText(/2 played/);
    expect(screen.queryByTestId('money-musician-year')).toBeNull();
    expect(screen.getByTestId('money-musician-before').textContent).toBe('€600 still owed from before 2027');
  });
  it('keeps someone only the overview knows (a sub), with their gigs and money', async () => {
    stats.rows = [row('u2', 400)];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" totals={totals} />);
    const kim = (await screen.findByText('Kim S.')).closest('li')!;
    expect(kim.textContent).toContain('1 gig');
    expect(kim.textContent).toMatch(/Received .150/);
  });
});

// 12-26: the same "$50 owed" is money the band has to pay to somebody else, and money I wait for on my own row.
describe('member stats: who pays whom', () => {
  afterEach(() => setLocale('en'));

  it('an admin reads what the band has to pay, and what they wait for themselves', async () => {
    await setLocale('it');
    stats.rows = [{ ...row('me', 500), paid: 200 }, { ...row('u2', 400), paid: 100 }];
    render(<MemberStatsCard bandId="b1" isAdmin currentUserId="me" bandName="Velvet Static" />);
    const mine = (await screen.findByText('Marta C.')).closest('li')!;
    expect(within(mine).getByText(/300.* da ricevere$/)).toBeTruthy();
    const jonah = screen.getByText('Jonah R.').closest('li')!;
    expect(within(jonah).getByText(/300.* da pagare$/)).toBeTruthy();
    expect(within(jonah).queryByText(/da ricevere/)).toBeNull();
  });
});
