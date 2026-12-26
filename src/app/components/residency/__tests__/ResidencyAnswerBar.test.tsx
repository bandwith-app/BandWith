import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const answerResidency = vi.fn();
const answerResidencyInvite = vi.fn();
const loadResidency = vi.fn();
vi.mock('@/lib/services/residency', () => ({
  answerResidency: (...a: unknown[]) => answerResidency(...a),
  answerResidencyInvite: (...a: unknown[]) => answerResidencyInvite(...a),
  loadResidency: (...a: unknown[]) => loadResidency(...a),
}));

import { AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { ResidencyAnswerBar } from '../ResidencyAnswerBar';

const night = (id: string, date: string, status = 'confirmed', withLeo = true) => ({
  id,
  date,
  start_time: '21:00:00',
  end_time: null,
  status,
  title: 'Blue Note',
  venue_name: 'Blue Note',
  setlist_id: null,
  lineup: withLeo ? [{ user_id: 'u-leo', status: 'pending', role: null }] : [],
  deputies_for: [],
  fee: 200,
  paid: null,
});

describe('ResidencyAnswerBar', () => {
  beforeEach(() => {
    answerResidency.mockReset();
    answerResidencyInvite.mockReset();
    loadResidency.mockReset();
  });

  it('"I\'m in for all nights" answers every night in one call', async () => {
    answerResidency.mockResolvedValue({ data: { nights: 29, in: 29, out: 0 }, error: null });
    const onAnswered = vi.fn();
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} today="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith({ in: 29, out: 0, cant: [] }));
    expect(answerResidency).toHaveBeenCalledWith('s1', [], '2026-12-15');
  });

  it('no check before an answer is given: on every other question a check means "said"', () => {
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={vi.fn()} today="2026-12-15" />);
    expect(screen.getByRole('button', { name: "I'm in for all nights" }).querySelector('svg')).toBeNull();
  });

  it('the nights ticked become "can\'t make it"; past, cancelled and other people\'s nights are not offered', async () => {
    loadResidency.mockResolvedValue({
      data: {
        series: {},
        members: [],
        fees: null,
        nights: [
          night('n0', '2026-12-12'),
          night('n1', '2026-12-19'),
          night('n2', '2026-12-25', 'cancelled'),
          night('n3', '2026-12-26'),
          night('n4', '2027-01-01', 'confirmed', false),
        ],
      },
      error: null,
    });
    answerResidencyInvite.mockResolvedValue({ data: { nights: 2, in: 1, out: 1 }, error: null });
    const onAnswered = vi.fn();
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} today="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: "Some nights I can't" }));
    const options = await screen.findAllByRole('button', { pressed: false });
    expect(options.map((b) => b.textContent)).toEqual(['Saturday, Dec 19', 'Saturday, Dec 26']);
    expect(loadResidency).toHaveBeenCalledWith('s1', { admin: false, userId: 'u-leo' });
    fireEvent.click(options[1]);
    fireEvent.click(screen.getByRole('button', { name: "Save: I can't make 1 night" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith({ in: 1, out: 1, cant: ['n3'] }));
    // Case 103: with the day of each night on screen.
    // Re-review of #734, medium 5: only the nights listed, by id (one added meanwhile is not answered).
    expect(answerResidencyInvite).toHaveBeenCalledWith('s1', ['n1', 'n3'], ['n3'], '2026-12-15', { n1: '2026-12-19', n3: '2026-12-26' });
    expect(answerResidency).not.toHaveBeenCalled();
  });

  // Codex round 6 (#701): the server counts from the band's today, so the
  // picker does too: a phone already on tomorrow still sees tonight's night.
  it("the picker counts from the band's today, not the phone's", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T13:00:00Z')); // Dec 19 in New York and UTC, Dec 20 in Auckland
    try {
      loadResidency.mockResolvedValue({
        data: { series: {}, members: [], fees: null, nights: [night('n1', '2026-12-19'), night('n3', '2026-12-26')], time_zone: 'America/New_York' },
        error: null,
      });
      render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: "Some nights I can't" }));
      const options = await screen.findAllByRole('button', { pressed: false });
      expect(options.map((b) => b.textContent)).toEqual(['Saturday, Dec 19', 'Saturday, Dec 26']);
    } finally {
      vi.useRealTimers();
    }
  });

  it("the picker skips tonight when the band's today is already tomorrow", async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-19T13:00:00Z')); // Dec 20 in Auckland
    try {
      loadResidency.mockResolvedValue({
        data: { series: {}, members: [], fees: null, nights: [night('n1', '2026-12-19'), night('n3', '2026-12-26')], time_zone: 'Pacific/Auckland' },
        error: null,
      });
      render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: "Some nights I can't" }));
      const options = await screen.findAllByRole('button', { pressed: false });
      expect(options.map((b) => b.textContent)).toEqual(['Saturday, Dec 26']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a refused answer says why and keeps the choice', async () => {
    answerResidency.mockResolvedValue({ data: null, error: new Error('residency_not_member') });
    const onAnswered = vi.fn();
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} today="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onAnswered).not.toHaveBeenCalled();
  });

  // Case 103 (Dec 20 feedback): a night moved while the member was answering.
  it('the night on screen goes with the answer; moved since, nothing is saved and the new day shows', async () => {
    answerResidency.mockResolvedValueOnce({ data: { nights: 0, in: 0, out: 0, moved: [{ id: 'n1', date: '2027-01-16', was: '2027-01-15' }] }, error: null });
    const onAnswered = vi.fn();
    const onMoved = vi.fn();
    render(
      <ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} onMoved={onMoved} shownNight={{ id: 'n1', date: '2027-01-15' }} today="2026-12-15" />,
    );
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    await waitFor(() => expect(screen.getByTestId('residency-moved')).toBeTruthy());
    expect(answerResidency).toHaveBeenCalledWith('s1', [], '2026-12-15', { n1: '2027-01-15' });
    expect(onAnswered).not.toHaveBeenCalled();
    expect(onMoved).toHaveBeenCalled();
    expect(screen.getByTestId('residency-moved').textContent).toMatch(/Sat, Jan 16/);
    expect(screen.getByTestId('residency-moved').textContent).toMatch(/Was Fri, Jan 15/);
    expect(screen.getByText('The date changed. Check it and answer again.')).toBeTruthy();
    // Again, for the new day: saved.
    answerResidency.mockResolvedValueOnce({ data: { nights: 4, in: 4, out: 0 }, error: null });
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith({ in: 4, out: 0, cant: [] }));
    expect(answerResidency).toHaveBeenLastCalledWith('s1', [], '2026-12-15', { n1: '2027-01-16' });
  });
});

it('with the phone’s text enlarged the question goes in the page, a night that moved is said beside the answers', async () => {
  answerResidency.mockResolvedValueOnce({ data: { nights: 0, in: 0, out: 0, moved: [{ id: 'n1', date: '2027-01-16', was: '2027-01-15' }] }, error: null });
  document.body.classList.add('bw-large-text');
  try {
    render(
      <AboveButtonHome>
        <main><AboveButtonSlot /></main>
        <ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={vi.fn()} shownNight={{ id: 'n1', date: '2027-01-15' }} today="2026-12-15" />
      </AboveButtonHome>,
    );
    expect(screen.getByRole('main').textContent).toMatch(/^Are you in for the residency\?/);
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    expect((await screen.findByTestId('residency-moved')).closest('[data-testid=residency-answer]')).not.toBeNull();
  } finally {
    document.body.classList.remove('bw-large-text');
  }
});
