import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

/**
 * Owner, 11 Dec: every card that leads somewhere opens on a tap anywhere on
 * it, not only on its button; the other controls on it keep their action.
 * Home's Get started steps and plan notices, the clients who owe (Finance),
 * a member's rehearsal proposal (Calendar) and the chat's event pane (tablet).
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const plan = vi.hoisted(() => ({ ent: null as Record<string, unknown> | null }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => plan.ent }));
vi.mock('@/lib/supabase', () => ({ supabase: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('@/app/components/event/QuoteSections', () => ({
  useLinkedQuote: () => ({ quote: { id: 'q1' } }),
  fetchLinkedQuote: async () => ({ id: 'q1', status: 'ACCEPTED' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: () => <div role="dialog" aria-label="Balance" />,
}));

import { GetStarted } from '../home/GetStarted';
import { LaunchNoticeCard } from '../plans/LaunchNoticeCard';
import { PlanEndingCard } from '../plans/PlanEndingCard';
import { ClientsOweCard } from '../money/MoneyOverviewCards';
import { PollRow } from '../calendar/PollRow';
import { ChatEventContextPane } from '../chat/ChatEventContextPane';
import type { OwingClient } from '@/lib/moneyOverview';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import type { ChatEventContext } from '@/lib/chatEventContext';

afterEach(() => {
  cleanup();
  localStorage.clear();
  plan.ent = null;
});

describe('Get started', () => {
  it('a tap on an open step does what its button says, once', () => {
    const onGo = vi.fn();
    render(<GetStarted steps={[{ key: 'songs', done: false, onGo }, { key: 'band', done: true, onGo: vi.fn() }]} />);
    fireEvent.click(screen.getByText('Import a list or add them one by one'));
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('a done step opens nothing', () => {
    const onGo = vi.fn();
    render(<GetStarted steps={[{ key: 'band', done: true, onGo }]} />);
    fireEvent.click(screen.getByText('Invite by email, or share a message'));
    expect(onGo).not.toHaveBeenCalled();
  });
});

describe('plan notices on Home', () => {
  it('the launch notice opens the plan on a tap anywhere; the X only dismisses it', () => {
    plan.ent = { enforced: false, isAdmin: true, notice: { date: '2027-01-15' } };
    const onOpenPlan = vi.fn();
    render(<LaunchNoticeCard bandId="b1" onOpenPlan={onOpenPlan} />);
    const card = screen.getByTestId('plan-launch-notice');
    fireEvent.click(card.querySelector('svg')!);
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    fireEvent.click(within(card).getByRole('button', { name: 'Dismiss plans notice' }));
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('plan-launch-notice')).toBeNull();
  });

  it('the trial reminder opens the plan on a tap anywhere', () => {
    plan.ent = { enforced: true, isAdmin: true, source: 'trial', status: 'trialing', trialEndsAt: new Date(Date.now() + 2 * 86_400_000).toISOString() };
    const onOpenPlan = vi.fn();
    render(<PlanEndingCard bandId="b1" onOpenPlan={onOpenPlan} />);
    fireEvent.click(screen.getByTestId('plan-ending').querySelector('svg')!);
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });
});

const owing = (over: Partial<OwingClient>): OwingClient => ({
  eventId: 'e1',
  currency: null,
  quoteId: 'q1',
  client: 'Emma Parker',
  title: 'Hudson Valley Wedding',
  gigDate: '2026-11-21',
  due: 900,
  dueDate: '2026-11-30',
  state: 'late',
  since: '2026-11-30',
  late: true,
  daysLate: 3,
  asked: false,
  invoice: null,
  ...over,
});

describe('Clients who owe', () => {
  it('a tap on the row opens the balance sheet', async () => {
    render(<ClientsOweCard owing={[owing({})]} bandId="b1" bandName="Velvet Static" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByText('Emma Parker'));
    // 177: the sheet opens at once (loading), then the balance takes its place.
    expect(await screen.findByRole('dialog', { name: 'Balance' })).toBeTruthy();
  });

  // 2.0: the late client can be reminded even with no quote to send a balance link from.
  it('with no quote to send it from, the row opens the reminder, not the balance', async () => {
    render(<ClientsOweCard owing={[owing({ quoteId: null })]} bandId="b1" bandName="Velvet Static" onChanged={vi.fn()} />);
    fireEvent.click(screen.getByText('Emma Parker'));
    expect(await screen.findByRole('dialog', { name: 'Remind Emma Parker' })).toBeTruthy();
    expect(screen.queryByRole('dialog', { name: 'Balance' })).toBeNull();
  });
});

const proposal: RehearsalPoll = {
  id: 'p1',
  band_id: 'b1',
  created_by: 'u2',
  creator_role: 'member',
  title: 'Extra rehearsal',
  status: 'proposed',
  created_at: '2026-12-10T10:00:00Z',
  updated_at: '2026-12-10T10:00:00Z',
  total_members_count: 5,
  options: [],
} as unknown as RehearsalPoll;

describe('a poll’s row in the Calendar', () => {
  it('a tap on a proposal opens its sheet, where Decline is; Build poll keeps its own action', () => {
    const onOpen = vi.fn();
    const onBuild = vi.fn();
    render(<ul><PollRow poll={proposal} currentUserId="u1" isAdmin onOpen={onOpen} onBuild={onBuild} /></ul>);
    fireEvent.click(screen.getByText('Extra rehearsal'));
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: /^Build poll/ }));
    expect(onBuild).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

const context = {
  id: 'e1',
  title: 'Rooftop Session',
  eventType: 'gig',
  day: '2099-11-15',
  when: 'later',
  time: { kind: 'loadIn', value: '17:00' },
  place: 'Aurora Rooftop',
  cancelled: false,
  details: { status: 'confirmed' },
} as unknown as ChatEventContext;

describe('chat event pane (tablet)', () => {
  it('a tap on the hero opens the gig, as Open gig does', () => {
    const onOpen = vi.fn();
    render(<ChatEventContextPane context={context} lineup={null} onlineCount={null} variant="tablet" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('heading', { name: 'Rooftop Session' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    // The button opens it by itself, without the card's tap on top.
    fireEvent.click(screen.getByRole('button', { name: /Open gig/ }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('on the Duo (no Open gig button) the hero opens nothing', () => {
    const onOpen = vi.fn();
    render(<ChatEventContextPane context={context} lineup={null} onlineCount={null} variant="duo" onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('heading', { name: 'Rooftop Session' }));
    expect(onOpen).not.toHaveBeenCalled();
  });
});
