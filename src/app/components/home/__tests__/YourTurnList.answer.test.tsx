import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';

/** 2.0: an invite is answered on its row, both answers in sight, and Undo takes it back before it is sent. */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { giveAnswer, resetRowAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { resetDeferredDeletes } from '@/lib/deferredDelete';
import { yourTurn, type TurnItem } from '@/lib/yourTurn';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';

const event = { id: 'e1', title: 'Jazz Club Night', date: '2027-01-15', type: 'gig' as const };
const rsvp = { kind: 'rsvp', id: 'r1', event, possible: true, sortKey: 'a' } as TurnItem;

const setup = () => {
  const sent = vi.fn(async (_id: string, _a: RowAnswer) => {});
  const handlers = {
    onOpenEvent: vi.fn(), onOpenHold: vi.fn(), onPay: vi.fn(), onVote: vi.fn(), onBuildPoll: vi.fn(), onPractise: vi.fn(),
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

  // Seen in the pictures of 2.1: over them it pushed the two answers under the phone's menu.
  it('how far it is, is asked under the two answers, not over them', () => {
    setDeviceAccount('me');
    render(<YourTurnList items={[{ ...rsvp, event: { ...event, goTo: 'Blue Lantern, New York' } } as TurnItem]} isAdmin={false} handlers={{ onAnswer: vi.fn() } as unknown as YourTurnHandlers} />);
    const line = screen.getByRole('button', { name: 'How far is it?' });
    for (const b of [/^I'm free/, /^I can't/]) expect(screen.getByRole('button', { name: b }).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    setDeviceAccount(null);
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

  it('a possible date can have a note too, as an invitation', () => {
    const hold = { kind: 'hold', id: 'h1', eventId: 'e2', date: '2027-01-15', place: '', time: '', bandName: '', sortKey: 'a' } as TurnItem;
    const handlers = { onOpenHold: vi.fn(), onAnswer: vi.fn((_: unknown, a: RowAnswer) => giveAnswer('e2', a, async () => {})), onAnswerNote: vi.fn() } as unknown as YourTurnHandlers;
    render(<YourTurnList items={[hold]} isAdmin={false} handlers={handlers} />);
    fireEvent.click(screen.getByRole('button', { name: /^I'm free/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    expect(handlers.onAnswerNote).toHaveBeenCalledWith(hold, 'yes');
  });

  it('a saved answer the admins were not told about says so until they are', () => {
    const untold = yourTurn({ today: '2027-01-01', isAdmin: false, events: [], untold: [{ eventId: 'e1', title: 'Jazz Club Night', date: '2027-01-15' }] });
    const handlers = { onTellAdmins: vi.fn() } as unknown as YourTurnHandlers;
    render(<YourTurnList items={untold} isAdmin={false} handlers={handlers} />);
    expect(screen.getByRole('listitem').textContent).toContain('The admins weren’t told yet');
    fireEvent.click(screen.getByRole('button', { name: /^Try again: Jazz Club Night/ }));
    expect(handlers.onTellAdmins).toHaveBeenCalledTimes(1);
  });
});
