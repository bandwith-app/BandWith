import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

/** 2.0: an invite is answered on its row, both answers in sight, and Undo takes it back before it is sent. */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { giveAnswer, resetRowAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { resetDeferredDeletes } from '@/lib/deferredDelete';
import type { TurnItem } from '@/lib/yourTurn';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';

const event = { id: 'e1', title: 'Jazz Club Night', date: '2027-01-15', type: 'gig' as const };
const rsvp = { kind: 'rsvp', id: 'r1', event, possible: true, sortKey: 'a' } as TurnItem;

const setup = () => {
  const sent = vi.fn(async (_id: string, _a: RowAnswer) => {});
  const handlers = {
    onOpenEvent: vi.fn(), onOpenHold: vi.fn(), onPay: vi.fn(), onVote: vi.fn(), onBuildPoll: vi.fn(), onFollowUp: vi.fn(), onPractise: vi.fn(),
    onAnswer: vi.fn((item: { kind: string; event?: { id: string } }, answer: RowAnswer) => giveAnswer(item.event!.id, answer, () => sent(item.event!.id, answer))),
    onAnswerNote: vi.fn(),
  } as unknown as YourTurnHandlers;
  render(<YourTurnList items={[rsvp]} isAdmin handlers={handlers} />);
  return { sent, handlers, row: within(screen.getByRole('listitem')) };
};

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); resetDeferredDeletes(); resetRowAnswers(); vi.useRealTimers(); });

describe('Your turn: answered on the row', () => {
  it('both answers are on the row, named after the gig, and a tap on one never opens it', async () => {
    const { handlers, row } = setup();
    expect(row.getByRole('button', { name: /^I can't: Jazz Club Night/ })).toBeTruthy();
    fireEvent.click(row.getByRole('button', { name: /^I'm free: Jazz Club Night/ }));
    expect(handlers.onOpenEvent).not.toHaveBeenCalled();
    expect(row.getByText("You said you're free")).toBeTruthy();
  });

  it('Undo: nothing was sent, and it asks again', async () => {
    const { sent, row } = setup();
    fireEvent.click(row.getByRole('button', { name: /^I can't/ }));
    fireEvent.click(row.getByRole('button', { name: /^Undo/ }));
    await act(async () => { await vi.advanceTimersByTimeAsync(20000); });
    expect(sent).not.toHaveBeenCalled();
    expect(row.getByRole('button', { name: /^I'm free/ })).toBeTruthy();
  });

  it('left alone, it is sent once, after ten seconds', async () => {
    const { sent, row } = setup();
    fireEvent.click(row.getByRole('button', { name: /^I'm free/ }));
    await act(async () => { await vi.advanceTimersByTimeAsync(9000); });
    expect(sent).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent).toHaveBeenCalledWith('e1', 'yes');
  });
});
