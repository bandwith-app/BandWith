/**
 * Dec 20 feedback, block 4 (E4), case 119: the rehearsal locked in from a
 * poll whose songs were not saved says so on its page ("6 songs not saved
 * yet") with Try again, instead of "No songs picked for this rehearsal yet".
 * And the lock-in message says what was not saved.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';

const retry = vi.fn();
vi.mock('@/lib/pollSongsRetry', async (orig) => ({
  ...(await orig<typeof import('@/lib/pollSongsRetry')>()),
  retryPollSongs: (...a: unknown[]) => retry(...a),
}));

import { PollSongsNotSaved } from '../PollSongsNotSaved';
import { keepPollSongs, forgetPollSongs, lockedInMessage } from '@/lib/pollSongsRetry';

beforeEach(() => {
  retry.mockReset();
  keepPollSongs('e1', { bandId: 'b1', name: 'Extra rehearsal setlist', songIds: ['s1', 's2', 's3', 's4', 's5', 's6'] });
});
afterEach(() => {
  cleanup();
  forgetPollSongs('e1');
});

describe('119: the rehearsal page', () => {
  it('says how many songs are not saved yet, with Try again', () => {
    render(<PollSongsNotSaved eventId="e1" onSaved={() => {}} />);
    expect(screen.getByText('6 songs not saved yet')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('Try again saves them: the line goes and the page reloads its songs', async () => {
    retry.mockImplementation(async () => {
      forgetPollSongs('e1');
      return null;
    });
    const onSaved = vi.fn();
    render(<PollSongsNotSaved eventId="e1" onSaved={onSaved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('e1'));
    expect(screen.queryByText('6 songs not saved yet')).toBeNull();
  });

  it('Try again refused again: says so and keeps them', async () => {
    retry.mockResolvedValue(new Error('permission denied for table setlists'));
    render(<PollSongsNotSaved eventId="e1" onSaved={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('The songs weren’t saved. Try again.');
    expect(screen.getByText('6 songs not saved yet')).toBeTruthy();
    expect(screen.queryByText(/permission denied/)).toBeNull();
  });

  it('nothing waiting: nothing shown', () => {
    const { container } = render(<PollSongsNotSaved eventId="other" onSaved={() => {}} />);
    expect(container.textContent).toBe('');
  });
});

describe('119: the lock-in message', () => {
  it('all saved: scheduled and confirmed', () => {
    expect(lockedInMessage({ songs: 0, link: false })).toEqual({ text: 'Rehearsal scheduled and confirmed!', type: 'success' });
  });
  it('songs not saved: not "confirmed!" alone', () => {
    const m = lockedInMessage({ songs: 6, link: false });
    expect(m.type).toBe('error');
    expect(m.text).toBe('Rehearsal confirmed, but its 6 songs weren’t saved. Open it to try again.');
  });
  it('the poll not linked: said', () => {
    const m = lockedInMessage({ songs: 0, link: true });
    expect(m.type).toBe('error');
    expect(m.text).toBe('Rehearsal confirmed, but the poll couldn’t be linked to it.');
  });
});

describe('119: where they are used', () => {
  it('the vote sheet says what the lock-in saved; the rehearsal page shows the songs left', async () => {
    const sheet = (await import('../RehearsalPollVoteSheet.tsx?raw')).default;
    const detail = (await import('@/app/components/dashboard/EventDetail.tsx?raw')).default;
    expect(sheet).toMatch(/lockedInMessage\(/);
    expect(sheet).toMatch(/if \(unsaved && \(unsaved\.songs > 0 \|\| unsaved\.link\)\)[\s\S]*?else if \(unsent\)[\s\S]*?else onShowToast\?\.\(t\('Rehearsal scheduled and confirmed!'\), 'success'\)/);
    expect(detail).toMatch(/<PollSongsNotSaved/);
  });

  it('review H2: the Calendar poll card says it too, not a plain "scheduled"', async () => {
    const card = (await import('../RehearsalPollCard.tsx?raw')).default;
    expect(card).toMatch(/lockedInMessage\(/);
    expect(card).toMatch(/if \(unsaved && \(unsaved\.songs > 0 \|\| unsaved\.link\)\)[\s\S]*?else if \(unsent\)[\s\S]*?else onShowToast\?\.\(t\('Rehearsal scheduled and added to the calendar!'\), 'success'\)/);
  });
});

describe('review L4: one song, singular', () => {
  it('the lock-in message and the rehearsal page say "song"', () => {
    expect(lockedInMessage({ songs: 1, link: false }).text).toBe('Rehearsal confirmed, but its song wasn’t saved. Open it to try again.');
    keepPollSongs('e2', { bandId: 'b1', name: 'x', songIds: ['s1'] });
    render(<PollSongsNotSaved eventId="e2" onSaved={() => {}} />);
    expect(screen.getByText('1 song not saved yet')).toBeTruthy();
    forgetPollSongs('e2');
  });
});
