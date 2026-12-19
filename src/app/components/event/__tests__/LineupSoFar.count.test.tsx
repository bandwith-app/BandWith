/**
 * Simulator gate 12-18 #2: the inbox said "Lineup so far · 3 of 3 in" over two avatars and
 * "2 in": the heading counted the viewer, the avatars and the rows below it don't. The heading
 * now counts the same people the avatars and rows show (everyone but the viewer).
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

describe('lineup so far: the heading, the avatars and the rows agree', () => {
  it('the viewer answered Going: counted nowhere, not "3 of 3" over two people', () => {
    const lineup = lineupSoFar({
      rows: [{ user_id: 'me', status: 'confirmed' }, { user_id: 'mc', status: 'confirmed' }, { user_id: 'jr', status: 'confirmed' }],
      roster, viewerId: 'me', unknownName: '?',
    });
    render(<LineupSoFar lineup={lineup} />);
    expect(screen.getByRole('heading').textContent).toBe('Lineup so far · 2 of 2 in');
    expect(screen.getByText('2 in')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('a pending member is in the total, not in the count', () => {
    const lineup = lineupSoFar({
      rows: [{ user_id: 'me', status: 'pending' }, { user_id: 'mc', status: 'confirmed' }, { user_id: 'pp', status: 'pending' }],
      roster, viewerId: 'me', unknownName: '?',
    });
    render(<LineupSoFar lineup={lineup} />);
    expect(screen.getByRole('heading').textContent).toBe('Lineup so far · 1 of 2 in');
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });
});
