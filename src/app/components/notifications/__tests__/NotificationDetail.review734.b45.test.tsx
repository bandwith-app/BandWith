/**
 * Review of #734 (Dec 20 feedback, block 4 E2), the inbox:
 * H1: a gig moved again since the notice: one tap must not answer for a day or time never shown.
 * H2: the one-tap "Going" never stays over the real answer.
 * M1: "I can play" kept on this phone reads as sending.
 * M2: the new-date notice remembers the answer given.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';
const lineup = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => lineup.value }));
import { NotificationDetailModal } from '../NotificationDetailModal';
import { inviteWhen } from '@/lib/inviteWhen';
const invite = { id: 'n1', type: 'event_invite', title: 'Gig invitation: Jazz', body: 'Are you in?', data: { event_id: 'e1', event_title: 'Jazz', event_date: '2027-01-15', event_time: '21:00' }, created_at: new Date().toISOString(), read: false };
const reask = { id: 'n2', type: 'event_update', title: 'New date: Rooftop', body: 'x', data: { kind: 'date_changed_declined', event_id: 'e2', event_title: 'Rooftop', event_date: '2027-01-23', event_time: '21:00', old_date: '2027-01-22' }, created_at: new Date().toISOString(), read: false };
const me = (status: string) => ({ people: [{ userId: 'me', name: 'Me', initials: 'ME', instrument: null, status, isViewer: true }], others: [], total: 1, counts: {} });
afterEach(() => { cleanup(); lineup.value = null; });
const M = (p: any) => <NotificationDetailModal onClose={() => {}} notifications={[]} calendarEvents={[]} onOpenRSVP={() => {}} {...p} />;

describe('review 734: H1, H2, M1', () => {
  it('H2: Going, then the answer changed to a no in the sheet, inbox reopened: shows the no', async () => {
    const q = vi.fn(async () => true);
    const r = render(M({ isOpen: true, notification: invite, onQuickAnswer: q }));
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy());
    r.rerender(M({ isOpen: false, notification: null, onQuickAnswer: q }));
    lineup.value = me('out');
    r.rerender(M({ isOpen: true, notification: invite, onQuickAnswer: q }));
    await act(async () => {});
    const got = screen.getByLabelText('Your RSVP').textContent;
    expect(got).toContain("I can't");
  });
  it('H2: kept offline, then refused by the server: not shown as Going', async () => {
    const q = vi.fn(async () => true);
    const r = render(M({ isOpen: true, notification: invite, onQuickAnswer: q }));
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await act(async () => {});
    r.rerender(M({ isOpen: true, notification: invite, onQuickAnswer: q, waitingAnswers: { e1: 'confirmed' } }));
    expect(screen.getByTestId('inbox-answer-waiting')).toBeTruthy();
    lineup.value = me('pending');
    r.rerender(M({ isOpen: true, notification: invite, onQuickAnswer: q, waitingAnswers: {} }));
    expect(screen.queryByLabelText('Your RSVP')).toBeNull();
  });
  it('M1: "I can play" kept offline shows it waits, not a green Going', async () => {
    const q = vi.fn(async () => true);
    const r = render(M({ isOpen: true, notification: reask, onQuickAnswer: q }));
    fireEvent.click(screen.getByRole('button', { name: 'I can play' }));
    await act(async () => {});
    r.rerender(M({ isOpen: true, notification: reask, onQuickAnswer: q, waitingAnswers: { e2: 'confirmed' } }));
    const got = screen.getByTestId('reask-answer').textContent;
    expect(got).toMatch(/online/);
  });
  it('H1: the day on the notice is the day answered for', () => {
    // moved again since: this phone's calendar has Jan 30
    const live = { eventId: 'e2', title: 'Rooftop', date: '2027-01-30', time: '21:00', timeSet: true, type: 'gig', status: 'pending' };
    render(M({ isOpen: true, notification: reask, onQuickAnswer: async () => true, inviteEvents: [live], calendarEvents: [live] }));
    const shown = screen.getByTestId('reask-answer').textContent;
    const answered = inviteWhen(reask.data, live as never);
    expect(shown).toContain('Jan 30');
  });
  it('H1: same on an old invite; a gig on the new day is not a conflict either', async () => {
    const live = { eventId: 'e1', title: 'Jazz', date: '2027-01-16', time: '21:00', timeSet: true, type: 'gig', status: 'pending' };
    const busy = { eventId: 'e9', title: 'Wedding', date: '2027-01-16', time: '18:00', type: 'gig', status: 'confirmed' };
    const q = vi.fn(async () => true); const sheet = vi.fn();
    render(M({ isOpen: true, notification: invite, onQuickAnswer: q, onOpenRSVP: sheet, inviteEvents: [live, busy], calendarEvents: [live, busy] }));
    // The page shows the day the answer would be for, and checks conflicts on it.
    expect(document.body.textContent).toContain('Jan 16');
    expect(document.body.textContent).not.toContain('Jan 15');
    expect(screen.queryByText('No schedule conflicts in your calendar')).toBeNull();
    expect(screen.getByText('Schedule conflict')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await act(async () => {});
    expect(sheet).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1' }), 'confirmed');
    expect(q).not.toHaveBeenCalled();
  });
  it('H1: only the time moved on a new-date notice: "I can play" opens the sheet, which has the new time', async () => {
    const live = { eventId: 'e2', title: 'Rooftop', date: '2027-01-23', time: '18:00', timeSet: true, type: 'gig', status: 'pending' };
    const q = vi.fn(async () => true); const sheet = vi.fn();
    render(M({ isOpen: true, notification: reask, onQuickAnswer: q, onOpenRSVP: sheet, inviteEvents: [live] }));
    expect(screen.getByTestId('reask-answer').textContent).toContain('6 PM');
    fireEvent.click(screen.getByRole('button', { name: 'I can play' }));
    await act(async () => {});
    expect(q).not.toHaveBeenCalled();
    expect(sheet).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }), 'confirmed');
  });
  it('H2: an answer not sent (kept or overtaken) is never shown as Going', async () => {
    const q = vi.fn(async () => 'unsent' as const);
    render(M({ isOpen: true, notification: invite, onQuickAnswer: q }));
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await act(async () => {});
    expect(screen.queryByLabelText('Your RSVP')).toBeNull();
  });
  it('H2: the sheet opened after one tap: its answer is the one shown, not the tap', async () => {
    const q = vi.fn(async () => true);
    render(M({ isOpen: true, notification: invite, onQuickAnswer: q }));
    fireEvent.click(screen.getByRole('button', { name: "I'm in" }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    await act(async () => {});
    // The fake lineup never changed: nothing but the tap could still say Going.
    expect(screen.queryByLabelText('Your RSVP')).toBeNull();
  });
});

describe('review 734: M2, the new-date notice remembers the answer', () => {
  it('already Going (answered before a restart): says so, with Change your answer; no second question', () => {
    lineup.value = me('in');
    const sheet = vi.fn();
    render(M({ isOpen: true, notification: reask, onQuickAnswer: async () => true, onOpenRSVP: sheet }));
    expect(screen.getByLabelText('Your RSVP').textContent).toContain("I'm in");
    // Said in plain words, as on the rehearsal's page: only Add a note and Change look like buttons.
    expect(screen.getByLabelText('Your RSVP').className).not.toMatch(/\bbg-|rounded-full/);
    expect(screen.queryByRole('button', { name: 'I can play' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Still can’t' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(sheet).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }), 'confirmed');
  });
  it('still out: the question stays', () => {
    lineup.value = me('out');
    render(M({ isOpen: true, notification: reask, onQuickAnswer: async () => true }));
    expect(screen.getByRole('button', { name: 'I can play' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Still can’t' })).toBeTruthy();
  });
});

// Re-review of #734, low 1: "Still can't" only marked the notice read when my answer wasn't known.
describe('"Still can\u2019t" on a new-date notice', () => {
  const still = (status: string | null) => {
    lineup.value = status ? me(status) : null;
    const sheet = vi.fn();
    // Opening a new-date notice already marks it read; what counts is whether an answer is asked.
    render(M({ isOpen: true, notification: reask, onQuickAnswer: async () => true, onOpenRSVP: sheet }));
    fireEvent.click(screen.getByRole('button', { name: 'Still can\u2019t' }));
    return sheet;
  };
  it.each([['not read yet', null], ['pending again (moved twice)', 'pending']])('%s: the sheet, with the no chosen', (_name, status) => {
    const sheet = still(status);
    expect(sheet).toHaveBeenCalledWith(expect.objectContaining({ id: 'n2' }), 'declined');
  });
  it('already out: nothing more is asked', () => {
    expect(still('out')).not.toHaveBeenCalled();
  });
});
