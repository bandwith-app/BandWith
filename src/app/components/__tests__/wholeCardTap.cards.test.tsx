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
  fetchLinkedQuote: async () => ({ id: 'q1' }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: () => <div role="dialog" aria-label="Balance" />,
}));

import { GetStarted } from '../home/GetStarted';
import { LaunchNoticeCard } from '../plans/LaunchNoticeCard';
import { PlanEndingCard } from '../plans/PlanEndingCard';
import { ClientsOweCard } from '../money/MoneyOverviewCards';
import { RehearsalPollCard } from '../rehearsal/RehearsalPollCard';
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
    fireEvent.click(screen.getByText('Import a list or start with 5 songs'));
    expect(onGo).toHaveBeenCalledTimes(1);
  });

  it('a done step opens nothing', () => {
    const onGo = vi.fn();
    render(<GetStarted steps={[{ key: 'band', done: true, onGo }]} />);
    fireEvent.click(screen.getByText('Send the band code or an email'));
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

  it('with no quote to send it from, the row opens nothing', () => {
    render(<ClientsOweCard owing={[owing({ quoteId: null })]} bandId="b1" bandName="Velvet Static" onChanged={vi.fn()} />);
    const row = screen.getByTestId('money-owing-row');
    expect(row).not.toHaveAttribute('data-card-open');
    fireEvent.click(screen.getByText('Emma Parker'));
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

describe('a member’s rehearsal proposal', () => {
  it('an admin’s tap on the card builds the poll, once; Decline keeps its own action', () => {
    const onConvertProposal = vi.fn();
    render(<RehearsalPollCard poll={proposal} currentUserId="u1" isAdmin onConvertProposal={onConvertProposal} />);
    fireEvent.click(screen.getByText('Extra rehearsal'));
    expect(onConvertProposal).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Decline' }));
    expect(onConvertProposal).toHaveBeenCalledTimes(1);
    // With the Decline panel open, the card no longer builds the poll.
    fireEvent.click(screen.getByText('Extra rehearsal'));
    expect(onConvertProposal).toHaveBeenCalledTimes(1);
  });

  it('the member who proposed it: the card opens nothing', () => {
    render(<RehearsalPollCard poll={proposal} currentUserId="u2" isAdmin={false} onConvertProposal={vi.fn()} />);
    expect(screen.getByTestId('rehearsal-proposal-card')).not.toHaveAttribute('data-card-open');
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
