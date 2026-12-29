/**
 * 2.0: the inbox is answered from its rows. A question shows both answers; one
 * answered, past, cancelled or gone says so and has no button that does nothing;
 * a tap on the row opens the real thing.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
const pollRead = vi.hoisted(() => ({ answer: { data: null as unknown, error: null as unknown } }));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => pollRead.answer),
}));

import { giveAnswer, resetRowAnswers } from '@/lib/rowAnswer';
import { forgetUntoldFor } from '@/lib/answerNotice';
import { resetDeferredDeletes } from '@/lib/deferredDelete';
import { NotificationDetailModal } from '../NotificationDetailModal';

vi.setConfig({ testTimeout: 30_000 });

const at = new Date(Date.now() - 60 * 60_000).toISOString();
const invite = (id: string, title = 'Holiday Party', data: Record<string, unknown> = {}) => ({
  id: `n-${id}`, type: 'event_invite', title: `Gig invitation: ${title}`, body: '', created_at: at, read: false,
  data: { event_id: id, event_title: title, event_type: 'gig', event_date: '2099-12-04', ...data },
});
const gig = (id: string, over: Record<string, unknown> = {}) => ({ id, title: 'Holiday Party', date: '2099-12-04', time: '20:00', status: 'CONFIRMED', ...over });

type Props = Partial<React.ComponentProps<typeof NotificationDetailModal>>;
const inbox = (notifications: unknown[], events: unknown[] = [], props: Props = {}) =>
  render(
    <NotificationDetailModal
      isOpen onClose={() => {}} notification={null}
      notifications={notifications as Props['notifications']}
      calendarEvents={events as Props['calendarEvents']}
      onNavigate={vi.fn()} onOpenPoll={vi.fn()}
      {...props}
    />,
  );
const row = () => within(screen.getAllByRole('listitem')[0]);

beforeEach(() => { pollRead.answer = { data: null, error: null }; });
afterEach(() => { cleanup(); resetDeferredDeletes(); resetRowAnswers(); });

describe('the inbox, answered on its rows', () => {
  it('both answers on the row; one tap answers, and the gig is not opened', () => {
    const onAnswerRow = vi.fn(({ eventId }: { eventId: string }, a: 'yes' | 'no') => giveAnswer(eventId, a, async () => {}));
    const onNavigate = vi.fn();
    inbox([invite('e1')], [gig('e1')], { onAnswerRow, onNavigate });
    expect(row().getByRole('button', { name: /^I can't: Holiday Party/ })).toBeTruthy();
    fireEvent.click(row().getByRole('button', { name: /^I'm in: Holiday Party/ }));
    expect(onAnswerRow).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e1', via: 'invite' }), 'yes');
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(row().getByRole('button', { name: /^Undo/ }));
    expect(row().getByRole('button', { name: /^I'm in/ })).toBeTruthy();
  });

  // Walk 10 H1: on Home the row moved with its Undo. Here a row that waits for it keeps its place and its day.
  it('a no, to all of it or to one night: the row stays first, about the same day, until its Undo is over', () => {
    const weekly = gig('e1', { is_recurring: true, recurrence_rule: { frequency: 'weekly', interval: 1 } });
    for (const id of ['e1', 'e1@2099-12-04']) {
      inbox([invite('e1'), invite('e2', 'Wedding')], [weekly, gig('e2', { title: 'Wedding' })], { onAnswerRow: () => giveAnswer(id, 'no', async () => {}) });
      const day = row().getAllByText(/Dec 4/)[0].textContent;
      fireEvent.click(row().getByRole('button', { name: /^I can't: Holiday Party/ }));
      expect(row().getByRole('button', { name: 'Undo: Holiday Party' })).toBeTruthy();
      expect(row().getAllByText(/Dec 4/)[0].textContent).toBe(day);
      cleanup();
      resetDeferredDeletes();
      resetRowAnswers();
    }
  });

  it('the name is the gig’s as it is now, never the notice’s old copy', () => {
    inbox([invite('e1', 'Old name')], [gig('e1', { title: 'New name' })]);
    expect(row().getByText('New name')).toBeTruthy();
    expect(row().queryByText(/Old name/)).toBeNull();
  });

  it.each([
    ['past', [gig('e1', { date: '2020-01-02' })], {}, 'This date has passed'],
    ['cancelled', [gig('e1', { cancelled: true })], {}, 'Canceled'],
    ['answered yes', [gig('e1')], { myAnswers: { e1: { status: 'confirmed', respondedAt: new Date().toISOString() } } }, "You said you're in"],
    ['answered no', [gig('e1')], { myAnswers: { e1: { status: 'declined', respondedAt: new Date().toISOString() } } }, "You said you can't"],
  ])('%s: it says so, and offers no answer', (_, events, props, words) => {
    inbox([invite('e1')], events, props as Props);
    expect(row().getByText(words)).toBeTruthy();
    expect(row().queryByRole('button', { name: /^(I'm in|I'm free|I can't|Answer)/ })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Your turn' })).toBeNull();
  });

  it('a poll that is not there any more: no "Vote on dates"', async () => {
    const poll = { id: 'n-p', type: 'rehearsal_poll', title: 'Vote on rehearsal dates', body: '', created_at: at, read: false, data: { poll_id: 'p1' } };
    inbox([poll]);
    await waitFor(() => expect(row().getByText('No longer needed')).toBeTruthy());
    expect(row().queryByRole('button', { name: /Vote on dates/ })).toBeNull();
  });

  it('a poll waiting for me is read before the inbox opens: its dates are there at once, so no row under them moves from under a finger', async () => {
    const poll = {
      id: 'p1', title: 'Extra rehearsal', status: 'polling', voting_deadline: null, declined_all: false,
      options: [{ id: 'o1', proposed_date: '2099-12-04', start_time: '19:00', end_time: '22:00', votes: [], has_voted: false }],
    };
    pollRead.answer = { data: poll, error: null };
    const notice = { id: 'n-p', type: 'rehearsal_poll', title: 'Vote on rehearsal dates', body: '', created_at: at, read: false, data: { poll_id: 'p1' } };
    const at0 = (isOpen: boolean) => <NotificationDetailModal isOpen={isOpen} onClose={() => {}} notification={null} notifications={[notice] as unknown as Props['notifications']} onNavigate={vi.fn()} onOpenPoll={vi.fn()} />;
    const { rerender } = render(at0(false));
    await act(async () => {});
    rerender(at0(true));
    expect(row().getByText('Extra rehearsal')).toBeTruthy();
    expect(row().queryByRole('button', { name: /^Vote on dates/ })).toBeNull();
  });

  it('opened before the poll is read: the place of its dates is kept until they come', async () => {
    const poll = {
      id: 'p1', title: 'Extra rehearsal', status: 'polling', voting_deadline: null, declined_all: false,
      options: [{ id: 'o1', proposed_date: '2099-12-04', start_time: '19:00', end_time: '22:00', votes: [], has_voted: false }],
    };
    pollRead.answer = { data: poll, error: null };
    inbox([{ id: 'n-p', type: 'rehearsal_poll', title: 'Vote on rehearsal dates', body: '', created_at: at, read: false, data: { poll_id: 'p1' } }]);
    expect(row().getByTestId('poll-pads-coming')).toBeTruthy();
    await waitFor(() => expect(row().getByTestId('poll-pads')).toBeTruthy());
    expect(row().queryByTestId('poll-pads-coming')).toBeNull();
  });

  it('a yes to a possible gig kept with no signal says "free", not "in", also once the phone shows it as mine', () => {
    inbox([invite('e1', 'Holiday Party', { tentative: true })], [gig('e1', { status: 'QUOTE' })], {
      waitingAnswers: { e1: 'confirmed' }, myAnswers: { e1: { status: 'confirmed', respondedAt: new Date().toISOString() } },
    } as Props);
    expect(screen.getByTestId('inbox-answer-sending').textContent).toBe("You said you're free");
  });

  it('a possible date that became the gig: never "The date is free again"', () => {
    const hold = { id: 'n-h', type: 'date_hold', title: 'Possible gig – keep the date free', body: '', created_at: at, read: false, data: { event_id: 'e1', event_date: '2099-12-04', kind: 'date_hold' } };
    inbox([hold], [gig('e1')], { holds: [] } as Props);
    expect(screen.queryByText('The date is free again')).toBeNull();
    expect(row().getByText('No longer needed')).toBeTruthy();
  });

  it('a tap on the row opens the gig itself', () => {
    const onNavigate = vi.fn();
    inbox([invite('e1')], [gig('e1')], { onNavigate });
    fireEvent.click(row().getByText('Holiday Party'));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['saved', { myAnswers: { e1: { status: 'declined', respondedAt: new Date().toISOString() } } }, 'declined'],
    ['kept with no signal', { waitingAnswers: { e1: 'declined' } }, 'declined'],
    ['a yes kept with no signal', { waitingAnswers: { e1: 'confirmed' } }, 'confirmed'],
  ])('a no takes the gig off my calendar: a tap on its row opens my answer to change, not a page that is gone (%s)', (_, props, preset) => {
    const onNavigate = vi.fn();
    const onOpenRSVP = vi.fn();
    inbox([invite('e1')], [gig('e1')], { onNavigate, onOpenRSVP, ...(props as Props) });
    fireEvent.click(row().getByText('Holiday Party'));
    expect(onOpenRSVP).toHaveBeenCalledWith(expect.objectContaining({ id: 'n-e1' }), preset);
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('answered, but the notice to the admins failed: the row says they don’t know yet, until they do', async () => {
    const answered = { myAnswers: { e1: { status: 'confirmed', respondedAt: new Date().toISOString() } } };
    const onTellAdmins = vi.fn();
    localStorage.setItem('bw:untold_answers:u-1', JSON.stringify([{ eventId: 'e1', status: 'confirmed', memberUserId: 'u-1', bandId: 'b', title: 'Holiday Party', keptAt: new Date().toISOString(), date: '2099-12-04' }]));
    inbox([invite('e1')], [gig('e1')], { ...answered, onTellAdmins } as Props);
    expect(row().getByText('The admins weren’t told yet')).toBeTruthy();
    fireEvent.click(row().getByRole('button', { name: /^Try again/ }));
    expect(onTellAdmins).toHaveBeenCalledTimes(1);
    act(() => forgetUntoldFor('u-1', 'e1'));
    expect(row().queryByText('The admins weren’t told yet')).toBeNull();
    expect(row().getByText("You said you're in")).toBeTruthy();
  });
});
