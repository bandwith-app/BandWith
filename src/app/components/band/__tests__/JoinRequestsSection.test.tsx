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
vi.mock('@/app/components/notifications/JoinRequestsPrompt', () => ({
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
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(decide).toHaveBeenCalledWith('r1', true));
    expect(await screen.findByText('Sam Lee joined Velvet Static')).toBeTruthy();
    expect(approved).toHaveBeenCalled();
  });

  it('shows nothing when no one asked', async () => {
    load.mockResolvedValue([]);
    const { container } = render(<JoinRequestsSection userId="me" bandId="b1" />);
    await waitFor(() => expect(load).toHaveBeenCalled());
    expect(container.textContent).toBe('');
  });
});
