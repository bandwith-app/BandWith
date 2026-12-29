/** The plug-in question: the app's own words, and Home's "Your turn". Made-up people. */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { plugWords } from '../plugNotice';
import { yourTurn } from '../yourTurn';
import { TURN_ORDER } from '../turnOrder';
import { YourTurnList, type YourTurnHandlers } from '@/app/components/home/YourTurnList';

const t = (s: string, v?: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v?.[k] ?? ''));
const data = { kind: 'plug_in', band_id: 'b1', by_name: 'Marta C.' };
const stored = 'Marta C. (Velvet Static) asks. Answer in the updated BandWith app.';

describe('the words in this app never send the reader to this app', () => {
  it('says who asks and what the choice is for', () => {
    expect(plugWords(data, false, t, stored)).toBe('Marta C. asks. Choose once: every gig’s input list starts from it.');
  });
  it('a list saved before: only the true part', () => {
    expect(plugWords(data, true, t, stored)).toBe('Marta C. asks. Choose once.');
  });
  it('the list not read yet: nothing that may not be true', () => {
    expect(plugWords(data, null, t, stored)).toBe('Marta C. asks.');
  });
  it('a notice with no name keeps its own words', () => {
    expect(plugWords({ kind: 'plug_in' }, false, t, stored)).toBe(stored);
  });
});

const ask = { id: 'n1', bandId: 'b1', words: 'Marta C. asks.', bandName: '' };

describe('Home: "Your turn" asks it too', () => {
  const items = () =>
    yourTurn({
      today: '2026-12-28', userId: 'u1', isAdmin: true, events: [],
      holds: [{ eventId: 'h1', date: '2027-01-11', startTime: null, endTime: null, bandId: null, myAnswer: null }],
      payouts: [{ eventId: 'p1', title: 'Gala', date: '2026-12-01', total: 100, payouts: [{}] }],
      suggestions: 1,
      plugAsks: [ask],
    });
  it('after the dates and the money, before what is for any time', () => {
    expect(items().map((i) => i.kind)).toEqual(['hold', 'payout', 'plugIn', 'suggestions']);
    expect(TURN_ORDER.indexOf('plugIn')).toBe(TURN_ORDER.indexOf('owing') + 1);
  });
  it('one row for each band, gone with its notice', () => {
    expect(yourTurn({ today: '2026-12-28', userId: 'u1', isAdmin: false, events: [], plugAsks: [ask, { ...ask, id: 'n0' }] })).toHaveLength(1);
    expect(yourTurn({ today: '2026-12-28', userId: 'u1', isAdmin: false, events: [], plugAsks: [] })).toHaveLength(0);
  });
  it('the same card: the question, who asks, Answer', () => {
    const onPlugIn = vi.fn();
    render(<YourTurnList items={items().filter((i) => i.kind === 'plugIn')} isAdmin={false} handlers={{ onPlugIn } as unknown as YourTurnHandlers} />);
    expect(screen.getByText('How do you plug in?')).toBeTruthy();
    expect(screen.getByText('Input list')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Answer/ }));
    expect(onPlugIn).toHaveBeenCalledWith('n1');
  });
});
