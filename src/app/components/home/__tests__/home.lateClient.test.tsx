/**
 * 2.0: a client who hasn't paid is one row in Home's "Your turn", for whoever manages
 * the money. The longest waiting first; "late" only after a due date they were sent; its button opens the same sheet as in Money.
 * Before, it was said only inside Money. Made-up clients (New York area).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, act, within } from '@testing-library/react';

const role = vi.hoisted(() => ({ isAdmin: true }));
const money = vi.hoisted(() => ({ asked: [] as unknown[], owing: [] as unknown[], reload: vi.fn() }));
vi.mock('@/lib/BandContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/BandContext')>()),
  useBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [] }),
  useOptionalBand: () => ({ isAdmin: role.isAdmin, selectedBand: { id: 'b1', name: 'Velvet Static' } }),
}));
vi.mock('@/app/hooks/useMoneyOverview', () => ({
  useMoneyOverview: (bandId: string | null) => {
    money.asked.push(bandId);
    return { overview: bandId ? { owing: money.owing } : null, reload: money.reload };
  },
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({ BalanceRequestSheet: () => null }));

import { HomeView } from '@/app/views/HomeView';
import { yourTurn, type TurnItem } from '@/lib/yourTurn';
import { TURN_ORDER } from '@/lib/turnOrder';
import { YourTurnList } from '../YourTurnList';
import type { OwingClient } from '@/lib/moneyOverview';
import { setActiveCurrency } from '@/lib/currency';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const client = (over: Partial<OwingClient>): OwingClient => ({
  eventId: 'e1', quoteId: null, title: 'Tarrytown Garden Party', client: 'Alex Rivera', gigDate: '2026-11-09',
  due: 1500, dueDate: '2026-11-09', state: 'late', late: true, since: '2026-11-09', daysLate: 19, asked: false, invoice: null, currency: null, ...over,
});
const alex = client({});
const nora = client({ eventId: 'e2', client: 'Nora Blake', title: 'Montclair Birthday', due: 800, daysLate: 3 });
const soon = client({ eventId: 'e3', client: 'Emma Parker', state: 'notYet', late: false, daysLate: 0 });
// Played, and nobody has sent a due date: money to collect, not late.
const marco = client({ eventId: 'e4', quoteId: 'q4', client: 'Marco Bell', title: 'Dune House Party', due: 600, state: 'collect', late: false, daysLate: 0, dueDate: null });

afterEach(() => {
  cleanup();
  role.isAdmin = true;
  money.asked = [];
  money.owing = [];
  money.reload.mockClear();
});

const home = (props: Record<string, unknown> = {}) => (
  <HomeView
    selectedBand={{ id: 'b1', name: 'Velvet Static' } as any}
    expandedCard={null as any}
    setExpandedCard={() => {}}
    upcomingRehearsals={[]}
    isHidden={false}
    currentUserId="u1"
    eventMembersMap={{}}
    onSelectEvent={() => {}}
    isAdmin={role.isAdmin}
    dashboardData={{ upcomingEvents: [], recentQuotes: [], memberStats: null } as any}
    {...(props as any)}
  />
);
const row = () => document.querySelector('[data-turn="owing"]') as HTMLElement | null;

describe('a client late to pay: which rows', () => {
  const base = { today: '2026-11-28', userId: 'u1', isAdmin: true, events: [] };

  it('is one row, for the latest, with how many more', () => {
    const items = yourTurn({ ...base, owing: [alex, nora, soon] });
    expect(items).toMatchObject([{ kind: 'owing', client: { client: 'Alex Rivera' }, others: [{ client: 'Nora Blake' }] }]);
  });

  it('is not there for who is only due soon, nor for a member', () => {
    expect(yourTurn({ ...base, owing: [soon] })).toEqual([]);
    expect(yourTurn({ ...base, isAdmin: false, owing: [alex] })).toEqual([]);
  });

  it('a gig played with no due date sent counts too, in the order of the money page', () => {
    expect(yourTurn({ ...base, owing: [marco, alex] })).toMatchObject([{ client: { client: 'Marco Bell' }, others: [{ client: 'Alex Rivera' }] }]);
  });

  it('its payouts that wait for that money are not a second row; with the money unread they are', () => {
    const payouts = [{ eventId: 'e4', title: 'Dune House Party', date: '2026-11-20', total: 450, payouts: [{}, {}], locked: true }] as never;
    const kinds = (owing?: OwingClient[]) => yourTurn({ ...base, payouts, owing }).map((i) => i.kind);
    expect(kinds([marco])).toEqual(['owing']);
    expect(kinds(undefined)).toEqual(['payout']);
    // She is late: before the pay.
    expect(kinds([alex])).toEqual(['owing', 'payout']);
  });

  it('comes after what has a date and before the suggestions', () => {
    const at = (k: (typeof TURN_ORDER)[number]) => TURN_ORDER.indexOf(k);
    expect(at('todo')).toBeLessThan(at('owing'));
    expect(at('owing')).toBeLessThan(at('suggestions'));
  });
});

describe('a client late to pay: the row on Home', () => {
  it('says who, how late, how much and how many more; Remind opens the sheet with a message', async () => {
    setActiveCurrency('USD');
    money.owing = [alex, nora, soon];
    render(home());
    const text = row()!.textContent!;
    expect(text).toContain('Alex Rivera');
    expect(text).toContain('19 days late');
    expect(text).toMatch(/\$1,500/);
    expect(text).toContain('1 more client hasn’t paid');
    expect(text).not.toContain('Emma Parker');
    fireEvent.click(screen.getByRole('button', { name: 'Remind: Alex Rivera, 19 days late' }));
    await act(async () => {});
    expect(screen.getByRole('dialog').textContent).toContain('Alex Rivera');
  });

  it('no due date sent: "Still to collect", never late, and the button asks for the balance', () => {
    setActiveCurrency('USD');
    money.owing = [marco];
    render(home());
    const text = row()!.textContent!;
    expect(text).toContain('Still to collect');
    expect(text).toMatch(/\$600/);
    expect(text).not.toMatch(/late/);
    expect(screen.getByRole('button', { name: 'Request balance: Marco Bell, Still to collect' })).toBeTruthy();
  });

  it('below others, its button of three words goes under the name, which was cut in two beside it', () => {
    const items: TurnItem[] = [{ kind: 'suggestions', id: 's', count: 1, sortKey: '9999' }, { kind: 'owing', id: 'owing-client', client: marco, others: [alex], sortKey: '2026-11-20' }];
    render(<YourTurnList items={items} isAdmin handlers={{} as never} />);
    expect(row()!.firstElementChild!.className).toMatch(/basis-full/);
  });

  it('the same rows on a phone, a tablet and a computer: the first large, the others led by their day', () => {
    const event = (id: string, date: string) => ({ id, title: `Gig ${id}`, date, type: 'gig' as const });
    const items: TurnItem[] = [1, 2].map((n) => ({ kind: 'lineup', id: `l${n}`, event: event(`${n}`, `2027-01-0${n}`), pending: ['Marcus Vale'], sortKey: `2027-01-0${n}` }));
    // No word of how wide the page is: there is one list.
    render(<YourTurnList items={items} isAdmin handlers={{} as never} />);
    const [first, second] = [...document.querySelectorAll('[data-turn="lineup"]')];
    expect(within(first as HTMLElement).getByRole('img', { name: 'Friday, January 1' })).toBeTruthy();
    expect(second.textContent).toMatch(/^Jan0?2/);
    expect(second.querySelector('.bw-label-sm')!.textContent).not.toContain('Jan');
  });

  it('a member has no row and the money is not even asked for', () => {
    role.isAdmin = false;
    money.owing = [alex];
    render(home());
    expect(row()).toBeNull();
    expect(new Set(money.asked)).toEqual(new Set([null]));
  });

  it('reads the money again when a notice comes in, not for the first list', () => {
    const { rerender } = render(home({ newsKey: undefined }));
    rerender(home({ newsKey: 'n1' }));
    expect(money.reload).not.toHaveBeenCalled();
    rerender(home({ newsKey: 'n2' }));
    expect(money.reload).toHaveBeenCalledTimes(1);
  });
});
