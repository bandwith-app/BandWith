/**
 * UX review Dec 15 (a musician opening BandWith for the first time): the
 * poll builder only published after the grey suggested title was accepted
 * with ✓, ignored the days picked until "Add selected days to poll" was
 * tapped, preselected days already gone, spoke of an "Admin tool" and a
 * "Whole week preset", and never said who is asked to vote.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, act, cleanup } from '@testing-library/react';

const band = {
  id: 'b1',
  name: 'Velvet Static',
  members: [
    { user_id: 'admin', profile: { full_name: 'Leo Marsh' } },
    { user_id: 'marta', profile: { full_name: 'Marta Cruz' } },
    { user_id: 'jonah', profile: { full_name: 'Jonah Reyes' } },
  ],
};
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: band, refreshMembers: () => {} }) }));
vi.mock('@/app/components/ui/SongPicker', () => ({ SongPicker: () => null }));
vi.mock('@/lib/bandAvailability', async (orig) => ({
  ...(await orig<typeof import('@/lib/bandAvailability')>()),
  useBandFreeDays: () => null,
  useCandidateFreeCounts: () => new Map(),
}));
vi.mock('./../useFocusSuggestions', () => ({ useFocusSuggestions: () => ({ ready: true, songs: [] }) }));
const publish = vi.hoisted(() => vi.fn(async (..._a: unknown[]) => ({ data: { id: 'p1' } as unknown, error: null as unknown })));
vi.mock('@/lib/services/rehearsalPolls', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/rehearsalPolls')>()),
  createOrPublishAdminPoll: (...a: unknown[]) => publish(...a),
}));

import { RehearsalPollModal } from '../RehearsalPollModal';

type Sent = { title: string; timeSlots: { proposed_date: string }[] };
const sent = () => publish.mock.calls[publish.mock.calls.length - 1][0] as Sent;
const publishBtn = () => (screen.getAllByRole('button', { name: /Publish poll/ }) as HTMLButtonElement[])[0];

beforeEach(() => {
  publish.mockClear();
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

const open = async () => {
  render(<RehearsalPollModal isOpen onClose={() => {}} bandId="b1" adminId="admin" />);
  await act(async () => {});
};

describe('the poll builder, first time', () => {
  it('publishes the days picked without "Add selected days", with the suggested title', async () => {
    vi.setSystemTime(new Date('2026-12-15T10:00:00')); // a Tuesday
    await open();
    // One line per day, so a day and its time never wrap apart on a narrow screen.
    const pending = screen.getByRole('list', { name: 'Publish offers the days picked above:' });
    expect(within(pending).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Wed, Dec 16 · 8 PM–10 PM',
      'Thu, Dec 17 · 8 PM–10 PM',
    ]);
    expect(publishBtn().disabled).toBe(false);
    await act(async () => { fireEvent.click(publishBtn()); });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(sent().title).toBe('Upcoming Rehearsal Availability');
    // Wednesday and Thursday are still ahead this week; Monday and today are not.
    expect(sent().timeSlots.map((s) => s.proposed_date)).toEqual(['2026-12-16', '2026-12-17']);
  });

  it('starts on next week when this week has less than two days left', async () => {
    vi.setSystemTime(new Date('2026-12-16T10:00:00')); // a Wednesday
    await open();
    await act(async () => { fireEvent.click(publishBtn()); });
    expect(sent().timeSlots.map((s) => s.proposed_date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']);
  });

  it('speaks plainly and says who is asked to vote', async () => {
    vi.setSystemTime(new Date('2026-12-15T10:00:00'));
    await open();
    const text = document.body.textContent || '';
    expect(text).not.toMatch(/Admin tool|Whole week preset|Custom date \/ time/);
    expect(screen.getByText('Members vote on dates')).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Days of a week' })).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'One date' })).toBeTruthy();
    expect(screen.getByText('2 members get a notification to vote.')).toBeTruthy();
  });
});

describe('the picked days follow the week until one is tapped', () => {
  it('Next week on a Monday picks next Mon–Thu', async () => {
    vi.setSystemTime(new Date('2026-11-16T10:00:00')); // a Monday
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Next week' }));
    await act(async () => { fireEvent.click(publishBtn()); });
    expect(sent().timeSlots.map((s) => s.proposed_date)).toEqual(['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
  });
});
