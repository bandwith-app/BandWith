import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, act, fireEvent, within } from '@testing-library/react';

/**
 * A quote accepted (246) on Home's Your turn: admins "Accepted, no gig
 * yet" (opens the quote), members "Date confirmed" with day, time and
 * place only, and "Got it".
 */
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));

import { setLocalePref } from '@/lib/i18n';
import { YourTurnList, type YourTurnHandlers } from '../YourTurnList';
import type { TurnItem } from '@/lib/yourTurn';

afterEach(async () => {
  cleanup();
  await act(() => setLocalePref('en'));
});

const handlers = (): YourTurnHandlers => ({
  onOpenEvent: vi.fn(),
  onOpenHold: vi.fn(),
  onPay: vi.fn(),
  onVote: vi.fn(),
  onBuildPoll: vi.fn(),
  onPractise: vi.fn(),
  onOpenQuote: vi.fn(),
  onAckDate: vi.fn(),
});

const confirmed: TurnItem = {
  kind: 'confirmed', id: 'confirmed-q1', quoteId: 'q1', date: '2027-01-04', place: 'Brooklyn Bowl, Brooklyn', time: '8 PM–11 PM', bandName: 'The Hudson Horns', sortKey: '2027-01-04',
};
const accepted: TurnItem = {
  kind: 'quote', id: 'quote-q2', quoteId: 'q2', turn: { group: 'turn', state: 'no_gig', step: 'gig' }, client: 'Riverside Events', title: 'Holiday Party', date: '2027-01-04', sentAt: null, owed: null, sortKey: '2027-01-04',
};

describe('Home: a quote accepted', () => {
  it('member: Date confirmed, the day, time and place, and Got it', () => {
    const h = handlers();
    render(<YourTurnList items={[confirmed]} isAdmin={false} handlers={h} />);
    const list = screen.getByTestId('your-turn');
    expect(list.textContent).toContain('Date confirmed');
    expect(list.textContent).toContain('8 PM–11 PM');
    expect(list.textContent).toContain('Brooklyn Bowl, Brooklyn');
    expect(list.textContent).not.toMatch(/\$|Riverside|Holiday/);
    fireEvent.click(screen.getByRole('button', { name: /^Got it: .*, Date confirmed$/ }));
    expect(h.onAckDate).toHaveBeenCalledWith('q1');
  });

  // Codex audit 12-17 #11: a card from another band than the one on screen
  // said only day, time and place; the band says whose date it is.
  it('member: the card names the band', () => {
    render(<YourTurnList items={[confirmed]} isAdmin={false} handlers={handlers()} />);
    expect(screen.getByTestId('your-turn').textContent).toContain('The Hudson Horns');
  });

  it('member: band, day, time and place are all read: the line wraps instead of cutting', () => {
    render(<YourTurnList items={[confirmed]} isAdmin={false} handlers={handlers()} />);
    const row = screen.getByRole('listitem');
    expect(within(row).getByRole('img', { name: 'Monday, January 4' })).toBeTruthy();
    expect(row.textContent).toContain('The Hudson Horns · 8 PM–11 PM · Brooklyn Bowl, Brooklyn');
    expect(row.querySelector('.truncate, [class*="line-clamp"]')).toBeNull();
  });

  it('admin: Accepted, no gig yet, as the Quotes list says it, opens the quote', () => {
    const h = handlers();
    render(<YourTurnList items={[accepted]} isAdmin handlers={h} />);
    expect(screen.getByTestId('your-turn').textContent).toContain('Riverside Events');
    fireEvent.click(screen.getByRole('button', { name: 'Create gig: Holiday Party, Accepted, no gig yet' }));
    expect(h.onOpenQuote).toHaveBeenCalledWith('q2', expect.objectContaining({ step: 'gig' }));
  });

  it('in Italian', async () => {
    await act(() => setLocalePref('it'));
    render(<YourTurnList items={[accepted, confirmed]} isAdmin handlers={handlers()} />);
    const text = screen.getByTestId('your-turn').textContent;
    expect(text).toContain('Accettato, il gig non c’è ancora');
    expect(text).toContain('Data confermata');
    expect(text).toContain('Ho capito');
  });
});
