/** App 2.0 · a poll's row says what it is, small, and its name, big, before and after the vote (as Home and the inbox do). */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PollRow } from '../PollRow';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

afterEach(cleanup);

const NAME = 'Extra rehearsal next week';
const poll = (over: Partial<RehearsalPoll> = {}): RehearsalPoll =>
  ({
    id: 'p1', band_id: 'b1', title: NAME, status: 'polling', created_by: 'boss', total_members_count: 5,
    options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2030-11-25', vote_count: 2, has_voted: false }],
    ...over,
  }) as unknown as RehearsalPoll;
const voted = { options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2030-11-25', vote_count: 5, has_voted: true }] } as unknown as Partial<RehearsalPoll>;

const parts = (p: RehearsalPoll, isAdmin = false) => {
  render(<ul><PollRow poll={p} currentUserId="me" isAdmin={isAdmin} onOpen={() => {}} /></ul>);
  const row = screen.getByTestId('poll-row');
  return { step: row.dataset.pollStep, kind: row.querySelector('[data-part="kind"]')?.textContent, title: row.querySelector('[data-part="title"]')?.textContent };
};

describe('PollRow', () => {
  it.each([
    ['before the vote', poll(), false, 'vote'],
    ['after it', poll(voted), false, 'change'],
    ['to lock in', poll({ ...voted, vote_by: '2020-01-01' } as Partial<RehearsalPoll>), true, 'lock'],
  ])('%s: "Rehearsal poll" and its name', (_, p, isAdmin, step) => {
    expect(parts(p, isAdmin)).toEqual({ step, kind: 'Rehearsal poll', title: NAME });
    expect(screen.getByRole('button').getAttribute('aria-label')).toContain(`${NAME}, Rehearsal poll`);
  });

  it('a proposal the same way', () => {
    expect(parts(poll({ status: 'proposed', created_by: 'me' } as Partial<RehearsalPoll>))).toMatchObject({ kind: 'Your rehearsal proposal', title: NAME });
  });

  it('on the narrowest phones the icon gives its room to the words', () => {
    parts(poll());
    expect(screen.getByTestId('poll-row').firstElementChild?.className).toContain('max-[340px]:hidden');
  });
});
