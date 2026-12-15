import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

/** Owner request Dec 15: "This series ends in 2 weeks: extend?" on Home (admins). */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(cleanup);

const handlers = (over: Partial<YourTurnHandlers> = {}): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onFollowUp: vi.fn(),
  onPractise: vi.fn(),
  ...over,
});

const item: TurnItem = { kind: 'seriesEnds', id: 'series-ends-s1', eventId: 's1', title: 'Weekly run-through', lastDate: '2026-12-29', sortKey: '2026-12-29' };

describe('Home: a series about to end', () => {
  it('says when it ends, and Extend extends it', () => {
    const onExtendSeries = vi.fn();
    render(<YourTurnList items={[item]} isAdmin handlers={handlers({ onExtendSeries })} />);
    expect(screen.getByText('This series ends Dec 29')).toBeTruthy();
    expect(screen.getByText(/Weekly run-through/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Extend/ }));
    expect(onExtendSeries).toHaveBeenCalledWith('s1');
  });

  it('with no way to extend here, it opens the series', () => {
    const h = handlers();
    render(<YourTurnList items={[item]} isAdmin handlers={h} />);
    fireEvent.click(screen.getByRole('button', { name: /Open/ }));
    expect(h.onOpenEvent).toHaveBeenCalledWith('s1');
  });
});
