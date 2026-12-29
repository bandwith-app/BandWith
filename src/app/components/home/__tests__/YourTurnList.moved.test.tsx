// Ninth walk F4: asked again after a move, Home only said "Are you in?"; the gig page said what changed.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() } }));
vi.mock('@/app/hooks/useGigReadiness', () => ({ useGigReadiness: () => ({ done: 0, total: 0, next: null, items: [] }) }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(cleanup);

const rsvp: TurnItem = { kind: 'rsvp', id: 'r', event: { id: 'e1', title: 'Harbor Bar', date: '2026-11-21', type: 'gig', start: '22:30' }, sortKey: 'a' };
const moved = { type: 'event_invite', created_at: '2026-11-16T10:00:00Z', data: { event_id: 'e1', reask: true, reask_time_was: '20:30', reask_day_was: '2026-11-20' } };
const handlers = (notices?: YourTurnHandlers['notices']): YourTurnHandlers => ({ onOpenEvent: vi.fn(), onOpenHold: vi.fn(), onPay: vi.fn(), onVote: vi.fn(), onBuildPoll: vi.fn(), onPractise: vi.fn(), notices });
const text = () => screen.getByTestId('your-turn').textContent!.replace(/\s+/g, ' ');

describe('Home after a gig moved', () => {
  it('says something changed, and what it was', () => {
    render(<YourTurnList items={[rsvp]} isAdmin={false} handlers={handlers([moved])} />);
    expect(text()).toContain('Something changed');
    expect(text()).toContain('Was Fri, Nov 20, 8:30 PM');
  });

  it('never asked again: "Are you in?" as before', () => {
    render(<YourTurnList items={[rsvp]} isAdmin={false} handlers={handlers([])} />);
    expect(text()).toContain('Are you in?');
    expect(text()).not.toContain('Was ');
  });
});
