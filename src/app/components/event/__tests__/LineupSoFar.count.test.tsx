/**
 * Simulator gate 12-18 #2: the inbox said "Lineup so far · 3 of 3 in" over two avatars and
 * "2 in": the heading, the avatars and the rows count the same people. Dec 25 (two phones): the
 * same line as the gig's, you included, so an invitation and its page never give two counts.
 */
import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { LineupSoFar } from '../LineupSoFar';
import { lineupSoFar } from '@/lib/lineupSoFar';

afterEach(cleanup);

const roster = new Map([
  ['me', { name: 'Leo Moretti' }],
  ['mc', { name: 'Marta C.' }],
  ['jr', { name: 'Jon R.' }],
  ['pp', { name: 'Pia P.' }],
]);

describe('lineup: the gig’s line, and the avatars and rows agree with it', () => {
  it('the viewer answered Going: counted, listed as You', () => {
    const lineup = lineupSoFar({
      rows: [{ user_id: 'me', status: 'confirmed' }, { user_id: 'mc', status: 'confirmed' }, { user_id: 'jr', status: 'confirmed' }],
      roster, viewerId: 'me', unknownName: '?',
    });
    render(<LineupSoFar lineup={lineup} />);
    expect(screen.getByRole('heading').textContent).toBe('Lineup · 3 of 3 confirmed');
    expect(screen.getByText('3 in')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('You')).toBeTruthy();
  });

  it('who said no is named, and the place is counted and empty', () => {
    const lineup = lineupSoFar({
      rows: [{ user_id: 'me', status: 'pending' }, { user_id: 'mc', status: 'confirmed' }, { user_id: 'pp', status: 'declined' }],
      roster, viewerId: 'me', unknownName: '?',
    });
    render(<LineupSoFar lineup={lineup} />);
    expect(screen.getByRole('heading').textContent).toBe('Lineup · 1 of 3 confirmed · Pia P. can’t be there');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('a sub plays for who can’t: the row is theirs, and says for whom', () => {
    const lineup = lineupSoFar({
      rows: [{ user_id: 'me', status: 'pending' }, { user_id: 'mc', status: 'confirmed' }, { user_id: 'pp', status: 'declined' }],
      roster, viewerId: 'me', unknownName: '?', covers: [{ userId: 'pp', name: 'Sam Oduya', role: 'Piano' }],
    });
    render(<LineupSoFar lineup={lineup} />);
    expect(screen.getByRole('heading').textContent).toBe('Lineup · 2 of 3 confirmed · Sam Oduya plays for Pia P.');
    expect(screen.getAllByRole('listitem').slice(-1)[0].textContent).toBe('SOSam Oduya · Piano · plays for Pia P.In');
    // The chat still knows that Pia herself said no.
    expect(lineup.people.find((p) => p.userId === 'pp')!.status).toBe('out');
  });
});
