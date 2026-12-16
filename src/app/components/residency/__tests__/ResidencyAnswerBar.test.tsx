import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const answerResidency = vi.fn();
const loadResidency = vi.fn();
vi.mock('@/lib/services/residency', () => ({
  answerResidency: (...a: unknown[]) => answerResidency(...a),
  loadResidency: (...a: unknown[]) => loadResidency(...a),
}));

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
    answerResidency.mockResolvedValue({ data: { nights: 2, in: 1, out: 1 }, error: null });
    const onAnswered = vi.fn();
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} today="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: "Some nights I can't" }));
    const options = await screen.findAllByRole('button', { pressed: false });
    expect(options.map((b) => b.textContent)).toEqual(['Saturday, Dec 19', 'Saturday, Dec 26']);
    expect(loadResidency).toHaveBeenCalledWith('s1', { admin: false, userId: 'u-leo' });
    fireEvent.click(options[1]);
    fireEvent.click(screen.getByRole('button', { name: "Save: I can't make 1 night" }));
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith({ in: 1, out: 1, cant: ['n3'] }));
    expect(answerResidency).toHaveBeenCalledWith('s1', ['n3'], '2026-12-15');
  });

  it('a refused answer says why and keeps the choice', async () => {
    answerResidency.mockResolvedValue({ data: null, error: new Error('residency_not_member') });
    const onAnswered = vi.fn();
    render(<ResidencyAnswerBar seriesId="s1" currentUserId="u-leo" onAnswered={onAnswered} today="2026-12-15" />);
    fireEvent.click(screen.getByRole('button', { name: "I'm in for all nights" }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(onAnswered).not.toHaveBeenCalled();
  });
});
