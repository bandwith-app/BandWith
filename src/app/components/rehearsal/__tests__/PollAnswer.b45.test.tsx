/**
 * Block 4 piece E2 (Dec 20 feedback), the poll sheet and card:
 * - 217: in the poll's band I am a plain member (admin only in the active band): no Lock in,
 *   no Delete poll. The other way round, Lock in is there.
 * - 273: Delete poll fails: "Not deleted. Votes are safe." with Try again, never a raw error.
 * - 274: "None of these dates" fails: "Not sent. Your votes are still here." with Try again.
 * - 84: the Calendar card's "Vote now" opens the vote sheet.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const svc = vi.hoisted(() => ({
  poll: null as unknown,
  deleteError: null as unknown,
  noneError: null as unknown,
}));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  getRehearsalPoll: vi.fn(async () => ({ data: svc.poll, error: null })),
  declineProposal: vi.fn(async () => ({ declined: false, error: null })),
  deletePoll: vi.fn(async () => ({ error: svc.deleteError })),
  markPollUnavailable: vi.fn(async () => ({ stored: !svc.noneError, error: svc.noneError })),
  setPollVote: vi.fn(async () => ({ error: null })),
}));

import type { Notification } from '@/lib/services/notifications';
import { APP_TOAST_EVENT, type AppToast } from '@/lib/appToast';
import { settledPollNoticeIds } from '@/lib/pollAsks';
import { declineProposal, deletePoll, getRehearsalPoll, markPollUnavailable, setPollVote } from '@/lib/services/rehearsalPolls';
import { RehearsalPollCard } from '../RehearsalPollCard';
import { RehearsalPollVoteSheet } from '../RehearsalPollVoteSheet';

afterEach(() => {
  cleanup();
  svc.deleteError = null;
  svc.noneError = null;
});

const poll = (over: Partial<RehearsalPoll> = {}): RehearsalPoll => ({
  id: 'p1',
  band_id: 'night-owls',
  created_by: 'someone',
  creator_role: 'admin',
  title: 'Night Owls poll',
  status: 'polling',
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
  total_members_count: 5,
  options: [
    { id: 'o1', poll_id: 'p1', proposed_date: '2099-11-26', start_time: '19:00:00', end_time: '22:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 4, has_voted: true },
    { id: 'o2', poll_id: 'p1', proposed_date: '2099-11-28', start_time: '15:00:00', end_time: '18:00:00', created_at: '2026-11-20T10:00:00Z', vote_count: 1, has_voted: false },
  ],
  ...over,
} as RehearsalPoll);

describe('217: my role in the poll band', () => {
  it('admin of the active band, member of the poll band: no Lock in, no Delete poll', async () => {
    svc.poll = poll();
    render(
      <RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={(b) => b !== 'night-owls'} onClose={() => {}} />,
    );
    await act(async () => {});
    expect(screen.getByText('Night Owls poll')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: 'Lock in' })).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Delete poll' })).toBeNull();
  });

  it('member of the active band, admin of the poll band: Lock in is there', async () => {
    svc.poll = poll();
    render(
      <RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={(b) => b === 'night-owls'} onClose={() => {}} />,
    );
    await act(async () => {});
    expect(screen.getAllByRole('button', { name: 'Lock in' }).length).toBeGreaterThan(0);
  });
});

describe('273: delete poll fails', () => {
  it('says the votes are safe and offers Try again', async () => {
    svc.poll = poll();
    svc.deleteError = new Error('permission denied for table rehearsal_poll_votes');
    const toast = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={() => true} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const deletes = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(deletes[deletes.length - 1]);
    const alert = await screen.findByTestId('poll-write-failed');
    expect(alert.textContent).toContain('Not deleted. Votes are safe.');
    expect(alert.textContent).not.toMatch(/permission denied/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('273: delete fails from the Calendar card', () => {
  it('the message has Try again, and it deletes', async () => {
    svc.deleteError = new Error('Failed to fetch');
    const said: AppToast[] = [];
    const hear = (e: Event) => said.push((e as CustomEvent<AppToast>).detail);
    window.addEventListener(APP_TOAST_EVENT, hear);
    const toast = vi.fn();
    render(<RehearsalPollCard poll={poll()} currentUserId="me" isAdmin defaultExpanded onShowToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const deletes = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(deletes[deletes.length - 1]);
    await waitFor(() => expect(said).toHaveLength(1));
    window.removeEventListener(APP_TOAST_EVENT, hear);
    expect(said[0]).toMatchObject({ message: 'Not deleted. Votes are safe.', type: 'error', action: { label: 'Try again' } });
    svc.deleteError = null;
    await act(async () => { await said[0].action!.onClick(); });
    expect(toast).toHaveBeenCalledWith('Rehearsal poll deleted.', 'info');
  });
});

describe('274: "None of these dates" fails', () => {
  it('never says it was marked before it is saved', async () => {
    svc.poll = poll();
    svc.noneError = new Error('Failed to fetch');
    const toast = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None of these dates' }));
    await screen.findByTestId('poll-write-failed');
    expect(toast).not.toHaveBeenCalled();
    // Try again, saved this time: now it says so.
    svc.noneError = null;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Marked unavailable for all dates.', 'info'));
  });

  it('says the votes are still here, shows them, and offers Try again', async () => {
    svc.poll = poll();
    svc.noneError = new Error('Failed to fetch');
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None of these dates' }));
    const alert = await screen.findByTestId('poll-write-failed');
    expect(alert.textContent).toContain('Not sent. Your votes are still here.');
    expect(alert.textContent).not.toMatch(/Failed to fetch/);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('the card says it too, without the raw error, and never "Cleared" first', async () => {
    svc.noneError = new Error('Failed to fetch');
    const toast = vi.fn();
    const p = poll({ options: poll().options!.map((o, i) => ({ ...o, has_voted: i === 0 })) });
    render(<RehearsalPollCard poll={p} currentUserId="me" isAdmin={false} defaultExpanded onShowToast={toast} />);
    fireEvent.click(screen.getByRole('button', { name: 'None work' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Not sent. Your votes are still here.', 'error'));
    expect(toast).not.toHaveBeenCalledWith('Cleared your availability for this poll.', 'info');
    // Saved: then it is said.
    svc.noneError = null;
    fireEvent.click(screen.getByRole('button', { name: 'None of these dates' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith('Cleared your availability for this poll.', 'info'));
  });
});

describe('274: the sheet is closed before the reply, and the write fails', () => {
  it('"None of these dates": the member is told', async () => {
    svc.poll = poll();
    let fail!: () => void;
    vi.mocked(markPollUnavailable).mockImplementationOnce(() => new Promise((r) => { fail = () => r({ stored: false, error: new Error('Failed to fetch') }); }) as never);
    const toast = vi.fn();
    const view = render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'None of these dates' }));
    await act(async () => {});
    view.unmount();
    await act(async () => { fail(); });
    expect(toast).toHaveBeenCalledWith('Not sent. Your votes are still here.', 'error');
  });
  it('"Delete poll": the member is told', async () => {
    svc.poll = poll();
    let fail!: () => void;
    vi.mocked(deletePoll).mockImplementationOnce(() => new Promise((r) => { fail = () => r({ error: new Error('Failed to fetch') }); }) as never);
    const toast = vi.fn();
    const view = render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={() => true} onClose={() => {}} onShowToast={toast} />);
    await act(async () => {});
    fireEvent.click(screen.getByRole('button', { name: 'Delete poll' }));
    const buttons = screen.getAllByRole('button', { name: 'Delete poll' });
    fireEvent.click(buttons[buttons.length - 1]);
    await act(async () => {});
    view.unmount();
    await act(async () => { fail(); });
    expect(toast).toHaveBeenCalledWith('Not deleted. Votes are safe.', 'error');
  });
});

describe('84: "Vote now" in the Calendar opens the vote sheet', () => {
  it('calls onOpenVote with the poll', () => {
    const open = vi.fn();
    const p = poll({ options: poll().options!.map((o) => ({ ...o, has_voted: false })) });
    render(<RehearsalPollCard poll={p} currentUserId="me" isAdmin={false} onOpenVote={open} />);
    fireEvent.click(screen.getByRole('button', { name: 'Vote now' }));
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
  });
});

// Owner, Dec 22: opened is not answered. What a poll's notification still asks is read from the
// poll as the server has it, never from a tap not saved (pollAsks.ts).
describe('the notification that asked for the vote', () => {
  const notice = { id: 'n-poll', user_id: 'me', type: 'rehearsal_poll', title: 'Vote on rehearsal times', read: false, created_at: '2026-11-20T10:00:00Z', data: { poll_id: 'p1' } } as Notification;
  const unanswered = () => ({ ...poll(), options: poll().options!.map((o) => ({ ...o, has_voted: false })) });
  const settledBy = (read: ReturnType<typeof vi.fn>) => read.mock.calls.map(([id, p]) => settledPollNoticeIds([notice], id as string, p as RehearsalPoll | null, 'me')).flat();

  it.each([['not voted', false, []], ['voted before', true, ['n-poll']]])('%s', async (_name, voted, ids) => {
    svc.poll = voted ? poll() : unanswered();
    const read = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onPollRead={read} />);
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'Done' })[0]);
    expect(settledBy(read)).toEqual(ids);
  });

  it('gone (declined, expired, deleted): nothing left to answer; not read: it still asks', async () => {
    const read = vi.fn();
    svc.poll = null;
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onPollRead={read} />);
    await act(async () => {});
    expect(settledBy(read)).toEqual(['n-poll']);
    cleanup();
    read.mockClear();
    vi.mocked(getRehearsalPoll).mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onPollRead={read} />);
    await act(async () => {});
    expect(read).not.toHaveBeenCalled();
  });

  it('Decline on a proposal another admin has just published: my vote is still asked for', async () => {
    svc.poll = { ...unanswered(), status: 'proposed' };
    const read = vi.fn();
    render(<RehearsalPollVoteSheet pollId="p1" currentUserId="me" isAdmin isAdminOfBand={() => true} onClose={() => {}} onPollRead={read} />);
    await act(async () => {});
    svc.poll = unanswered();
    fireEvent.click(screen.getAllByRole('button', { name: /^Decline/ })[0]);
    await act(async () => {});
    const send = screen.getAllByRole('button', { name: /^Decline/ });
    fireEvent.click(send[send.length - 1]);
    await act(async () => {});
    expect(vi.mocked(declineProposal)).toHaveBeenCalled();
    expect(read.mock.calls.length).toBeGreaterThan(1);
    expect(settledBy(read)).toEqual([]);
  });

  it('a date tapped on and off again: nothing voted, so it still asks', async () => {
    svc.poll = unanswered();
    const read = vi.fn();
    render(<RehearsalPollVoteSheet notification={notice} currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onPollRead={read} />);
    await act(async () => {});
    const date = () => document.querySelectorAll<HTMLElement>('[aria-pressed]')[0];
    fireEvent.click(date());
    fireEvent.click(date());
    await act(async () => {});
    expect(vi.mocked(setPollVote)).toHaveBeenCalled();
    expect(read.mock.calls.length).toBeGreaterThan(1); // read again once saved
    expect(settledBy(read)).toEqual([]);
  });

  it('"None of these dates" then Done at once, and the save fails: the poll still needs an answer', async () => {
    svc.poll = unanswered();
    let fail = () => {};
    vi.mocked(markPollUnavailable).mockImplementationOnce(() => new Promise((ok) => { fail = () => ok({ stored: false, error: new Error('offline') } as never); }));
    const read = vi.fn();
    const updated = vi.fn();
    render(<RehearsalPollVoteSheet notification={notice} currentUserId="me" isAdmin={false} isAdminOfBand={() => false} onClose={() => {}} onPollRead={read} onPollUpdated={updated} />);
    await act(async () => {});
    fireEvent.click(screen.getAllByRole('button', { name: 'None of these dates' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Done' })[0]);
    await act(async () => fail());
    expect(updated).not.toHaveBeenCalled();
    expect(settledBy(read)).toEqual([]);
  });
});
