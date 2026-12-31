/**
 * Dec 20 feedback 206: after "Decide later" the request is not lost: Band
 * members lists who asked to join, with Approve and Decline.
 */
import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const load = vi.fn();
const decide = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/app/components/notifications/JoinRequestsPrompt', async (orig) => ({
  ...(await orig<object>()),
  loadJoinRequestCards: (...a: unknown[]) => load(...a),
}));
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/invitations')>()),
  decideJoinRequest: (...a: unknown[]) => decide(...a),
}));

import { JoinRequestsSection } from '../JoinRequestsSection';

const card = (id: string, bandId: string, name: string) => ({
  notificationId: null, requestId: id, name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, bandName: 'Velvet Static', bandId,
});

describe('JoinRequestsSection', () => {
  beforeEach(() => {
    load.mockReset();
    decide.mockReset();
  });

  it('lists this band’s requests only, and Approve adds the person', async () => {
    load.mockResolvedValue([card('r1', 'b1', 'Sam Lee'), card('r2', 'b2', 'Kim Park')]);
    decide.mockResolvedValue('approved');
    const approved = vi.fn();
    render(<JoinRequestsSection userId="me" bandId="b1" onApproved={approved} />);
    expect(await screen.findByText('Sam Lee wants to join')).toBeTruthy();
    expect(screen.queryByText('Kim Park wants to join')).toBeNull();
    // Review L4: read for this band only (a page of other bands' requests can't hide it).
    expect(load).toHaveBeenCalledWith('me', [], 'b1');
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith('r1', true));
    expect(await screen.findByText('Sam Lee joined Velvet Static')).toBeTruthy();
    expect(approved).toHaveBeenCalled();
  });

  it('a failed read says so, with Try again, never an empty list (b2 rule)', async () => {
    load.mockRejectedValueOnce(new Error('Failed to fetch'));
    render(<JoinRequestsSection userId="me" bandId="b1" />);
    expect(await screen.findByText('Couldn’t load the requests to join.')).toBeTruthy();
    expect(screen.getByRole('alert')).toBeTruthy();
    load.mockResolvedValueOnce([card('r1', 'b1', 'Sam Lee')]);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Sam Lee wants to join')).toBeTruthy();
    expect(screen.queryByText('Couldn’t load the requests to join.')).toBeNull();
  });

  it('shows nothing when no one asked', async () => {
    load.mockResolvedValue([]);
    const { container } = render(<JoinRequestsSection userId="me" bandId="b1" />);
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
